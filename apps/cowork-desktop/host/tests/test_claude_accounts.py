"""Claude account and delivery contracts. No installed CLI, PC history or credentials."""
import json
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import UUID

import pytest

from test_backend import task_row, world
from connections import ProviderError


ACCOUNT = {'type': 'claudeai', 'email': 'test@example.invalid', 'planType': 'fixture'}
BODY = {'client_id': 'sample-connection', 'name': '요약자', 'title': '본인만 보는 제목', 'model': 'sonnet'}


class FakeCLI:
    def __init__(self):
        self.account = {}
        self.homes = []
        self.logins = []
        self.pending_logins = set()
        self.turns = []
        self.entered = Event()
        self.release = Event()
        self.release.set()
        self.error = False

    def status(self, home):
        self.homes.append(home)
        return self.account

    def login(self, home):
        self.logins.append(home)
        self.pending_logins.add(home)

    def login_pending(self, home):
        return home in self.pending_logins

    def turn(self, home, cwd, session_id, fresh, prompt, stopped, account, model=''):
        self.turns.append((home, cwd, session_id, fresh, prompt, account, model))
        self.entered.set()
        if not self.release.wait(5) or self.error or stopped():
            raise ProviderError('synthetic-private-error')
        return {'text': '합성 결과', 'model': 'claude-fixture', 'usage': {'totalTokens': 13},
                'private': 'not-for-display'}

    def close(self):
        self.release.set()


@pytest.fixture
def claude(world):
    app, clients, _, _, rid, _, _ = world
    store = app.state.store
    api = store.claude
    api.cli = FakeCLI()
    yield store, api.cli, clients[0], f'/api/rooms/{rid}/claude/deploy'
    api.cli.close()


def place(claude):
    _, cli, client, path = claude
    cli.account = ACCOUNT.copy()
    response = client.post('/api/claude/refresh')
    assert response.json()['status'] == 'connected'
    deployed = client.post(path, json=BODY)
    assert deployed.status_code == 200, deployed.text
    return deployed.json()


def submit(world, agent, key='request-first', who=0):
    return world[1][who].post(f'/api/rooms/{world[4]}/tasks', json={
        'agent_id': agent, 'object_id': world[5], 'client_id': key, 'title': '검토', 'text': '간단히 요약'})


def finish(store, tid):
    thread = store.orca_jobs[tid]
    thread.join(5)
    assert not thread.is_alive()


def test_private_sign_in_and_pinned_account(claude, world, tmp_path):
    store, cli, client, path = claude
    assert client.post('/api/claude/login').json() == {'status': 'login_required', 'account': {}, 'targets': []}
    assert client.post(path, json=BODY).status_code == 409
    assert world[1][1].post('/api/claude/login').status_code == 200
    assert len(set(cli.logins)) == 2
    assert all(home.is_relative_to(tmp_path.resolve()) for home in cli.logins)
    receipt = place(claude)
    cli.account = dict(ACCOUNT, email=ACCOUNT['email'].upper(), planType='changed', token='private-token')
    status = client.post('/api/claude/refresh').json()
    assert status['account'] == {'email': cli.account['email'], 'planType': 'changed'}
    assert status['targets'] == [{'id': receipt['target_id'], 'title': BODY['title'], 'agent_id': receipt['id'],
                                  'model': 'sonnet', 'revision': 1, 'state': 'new'}]
    cli.account = dict(ACCOUNT, email='other@example.invalid')
    response = client.post('/api/claude/refresh')
    assert response.status_code == 409 and 'other@example.invalid' not in response.text
    assert client.post('/api/claude/login').status_code == 409
    assert client.post(path, json={**BODY, 'client_id': 'different-id'}).status_code == 409
    assert submit(world, receipt['id']).status_code == 409
    assert not cli.turns
    # A receipt can still be checked without creating anything or re-authenticating.
    assert client.post(path, json=BODY).json() == receipt
    cli.account = {}
    assert client.post('/api/claude/refresh').json()['targets'] == []
    cli.account = ACCOUNT
    assert client.post('/api/claude/refresh').json()['targets'] == status['targets']


def test_deploy_is_scoped_idempotent_and_never_rebinds(claude, world):
    store, cli, client, path = claude
    other = world[1][1]
    receipt = place(claude)
    aid, target = receipt['id'], receipt['target_id']
    assert client.post(path, json=BODY).json() == receipt
    assert client.post(path, json={**BODY, 'model': 'opus'}).status_code == 409
    for invalid in ({'session_id': target}, {'model': 'unknown'}, {'name': 'x'*41}, {'title': 'x'*81}, {'title': ' '}):
        assert client.post(path, json={**BODY, 'client_id': 'new-invalid', **invalid}).status_code == 422
    reuse = {'target_id': target, 'client_id': 'reuse-001'}
    assert other.post(path, json=reuse).status_code == 403
    assert BODY['title'] not in other.get(f'/api/rooms/{world[4]}').text
    assert other.post('/api/claude/refresh').json()['targets'] == []
    foreign = other.post('/api/rooms', json={'name': 'other'}).json()['id']
    assert other.post(f'/api/rooms/{foreign}/claude/deploy', json=reuse).status_code == 409
    second = client.post('/api/rooms', json={'name': 'second'}).json()['id']
    again = f'/api/rooms/{second}/claude/deploy'
    assert client.post(again, json={**reuse, 'model': 'opus'}).status_code == 409
    assert client.post(again, json=reuse).json() == {**receipt, 'room_id': second}
    assert client.post(path, json=reuse).status_code == 409
    with store.db(True) as c:
        assert c.execute('SELECT count(*) FROM claude_targets').fetchone()[0] == 1
        assert store.claude.title(c, aid, world[2][1]) == ''
        c.execute('UPDATE agents SET shared=1 WHERE id=?', (aid,))
    assert submit(world, aid, who=1).status_code == 403
    assert client.put(f'/api/agents/{aid}/binding', json={'provider': 'claude_code', 'revision': 1}).status_code == 409
    assert client.put(f'/api/agents/{aid}/binding', json={'provider': '', 'revision': 1}).status_code == 409
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'new'
    # A legacy client or external writer must not silently recycle a session.
    with store.db(True) as c:
        c.execute("UPDATE agents SET binding='{}' WHERE id=?", (aid,))
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'blocked'
    assert client.post(path, json={**reuse, 'client_id': 'after-rebind'}).status_code == 409
    assert not cli.turns


def test_reauth_only_original_owner_refresh_can_restore_existing_chat(claude, world):
    store, cli, client, path = claude
    waiting = {'status': 'login_required', 'account': {}, 'targets': []}
    assert client.post('/api/claude/reauth').status_code == 409
    receipt = place(claude)
    aid = receipt['id']
    tid = submit(world, aid).json()['id']
    store.tick()
    finish(store, tid)
    before = client.post('/api/claude/refresh').json()
    assert before['targets'][0]['state'] == 'ready'
    home, cwd, session = cli.turns[0][:3]
    assert world[1][1].post('/api/claude/reauth', json={'owner_id': world[2][0]}).status_code == 409
    assert not cli.logins
    other = dict(ACCOUNT, email='other@example.invalid')
    cli.account = other
    mismatch = client.post('/api/claude/refresh')
    assert mismatch.status_code == 409 and '처음 연결한 계정' in mismatch.text
    assert other['email'] not in mismatch.text and session not in mismatch.text
    assert client.post('/api/claude/reauth').json() == waiting
    assert client.post('/api/claude/reauth').json() == waiting
    assert cli.logins == [home]
    # auth status may still report the last signed-in identity during approval.
    cli.account = ACCOUNT
    probes = len(cli.homes)
    assert client.post('/api/claude/refresh').json() == waiting
    assert len(cli.homes) == probes
    assert submit(world, aid, 'request-waiting').status_code == 409
    assert client.post(path, json={**BODY, 'client_id': 'new-during-login'}).status_code == 409
    assert client.post('/api/rooms', json={'name': 'second', 'agents': [aid]}).status_code == 409
    cli.pending_logins.clear()
    cli.account = other
    mismatch = client.post('/api/claude/refresh')
    assert mismatch.status_code == 409 and '처음 연결한 계정' in mismatch.text
    assert other['email'] not in mismatch.text
    cli.account = {}
    assert client.post('/api/claude/refresh').json() == waiting
    cli.account = ACCOUNT
    assert client.post('/api/claude/login').status_code == 409
    assert client.post(path, json={'target_id': receipt['target_id'], 'client_id': 'reuse-blocked'}).status_code == 409
    assert submit(world, aid, 'request-not-verified').status_code == 409
    assert len(cli.turns) == 1 and cli.logins == [home]
    assert client.post('/api/claude/refresh').json() == before
    second = submit(world, aid, 'request-resume').json()['id']
    store.tick()
    finish(store, second)
    assert len(cli.turns) == 2 and cli.turns[1][:4] == (home, cwd, session, False)
    assert task_row(world, second)['state'] == 'completed'


def test_reauth_denied_while_queued_running_or_stopping(claude, world):
    store, cli, client, _ = claude
    aid = place(claude)['id']
    tid = submit(world, aid).json()['id']
    assert client.post('/api/claude/reauth').status_code == 409
    cli.release.clear()
    store.tick()
    try:
        assert cli.entered.wait(3)
        assert client.post('/api/claude/reauth').status_code == 409
        assert client.post(f'/api/tasks/{tid}/stop').status_code == 200
        assert client.post('/api/claude/reauth').status_code == 409
        assert not cli.logins
        with store.db() as c:
            assert tuple(c.execute('SELECT connected,reauth_pending FROM claude_accounts').fetchone()) == (1, 0)
    finally:
        cli.release.set()
        finish(store, tid)


def test_failed_reauth_launcher_stays_blocked_after_restart(claude, world, monkeypatch, tmp_path):
    from fastapi import FastAPI
    from claude_accounts import ClaudeAccounts

    store, cli, client, _ = claude
    aid = place(claude)['id']
    owner = world[2][0]

    def failed(home):
        raise ProviderError('private-launch-error')

    monkeypatch.setattr(cli, 'login', failed)
    error = client.post('/api/claude/reauth')
    assert error.status_code == 409 and 'private-launch-error' not in error.text
    restored = ClaudeAccounts(FastAPI(), store, lambda: {'id': owner}, tmp_path)
    restored.cli = FakeCLI()
    restored.cli.account = ACCOUNT
    with pytest.raises(ProviderError):
        restored._verify(owner)
    assert not restored.cli.homes
    assert submit(world, aid).status_code == 409
    assert restored.refresh(owner)['targets'][0]['agent_id'] == aid
    restored.close()


def test_concurrent_deploy_checks_once_and_queued_target_cannot_move(claude, world):
    store, cli, client, path = claude
    cli.account = ACCOUNT
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _: client.post(path, json=BODY), range(2)))
    assert all(r.status_code == 200 for r in replies)
    assert replies[0].json() == replies[1].json()
    assert len(cli.homes) == 1
    receipt = replies[0].json()
    with store.db() as c:
        assert c.execute('SELECT COUNT(*) FROM claude_targets').fetchone()[0] == 1
    assert submit(world, receipt['id']).status_code == 200
    second = client.post('/api/rooms', json={'name': 'Second'}).json()['id']
    reuse = {'target_id': receipt['target_id'], 'client_id': 'move-while-busy'}
    assert client.post(f'/api/rooms/{second}/claude/deploy', json=reuse).status_code == 409
    assert not cli.turns


def test_status_errors_disable_delivery_and_do_not_replace_identity(claude, world, monkeypatch):
    _, cli, client, _ = claude
    receipt = place(claude)

    def expired(home):
        raise ProviderError('private cli error')

    with monkeypatch.context() as temp:
        temp.setattr(cli, 'status', expired)
        response = client.post('/api/claude/refresh')
        assert response.status_code == 409 and 'private cli error' not in response.text
        assert submit(world, receipt['id']).status_code == 409
    for account in ({'type': 'api_key'}, {'type': 'claudeai'}, dict(ACCOUNT, email='different@example.invalid')):
        cli.account = account
        assert client.post('/api/claude/refresh').status_code == 409
    cli.account = ACCOUNT
    assert client.post('/api/claude/refresh').json()['targets'][0]['id'] == receipt['target_id']
    assert not cli.turns


def test_first_turn_and_resume_keep_private_uuid_and_model(claude, world, tmp_path):
    store, cli, client, path = claude
    aid = place(claude)['id']
    tid = submit(world, aid).json()['id']
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'busy'
    store.tick()
    finish(store, tid)
    first = task_row(world, tid)
    assert first['state'] == 'completed'
    assert first['result']['text'] == '합성 결과' and first['result']['usage'] == {'totalTokens': 13}
    assert 'private' not in first['result']
    assert submit(world, aid).json()['id'] == tid
    store.claude.run(tid)
    assert len(cli.turns) == 1
    second = client.post(f'/api/rooms/{world[4]}/collaborations', json={
        'agent_id': aid, 'client_id': 'request-next-turn', 'text': '이어서 정리해 주세요.'})
    assert second.status_code == 200, second.text
    store.tick()
    finish(store, second.json()['task_id'])
    assert len(cli.turns) == 2
    home, cwd, session, fresh, prompt, account, model = cli.turns[0]
    assert home != cwd and all(p.is_relative_to(tmp_path.resolve()) for p in (home, cwd))
    assert UUID(session).version == 4 and fresh and '간단히 요약' in prompt
    assert account == ACCOUNT and model == 'sonnet'
    assert cli.turns[1][:4] == (home, cwd, session, False)
    assert cli.turns[1][6] == model
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'ready'
    for response in (client.post('/api/claude/refresh'), client.get('/api/state'),
                     client.get(f'/api/rooms/{world[4]}'), client.get(f'/api/tasks/{tid}')):
        assert session not in response.text
    outsider = world[1][1].get(f'/api/tasks/{tid}').json()
    assert 'input_route' not in outsider and BODY['title'] not in json.dumps(outsider, ensure_ascii=False)


@pytest.mark.parametrize('failure', ['changed', 'logged_out', 'error', 'stopped', 'restart'])
def test_uncertain_first_turn_never_replays_or_resumes(claude, world, failure):
    store, cli, client, path = claude
    aid = place(claude)['id']
    tid = submit(world, aid).json()['id']
    if failure == 'changed':
        cli.account = dict(ACCOUNT, email='changed@example.invalid')
    elif failure == 'logged_out':
        cli.account = {}
        assert client.post('/api/claude/refresh').json()['status'] == 'login_required'
    else:
        cli.release.clear()
        cli.error = failure == 'error'
    store.tick()
    if failure not in ('changed', 'logged_out'):
        assert cli.entered.wait(3)
        store.claude.run(tid)
        assert len(cli.turns) == 1
        if failure == 'restart':
            store.recover()
        if failure == 'stopped':
            assert client.post(f'/api/tasks/{tid}/stop').status_code == 200
            store.tick()
        cli.release.set()
    finish(store, tid)
    row = task_row(world, tid)
    assert row['state'] == {'restart': 'interrupted', 'stopped': 'detached'}.get(failure, 'failed')
    assert 'synthetic-private-error' not in str(row) and not row['result'].get('text')
    cli.account = ACCOUNT
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'blocked'
    assert submit(world, aid, key='after-failure').status_code == 409
    assert submit(world, aid).json()['id'] == tid
    store.tick()
    assert len(cli.turns) == (0 if failure in ('changed', 'logged_out') else 1)


def test_cancel_before_dispatch_keeps_unused_session_new(claude, world):
    store, cli, client, _ = claude
    aid = place(claude)['id']
    tid = submit(world, aid).json()['id']
    assert client.post(f'/api/tasks/{tid}/stop').status_code == 200
    store.tick()
    assert task_row(world, tid)['state'] == 'stopped' and not cli.turns
    assert client.post('/api/claude/refresh').json()['targets'][0]['state'] == 'new'
