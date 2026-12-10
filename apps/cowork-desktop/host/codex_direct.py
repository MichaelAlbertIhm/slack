"""Official Codex app-server transport, owned by a Dorka connection."""
import json
import os
from pathlib import Path
import queue
import shutil
import subprocess
import threading


class ProviderError(Exception):
    pass


def executable():
    explicit = os.environ.get('DORKA_CODEX_EXE')
    if explicit:
        path = Path(explicit)
        if path.is_file() and path.suffix.lower() == '.exe':
            return str(path)
        raise ProviderError('DORKA_CODEX_EXE 실행 파일을 확인하세요.')
    native = shutil.which('codex.exe')
    if native:
        return native
    package = Path(os.environ.get('APPDATA', '')) / 'npm/node_modules/@openai/codex/node_modules'
    matches = list(package.glob('@openai/codex-win32-*/vendor/*/bin/codex.exe'))
    if matches:
        return str(matches[0])
    native = shutil.which('codex')
    if native and Path(native).suffix.lower() not in ('.cmd', '.bat', '.ps1'):
        return native
    raise ProviderError('Codex CLI를 설치하거나 DORKA_CODEX_EXE를 지정하세요.')


class CodexRPC:
    def __init__(self, home, cwd):
        environment = {k: v for k, v in os.environ.items()
                       if not k.startswith('CODEX_') and k not in ('OPENAI_API_KEY',)}
        environment['CODEX_HOME'] = str(home)
        self.pending = {}
        self.listeners = {}
        self.lock = threading.RLock()
        self.writer = threading.Lock()
        self.counter = 0
        self.closed = False
        self.process = subprocess.Popen([executable(), 'app-server', '--listen', 'stdio://'],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            cwd=str(cwd), env=environment, creationflags=0x08000000 if os.name == 'nt' else 0)
        threading.Thread(target=self.read, daemon=True).start()
        try:
            self.request('initialize', {'clientInfo': {'name': 'dorka', 'title': 'Dorka', 'version': '0.2.0'},
                                        'capabilities': {'experimentalApi': False}})
            self.send({'method': 'initialized', 'params': {}})
        except Exception:
            self.close()
            raise

    def send(self, packet):
        with self.writer:
            if self.closed:
                raise ProviderError('Codex 연결이 끊겼습니다. 불확실한 요청은 재전송하지 않습니다.')
            try:
                self.process.stdin.write((json.dumps(packet, ensure_ascii=False) + '\n').encode())
                self.process.stdin.flush()
            except (OSError, ValueError):
                raise ProviderError('Codex 전송 연결이 끊겼습니다. 자동 재전송하지 않습니다.') from None

    def request(self, method, params, timeout=12):
        with self.lock:
            self.counter += 1
            request_id = self.counter
            response = queue.Queue(1)
            self.pending[request_id] = response
        try:
            self.send({'id': request_id, 'method': method, 'params': params})
            try:
                packet = response.get(timeout=timeout)
            except queue.Empty:
                self.close()
                raise ProviderError('Codex 응답 시간이 초과되었습니다. 전송 여부를 확인한 뒤 다시 시도하세요.') from None
            if 'error' in packet:
                raise ProviderError(str(packet['error'].get('message', 'Codex 요청 실패'))[:1500])
            return packet.get('result', {})
        finally:
            with self.lock:
                self.pending.pop(request_id, None)

    def subscribe(self, thread_id):
        with self.lock:
            if thread_id in self.listeners:
                raise ProviderError('이 Codex 대화에서 이미 작업 중입니다.')
            stream = queue.Queue(4096)
            self.listeners[thread_id] = stream
            return stream

    def unsubscribe(self, thread_id):
        with self.lock:
            self.listeners.pop(thread_id, None)

    def read(self):
        try:
            while True:
                line = self.process.stdout.readline(4 * 1024 * 1024 + 1)
                if not line:
                    break
                if len(line) > 4 * 1024 * 1024:
                    raise ValueError('frame too large')
                packet = json.loads(line)
                with self.lock:
                    if 'method' not in packet:
                        target = self.pending.get(packet.get('id'))
                        if target:
                            target.put_nowait(packet)
                        continue
                    params = packet.get('params') or {}
                    target = self.listeners.get(params.get('threadId'))
                    if target:
                        target.put_nowait(packet)
                    elif 'id' in packet:
                        self.send({'id': packet['id'], 'error': {'code': -32601,
                                   'message': 'No active Dorka owner for this request'}})
        except Exception:
            pass
        finally:
            self.close()

    def close(self):
        with self.lock:
            if self.closed:
                return
            self.closed = True
            packet = {'error': {'message': 'Codex 실행 연결이 종료되었습니다.'}}
            for target in list(self.pending.values()) + list(self.listeners.values()):
                try:
                    target.put_nowait(packet)
                except queue.Full:
                    pass
        try:
            self.process.terminate()
            self.process.wait(timeout=2)
        except (OSError, subprocess.TimeoutExpired):
            try:
                self.process.kill()
            except OSError:
                pass
