"""Hermetic subprocess tests. No real Claude binary, user profile or network."""
import json
from pathlib import Path
import sys
import threading
import time
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import claude_cli as transport
from codex_direct import ProviderError


ACCOUNT = {'type': 'claudeai', 'email': 'demo@example.test'}
SID = str(uuid4())
PROMPT = '임시 비공개 요청\n--model sonnet\n"두 번째 줄"'


def test_older_install_has_no_access_to_private_configuration(tmp_path, monkeypatch):
    older, supported = tmp_path / 'older.exe', tmp_path / 'supported.exe'
    older.touch()
    supported.touch()
    monkeypatch.setattr(transport, '_installations', lambda: [older, supported])
    seen = []

    def help_only(command, **options):
        assert command[1:] == ['--help']
        assert options['env']['CLAUDE_CONFIG_DIR'] == options['cwd']
        assert options['stdin'] == transport.subprocess.DEVNULL
        seen.append(command[0])
        flags = (b'--strict-mcp-config --disable-slash-commands --tools --permission-mode '
                 b'dontAsk --session-id --resume --print --output-format --model')
        if command[0] == str(supported) and supported.stat().st_size == 0:
            flags += b' --safe-mode'
        return transport.subprocess.CompletedProcess(command, 0, stdout=flags)

    monkeypatch.setattr(transport.subprocess, 'run', help_only)
    assert transport._command() == [str(supported)]
    assert transport._command() == [str(supported)]
    assert seen == [str(older), str(supported)]
    supported.write_bytes(b'changed')
    with pytest.raises(ProviderError, match='안전 모드'):
        transport._command()

# A subprocess instead of a Popen stub exercises Windows argv quoting, UTF-8,
# pipe backpressure, timeout and cancellation without running the provider.
STUB = r'''
import json, os, sys, time
from pathlib import Path

home = Path(os.environ['CLAUDE_CONFIG_DIR'])
assert home == Path(os.environ['HOME']) == Path(os.environ['USERPROFILE'])
assert home == Path(__file__).parent / 'isolated'
assert os.environ['CLAUDE_CODE_SAFE_MODE'] == '1'
assert not any(k.startswith(('ANTHROPIC_', 'AWS_', 'GOOGLE_', 'OPENAI_', 'AZURE_')) for k in os.environ)
assert not any(k in os.environ for k in ['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'NODE_OPTIONS'])
args = sys.argv[1:]
with (home / 'calls.jsonl').open('a', encoding='utf-8') as log:
    print(json.dumps(args), file=log)
case = (home / 'case').read_text(encoding='utf-8')
print('stderr-do-not-log', file=sys.stderr)
if args == ['auth','status','--json']:
    assert Path.cwd() == home
    if case == 'no-login':
        print('{"loggedIn": false}')
        sys.exit(1)
    if case == 'bad-status':
        print('status-do-not-log')
        sys.exit(2)
    data = dict(loggedIn=True, authMethod='claude.ai', apiProvider='firstParty',
                email='demo@example.test', subscriptionType='max', private='do-not-log')
    if case == 'api-key': data['authMethod'] = 'apiKey'
    if case == 'mixed': data['apiKeySource'] = 'ANTHROPIC_API_KEY'
    if case == 'unknown': del data['email']
    if case == 'non-native': data['apiProvider'] = 'bedrock'
    print(json.dumps(data))
elif args == ['auth','login','--claudeai']:
    assert Path.cwd() == home
    (home/'login-started').touch()
    print('login-url-do-not-log')
    time.sleep(60)
else:
    assert Path.cwd() == home.parent / 'project'
    (home/'turn-started').touch()
    if case == 'hang': time.sleep(60)
    prompt = sys.stdin.buffer.read().decode('utf-8')
    assert not any(prompt in x for x in args)
    sid = args[args.index('--session-id' if '--session-id' in args else '--resume') + 1]
    result = dict(type='result', subtype='success', is_error=False, result=prompt,
                  session_id=sid, stop_reason='end_turn',
                  modelUsage={'claude-sonnet-example': {}},
                  usage=dict(input_tokens=5,output_tokens=10,cache_read_input_tokens=8,
                             cache_creation_input_tokens=2), private='do-not-log')
    if case == 'bad-result':
        print('do-not-log')
        sys.exit(0)
    if case == 'failure': result.update(is_error=True, result='do-not-log')
    if case == 'mismatch': result['session_id'] = 'wrong-session'
    if case == 'truncated': result['stop_reason'] = 'max_tokens'
    if case == 'incomplete': result['subtype'] = 'error_during_execution'
    if case == 'unknown-usage':
        result['usage']['output_tokens'] = True
        result['modelUsage']['claude-haiku-example'] = {}
    print(json.dumps(result))
    if case == 'lost': sys.exit(2)
'''


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    home = tmp_path / 'isolated'
    home.mkdir()
    project = tmp_path / 'project'
    project.mkdir()
    executable = tmp_path / 'stub.py'
    executable.write_text(STUB, encoding='utf-8')
    monkeypatch.setattr(transport, '_command', lambda: [sys.executable, '-I', '-B', str(executable)])
    for name in ('ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
                 'OPENAI_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR',
                 'CLAUDE_CODE_USE_BEDROCK', 'NODE_OPTIONS', 'AWS_ACCESS_KEY_ID', 'GOOGLE_API_KEY'):
        monkeypatch.setenv(name, 'should-never-reach-the-cli')
    cli = transport.ClaudeCLI()
    (home / 'case').write_text('normal', encoding='utf-8')
    try:
        yield cli, home, project
    finally:
        cli.close()


def calls(home):
    return [json.loads(line) for line in (home / 'calls.jsonl').read_text(encoding='utf-8').splitlines()]


def send(fixture, **changes):
    cli, home, cwd = fixture
    args = dict(home=home, cwd=cwd, session_id=SID, fresh=True, prompt=PROMPT,
                stopped=lambda: False, account=ACCOUNT)
    return cli.turn(**{**args, **changes})


def wait_until(check):
    deadline = time.monotonic() + 5
    while not check():
        assert time.monotonic() < deadline
        time.sleep(0.03)


def test_private_status_and_logged_out(isolated, capfd):
    cli, home, _ = isolated
    assert cli.status(home) == {**ACCOUNT, 'planType': 'max'}
    (home / 'case').write_text('no-login')
    assert cli.status(home) == {}
    with pytest.raises(ProviderError):
        send(isolated)
    assert calls(home) == [['auth', 'status', '--json']] * 3
    assert capfd.readouterr() == ('', '')


@pytest.mark.parametrize('case', ['api-key', 'mixed', 'non-native', 'unknown', 'bad-status'])
def test_reject_unverified_credentials(isolated, case, capfd):
    _, home, _ = isolated
    (home / 'case').write_text(case)
    with pytest.raises(ProviderError) as rejected:
        send(isolated)
    assert 'do-not-log' not in str(rejected.value)
    assert calls(home) == [['auth', 'status', '--json']]
    assert capfd.readouterr() == ('', '')


@pytest.mark.parametrize('fresh,model', [(True, ''), (True, 'opus'), (False, 'haiku'), (False, 'sonnet')])
def test_turn_only_uses_stdin_and_returns_public_text(isolated, fresh, model, capfd):
    _, home, _ = isolated
    assert send(isolated, fresh=fresh, model=model) == {
        'text': PROMPT, 'model': 'claude-sonnet-example', 'usage': {'totalTokens': 25}}
    status, turn = calls(home)
    assert status == ['auth', 'status', '--json']
    assert turn == ['--safe-mode', '--tools', '', '--strict-mcp-config', '--disable-slash-commands',
                    '--permission-mode', 'dontAsk', '-p', '--output-format', 'json',
                    '--session-id' if fresh else '--resume', SID] + (['--model', model] if model else [])
    assert capfd.readouterr() == ('', '')


def test_no_assumptions_about_partial_usage_or_multiple_models(isolated):
    _, home, _ = isolated
    (home / 'case').write_text('unknown-usage')
    assert send(isolated) == {'text': PROMPT}


def test_untrusted_options_account_change_and_pre_cancel(isolated):
    _, home, _ = isolated
    for patch in ({'session_id': '--continue'}, {'session_id': 'last'}, {'fresh': 'false'},
                  {'model': 'default'}, {'model': '--help'}, {'stopped': lambda: True}):
        with pytest.raises(ProviderError):
            send(isolated, **patch)
    assert not (home / 'calls.jsonl').exists()
    for account in ({}, {**ACCOUNT, 'email': 'other@example.test'}, {**ACCOUNT, 'type': 'apiKey'}):
        with pytest.raises(ProviderError):
            send(isolated, account=account)
    assert calls(home) == [['auth', 'status', '--json']] * 3


@pytest.mark.parametrize('case', ['failure', 'lost', 'incomplete', 'truncated', 'bad-result', 'mismatch'])
def test_never_retry_or_log_untrusted_failure(isolated, case, capfd):
    _, home, _ = isolated
    (home / 'case').write_text(case)
    with pytest.raises(ProviderError) as rejected:
        send(isolated)
    assert str(rejected.value) == transport._TURN_ERROR
    assert len(calls(home)) == 2
    assert capfd.readouterr() == ('', '')


def test_duplicate_browser_login_and_close(isolated, capfd):
    cli, home, _ = isolated
    cli.login(home)
    cli.login(home)
    wait_until((home / 'login-started').exists)
    with pytest.raises(ProviderError):
        send(isolated)
    assert calls(home) == [['auth', 'login', '--claudeai']]
    proc = cli._logins[home.resolve()]
    cli.close()
    assert proc.poll() is not None
    with pytest.raises(ProviderError):
        cli.status(home)
    assert capfd.readouterr() == ('', '')


def test_login_timeout_releases_slot_for_explicit_retry(isolated, monkeypatch):
    cli, home, _ = isolated
    monkeypatch.setattr(transport, 'LOGIN_TIMEOUT', 0.6)
    cli.login(home)
    wait_until((home / 'login-started').exists)
    wait_until(lambda: not cli._logins and not cli._children)
    assert calls(home) == [['auth', 'login', '--claudeai']]
    cli.login(home)
    wait_until(lambda: len(calls(home)) == 2)
    assert calls(home) == [['auth', 'login', '--claudeai']] * 2


def test_cancel_inflight_and_reject_duplicate_turn(isolated):
    cli, home, _ = isolated
    (home / 'case').write_text('hang')
    cancel = threading.Event()
    errors = []

    def run():
        try:
            send(isolated, stopped=cancel.is_set, prompt='x' * 500000)
        except ProviderError as error:
            errors.append(str(error))

    worker = threading.Thread(target=run)
    worker.start()
    try:
        wait_until((home / 'turn-started').exists)
        with pytest.raises(ProviderError):
            send(isolated)
        with pytest.raises(ProviderError):
            cli.login(home)
    finally:
        cancel.set()
        worker.join(4)
    assert not worker.is_alive() and errors == [transport._CANCELLED]
    assert not cli._children and len(calls(home)) == 2


def test_timeout_and_output_limit(isolated, monkeypatch):
    cli, home, _ = isolated
    (home / 'case').write_text('hang')
    monkeypatch.setattr(transport, 'TURN_TIMEOUT', 0.3)
    with pytest.raises(ProviderError, match='초과'):
        send(isolated)
    assert not cli._children
    (home / 'case').write_text('normal')
    monkeypatch.setattr(transport, 'MAX_RESULT', 1024)
    monkeypatch.setattr(transport, 'TURN_TIMEOUT', 10)
    with pytest.raises(ProviderError):
        send(isolated, prompt='x' * 200000)
    assert not cli._children and len(calls(home)) == 4


def test_default_profile_rejected_and_private_exception_is_hidden(isolated, monkeypatch):
    cli, home, _ = isolated
    monkeypatch.setattr(Path, 'home', classmethod(lambda cls: home.parent))
    with pytest.raises(ProviderError):
        cli.status(home.parent / '.claude')
    assert not (home.parent / '.claude').exists()

    def fail():
        raise OSError('do-not-log')

    monkeypatch.setattr(transport, '_command', fail)
    for operation in (lambda: cli.login(home), lambda: cli.status(home), lambda: send(isolated)):
        with pytest.raises(ProviderError) as rejected:
            operation()
        assert 'do-not-log' not in str(rejected.value)
