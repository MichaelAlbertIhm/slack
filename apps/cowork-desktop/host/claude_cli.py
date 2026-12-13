"""Claude Code subscription transport. One private configuration per connection."""
from __future__ import annotations

from functools import lru_cache
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
import threading
import time
from typing import Callable
from uuid import UUID

from codex_direct import ProviderError


STATUS_TIMEOUT = 15
LOGIN_TIMEOUT = 300
TURN_TIMEOUT = 300
MAX_RESULT = 4 * 1024 * 1024
_STATUS_ERROR = 'Claude Code 로그인 상태를 확인할 수 없습니다.'
_TURN_ERROR = 'Claude Code 응답을 확인할 수 없습니다. 자동 재전송하지 않습니다.'
_CANCELLED = 'Claude Code 요청을 중지했습니다. 자동 재전송하지 않습니다.'


def _installations():
    # Native official installs only. Never execute a shell shim from the project.
    name = 'claude.exe' if os.name == 'nt' else 'claude'
    if os.name == 'nt' and os.environ.get('APPDATA'):
        yield Path(os.environ['APPDATA']) / 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'
    yield Path.home() / '.local' / 'bin' / name
    if os.name != 'nt':
        yield from (Path('/usr/local/bin/claude'), Path('/opt/homebrew/bin/claude'))


@lru_cache(maxsize=4)
def _supports_options(path: Path, modified_ns: int, size: int) -> bool:
    # Different versions may coexist. Probe only --help, before any account
    # access, and invalidate the check if the installed executable changes.
    required = ('--safe-mode', '--strict-mcp-config', '--disable-slash-commands',
                '--tools', '--permission-mode', 'dontAsk', '--session-id', '--resume',
                '--print', '--output-format', '--model')
    with TemporaryDirectory(prefix='dorka-claude-help-') as directory:
        result = subprocess.run([str(path), '--help'], cwd=directory, env=_environment(Path(directory)),
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=6,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    return not result.returncode and all(option.encode() in result.stdout for option in required)


def _command() -> list[str]:
    for path in _installations():
        try:
            if path.is_absolute() and path.is_file():
                info = path.stat()
                if _supports_options(path, info.st_mtime_ns, info.st_size):
                    return [str(path)]
        except (OSError, subprocess.TimeoutExpired):
            continue
    raise ProviderError('안전 모드를 지원하는 공식 Claude Code CLI 설치를 확인하세요.')


def _home(directory: Path) -> Path:
    home = Path(directory).resolve()
    profile = Path.home().resolve()
    if home == profile or home == home.parent or home.is_relative_to(profile / '.claude'):
        raise ProviderError('Claude Code 전용 계정 폴더를 지정하세요.')
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    return home


def _environment(home: Path) -> dict[str, str]:
    # An allowlist keeps ambient API keys, OAuth tokens, endpoint overrides,
    # shell startup scripts and the PC's Claude configuration out of this child.
    allowed = ('PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'SYSTEMDRIVE',
               'PROGRAMFILES', 'PROGRAMFILES(X86)', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP')
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    env.update(CLAUDE_CONFIG_DIR=str(home), HOME=str(home), USERPROFILE=str(home),
               APPDATA=str(home / 'AppData/Roaming'), LOCALAPPDATA=str(home / 'AppData/Local'),
               XDG_CONFIG_HOME=str(home / '.config'), CLAUDE_CODE_SAFE_MODE='1',
               CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1', DISABLE_TELEMETRY='1',
               DISABLE_AUTOUPDATER='1', DISABLE_ERROR_REPORTING='1')
    return env


def _stop(process: subprocess.Popen) -> None:
    try:
        if process.poll() is None:
            process.kill()
        process.wait(timeout=2)
    except (OSError, subprocess.TimeoutExpired):
        pass


def _identity(packet: dict, code: int) -> dict:
    if packet.get('loggedIn') is False and code in (0, 1):
        return {}
    if code or packet.get('loggedIn') is not True:
        raise ProviderError(_STATUS_ERROR)
    if (packet.get('authMethod') not in ('claude.ai', 'claudeai', 'claudeAi')
            or packet.get('apiProvider', 'firstParty') != 'firstParty'
            or packet.get('apiKeySource') not in (None, '', 'none')):
        raise ProviderError('Claude 구독 계정으로 다시 로그인하세요.')
    email = packet.get('email')
    if not isinstance(email, str) or len(email) > 320 or not re.fullmatch(r'[^@\s]+@[^@\s]+', email):
        raise ProviderError(_STATUS_ERROR)
    account = {'type': 'claudeai', 'email': email}
    plan = packet.get('subscriptionType')
    if isinstance(plan, str) and re.fullmatch(r'[a-zA-Z0-9 _.-]{1,64}', plan):
        account['planType'] = plan
    return account


def _answer(packet: dict, session_id: str) -> dict:
    text = packet.get('result')
    if (packet.get('type') != 'result' or packet.get('subtype') != 'success'
            or packet.get('is_error') is not False or packet.get('session_id') != session_id
            or packet.get('stop_reason') not in (None, 'end_turn', 'stop_sequence')
            or not isinstance(text, str) or not text.strip() or len(text) > 200000):
        raise ProviderError(_TURN_ERROR)
    answer = {'text': text}
    models = packet.get('modelUsage')
    if isinstance(models, dict) and len(models) == 1:
        actual = next(iter(models))
        if re.fullmatch(r'claude-[A-Za-z0-9._-]{1,150}', actual):
            answer['model'] = actual
    usage = packet.get('usage')
    if isinstance(usage, dict):
        counts = (usage.get('input_tokens'), usage.get('output_tokens'),
                  usage.get('cache_creation_input_tokens', 0), usage.get('cache_read_input_tokens', 0))
        if all(type(n) is int and n >= 0 for n in counts) and sum(counts) < 2**53:
            answer['usage'] = {'totalTokens': sum(counts)}
    return answer


class ClaudeCLI:
    def __init__(self):
        self._lock = threading.RLock()
        self._closed = False
        self._children = set()
        self._logins = {}
        self._turns = set()

    def _start(self, home, cwd, args, *, login=False, prompt=False):
        with self._lock:
            if self._closed:
                raise ProviderError('Claude Code 연결이 종료되었습니다.')
            proc = subprocess.Popen([*_command(), *args], cwd=cwd, env=_environment(home),
                                    stdin=subprocess.PIPE if prompt else subprocess.DEVNULL,
                                    stdout=subprocess.DEVNULL if login else subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, shell=False,
                                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            self._children.add(proc)
            return proc

    def _run(self, home, cwd, args, timeout, stopped, prompt=None):
        proc = self._start(home, cwd, args, prompt=prompt is not None)
        error = _STATUS_ERROR if prompt is None else _TURN_ERROR
        output = []
        finished = threading.Event()

        def exchange():
            # Both writing a long prompt and reading the result may block.
            # Leave cancellation and the deadline on the calling thread.
            try:
                with proc.stdout:
                    if proc.stdin is not None:
                        with proc.stdin:
                            proc.stdin.write(prompt.encode('utf-8'))
                    output.append(proc.stdout.read(MAX_RESULT + 1))
            except (OSError, ValueError):
                pass
            finally:
                finished.set()

        try:
            deadline = time.monotonic() + timeout
            threading.Thread(target=exchange, daemon=True).start()
            while True:
                if self._closed or stopped():
                    raise ProviderError(_CANCELLED)
                if time.monotonic() >= deadline:
                    raise ProviderError('Claude Code 응답 시간이 초과됐습니다. 자동 재전송하지 않습니다.')
                if not finished.wait(0.15):
                    continue
                if not output or len(output[0]) > MAX_RESULT:
                    raise ProviderError(error)
                try:
                    code = proc.wait(timeout=0.15)
                    break
                except subprocess.TimeoutExpired:
                    continue
            packet = json.loads(output[0].decode('utf-8'))
            if not isinstance(packet, dict):
                raise ProviderError(error)
            return packet, code
        finally:
            _stop(proc)
            finished.wait(1)
            with self._lock:
                self._children.discard(proc)

    def _status(self, home, stopped):
        packet, code = self._run(home, home, ['auth', 'status', '--json'], STATUS_TIMEOUT, stopped)
        return _identity(packet, code)

    def status(self, home: Path) -> dict:
        try:
            return self._status(_home(home), lambda: False)
        except ProviderError:
            raise
        except Exception:
            raise ProviderError(_STATUS_ERROR) from None

    def login_pending(self, home: Path) -> bool:
        # Do not expose an old status while the login process is still replacing it.
        with self._lock:
            return home.resolve() in self._logins

    def login(self, home: Path) -> None:
        try:
            home = _home(home)
            with self._lock:
                if not self._closed and home in self._logins and self._logins[home].poll() is None:
                    return
                if any(key[0] == home for key in self._turns):
                    raise ProviderError('작업 종료 후 Claude 계정을 변경하세요.')
                proc = self._start(home, home, ['auth', 'login', '--claudeai'], login=True)
                self._logins[home] = proc
                threading.Thread(target=self._finish_login, args=(home, proc), daemon=True).start()
        except ProviderError:
            raise
        except Exception:
            raise ProviderError('Claude Code 로그인을 시작할 수 없습니다.') from None

    def _finish_login(self, home, proc):
        try:
            proc.wait(timeout=LOGIN_TIMEOUT)
        except (OSError, subprocess.TimeoutExpired):
            _stop(proc)
        finally:
            with self._lock:
                self._children.discard(proc)
                if self._logins.get(home) is proc:
                    del self._logins[home]

    def turn(self, home: Path, cwd: Path, session_id: str, fresh: bool, prompt: str,
             stopped: Callable[[], bool], account: dict, model: str = '') -> dict:
        try:
            if (type(fresh) is not bool or not isinstance(session_id, str)
                    or not re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', session_id)
                    or not UUID(session_id).int or model not in ('', 'sonnet', 'opus', 'haiku')
                    or not isinstance(prompt, str) or not prompt.strip()):
                raise ProviderError('Claude 대화 ID와 모델 및 요청 내용을 확인하세요.')
            home = _home(home)
            cwd = Path(cwd).resolve(strict=True)
            if not cwd.is_dir():
                raise ProviderError('Claude 프로젝트 폴더를 확인하세요.')
            key = (home, session_id)
            with self._lock:
                if home in self._logins or key in self._turns:
                    raise ProviderError('Claude 로그인 또는 대화가 이미 진행 중입니다.')
                self._turns.add(key)
            try:
                if stopped():
                    raise ProviderError(_CANCELLED)
                actual = self._status(home, stopped)
                if (not actual or account.get('type') != 'claudeai'
                        or actual['email'].casefold() != account.get('email', '').casefold()):
                    raise ProviderError('Claude 로그인 계정이 일치하지 않아 전송하지 않았습니다.')
                args = ['--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands',
                        '--permission-mode', 'dontAsk', '-p', '--output-format', 'json',
                        '--session-id' if fresh else '--resume', session_id]
                if model:
                    args.extend(['--model', model])
                if stopped():
                    raise ProviderError(_CANCELLED)
                packet, code = self._run(home, cwd, args, TURN_TIMEOUT, stopped, prompt)
                if code:
                    raise ProviderError(_TURN_ERROR)
                return _answer(packet, session_id)
            finally:
                with self._lock:
                    self._turns.discard(key)
        except ProviderError:
            raise
        except Exception:
            raise ProviderError(_TURN_ERROR) from None

    def close(self) -> None:
        with self._lock:
            self._closed = True
            children = list(self._children)
        for proc in children:
            _stop(proc)
