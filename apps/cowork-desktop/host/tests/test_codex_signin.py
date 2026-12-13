"""Synthetic sign-in, no PC profile, app-server process or actual web browser."""
import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from test_backend import world, task, task_row
from test_connections import FreshRPC
import connections


ACCOUNT = {'account': {'type': 'chatgpt', 'email': 'sample@example.invalid', 'planType': 'pro'}}
PC = {'name': 'PC', 'mode': 'existing', 'client_id': 'pc-create-0001'}
NEW = {'name': 'Private', 'mode': 'isolated', 'client_id': 'new-create-0001'}


@pytest.fixture
def fake(world, tmp_path, monkeypatch):
    store = world[0].state.store
    fake = SimpleNamespace(store=store, client=world[1][1], owner=world[2][1], replies=ACCOUNT, after_list=None,
                           login={'type': 'chatgpt', 'authUrl': 'https://auth.openai.com/oauth/authorize?state=test'},
                           opened=[], calls=[], rpcs=[])

    class TestPath(type(Path())):
        @classmethod
        def home(cls):
            return tmp_path / 'synthetic-profile'

    class AccountRPC(FreshRPC):
        def __init__(self, home, cwd):
            super().__init__(home, cwd)
            fake.rpcs.append(self)
            self.home, self.cwd = Path(home), Path(cwd)

        def request(self, method, params):
            fake.calls.append((method, params))
            if method == 'account/read':
                if isinstance(fake.replies, Exception):
                    raise fake.replies
                return fake.replies
            if method == 'account/login/start':
                return fake.login
            if method == 'thread/list':
                if fake.after_list:
                    fake.replies = fake.after_list
                return {'data': [{'id': 'sample-thread', 'name': 'Thread sample', 'cwd': 'fixture'}]}
            return super().request(method, params)

    monkeypatch.setattr(connections, 'Path', TestPath)
    monkeypatch.setattr(connections.webbrowser, 'open', lambda url: fake.opened.append(url) or True)
    monkeypatch.delenv('DORKA_PC_OWNER', raising=False)
    store.connections.factory = AccountRPC
    return fake


def google(fake, email):
    with fake.store.db(True) as c:
        c.execute("""CREATE TABLE external_identities(provider TEXT,subject TEXT,user_id TEXT,email TEXT,
                           PRIMARY KEY(provider,subject))""")
        c.execute("INSERT INTO external_identities VALUES('google','sub',?,?)", (fake.owner, email))


def register(fake, body=NEW):
    response = fake.client.post('/api/connections', json=body)
    assert response.status_code == 200, response.text
    return response.json()['id']


def test_blank_cwd_is_private_and_explicit_cwd_and_receipts_are_stable(fake, tmp_path, world):
    cid = register(fake)
    row = fake.store.connections.row(cid, fake.owner)
    cwd = Path(row['cwd'])
    assert cwd.is_dir() and cwd == tmp_path.resolve() / 'working' / fake.owner / 'codex'
    assert not cwd.is_relative_to(Path(row['home'])) and not Path(row['home']).is_relative_to(cwd)
    assert register(fake, {**NEW, 'cwd': '  '}) == cid
    other = world[1][2].post('/api/connections', json=NEW).json()['id']
    assert fake.store.connections.row(other, world[2][2])['cwd'] != row['cwd']
    explicit = tmp_path / 'my-project'
    explicit.mkdir()
    assert fake.client.post('/api/connections', json={**NEW, 'cwd': str(explicit)}).status_code == 409
    custom = register(fake, {**NEW, 'client_id': 'custom-0001', 'cwd': str(explicit)})
    assert fake.store.connections.row(custom, fake.owner)['cwd'] == str(explicit.resolve())
    assert fake.client.post('/api/connections',
        json={**NEW, 'client_id': 'missing-0001', 'cwd': str(tmp_path/'missing')}).status_code == 409
    assert not fake.rpcs


def test_pc_requires_verified_google_or_pinned_owner_and_discards_probe(fake, world, tmp_path):
    assert fake.client.post('/api/connections', json=PC).status_code == 409
    assert not fake.rpcs
    google(fake, 'Sample@EXAMPLE.invalid')
    cid = register(fake, PC)
    assert fake.calls == [('account/read', {'refreshToken': False})]
    assert fake.rpcs[0].home == tmp_path/'synthetic-profile'/'.codex'
    assert fake.rpcs[0].closed and not fake.store.connections.runtimes
    row = fake.store.connections.row(cid, fake.owner)
    assert row['account'] == '{}' and row['account_key'] and row['status'] == 'not_checked'
    assert 'sample@example.invalid' not in json.dumps(row)
    assert register(fake, PC) == cid
    assert world[1][2].post('/api/connections', json=PC).status_code == 409
    assert fake.client.post(f'/api/connections/{cid}/login').status_code == 409
    assert len(fake.calls) == 1 and not fake.opened
    fake.replies = {'account': {'type': 'chatgpt', 'email': 'changed@example.invalid'}}
    response = fake.client.post(f'/api/connections/{cid}/refresh')
    assert response.status_code == 409 and 'changed@example.invalid' not in response.text
    assert fake.store.connections.row(cid, fake.owner)['account_key'] == row['account_key']


@pytest.mark.parametrize('identity', ['id', 'username'])
def test_explicit_pc_owner_and_preexisting_registration(fake, world, monkeypatch, identity):
    monkeypatch.setenv('DORKA_PC_OWNER', fake.owner if identity == 'id' else 'tester1')
    assert world[1][2].post('/api/connections', json=PC).status_code == 409
    assert not fake.rpcs
    fake.replies = {'account': {'type': 'chatgpt', 'email': None}, 'userId': 'synthetic-user'}
    cid = register(fake, PC)
    assert fake.rpcs[0].closed
    monkeypatch.delenv('DORKA_PC_OWNER')
    assert fake.client.delete(f'/api/connections/{cid}').status_code == 200
    assert register(fake, {**PC, 'client_id': 'reconnect-0001'}) == cid
    assert len(fake.calls) == 1
    response = fake.client.post(f'/api/connections/{cid}/refresh')
    assert response.json()['status'] == 'connected' and 'synthetic-user' not in response.text


@pytest.mark.parametrize('bad', [
    {'account': {'type': 'chatgpt', 'email': 'wrong@example.invalid'}},
    {'account': {'type': 'chatgpt', 'email': None}, 'userId': 'private-id'},
    {'account': {'type': 'chatgpt'}}, {'account': None}, {},
    {'account': {'type': 'apiKey', 'email': 'sample@example.invalid'}},
    connections.ProviderError('private error'),
])
def test_unverified_pc_never_persists_or_discloses_profile(fake, bad):
    google(fake, 'sample@example.invalid')
    fake.replies = bad
    response = fake.client.post('/api/connections', json=PC)
    assert response.status_code == 409
    assert not any(text in response.text for text in ('@example.invalid', 'private-id', 'private error'))
    assert len(fake.rpcs) == 1 and fake.rpcs[0].closed
    assert not fake.store.connections.runtimes
    with fake.store.db() as c:
        for table in ('connections', 'connection_operations', 'external_targets'):
            assert c.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0


def test_login_only_opens_an_approved_chatgpt_url(fake):
    path = f'/api/connections/{register(fake)}/login'
    valid = fake.login.copy()
    for url in ('http://auth.openai.com/login', 'https://auth.openai.com.invalid/',
                'https://other@auth.openai.com/', 'https://chatgpt.com:8443/login',
                'https://auth.openai.com/\nprivate', 'https://[invalid'):
        fake.login = {**valid, 'authUrl': url}
        assert fake.client.post(path).status_code == 409
    fake.login = {**valid, 'type': 'apiKey'}
    assert fake.client.post(path).status_code == 409
    assert not fake.opened
    fake.login = valid
    response = fake.client.post(path)
    assert response.status_code == 200 and fake.opened == [valid['authUrl']]
    assert 'state=test' not in response.text
    assert fake.calls[-1] == ('account/login/start', {'type': 'chatgpt'})


def test_thread_visibility_check_and_account_change_during_list(fake):
    path = f'/api/connections/{register(fake)}/targets'
    assert fake.client.get(path).json()['targets'][0]['title'] == 'Thread sample'
    assert fake.calls[1][0] == 'thread/list' and fake.calls[1][1]['currentAccountOnly'] is True
    with fake.store.db(True) as c:
        c.execute('DELETE FROM external_targets')
    fake.after_list = {'account': {'type': 'chatgpt', 'email': 'foreign@example.invalid'}}
    denied = fake.client.get(path)
    assert denied.status_code == 409 and 'Thread sample' not in denied.text
    with fake.store.db() as c:
        assert c.execute('SELECT COUNT(*) FROM external_targets').fetchone()[0] == 0


@pytest.mark.parametrize('bad', [
    {'account': {'type': 'chatgpt', 'email': 'different@example.invalid'}},
    {'account': {'type': 'apiKey'}, 'userId': 'fake-user'},
    {'account': {'type': 'chatgpt'}}, {'account': None}, connections.ProviderError('private error'),
])
def test_failure_clears_connected_state_and_blocks_list_creation_and_delivery(fake, world, bad):
    cid = register(fake)
    path = f'/api/connections/{cid}'
    target = fake.client.post(path+'/targets').json()['id']
    assert fake.client.put(f'/api/agents/{world[3]}/binding', json={
        'provider': 'codex', 'connection_id': cid, 'target_id': target, 'revision': 1}).status_code == 200
    tid = task(world, client=1).json()['id']
    fake.replies = bad
    fake.calls.clear()
    fake.store.tick()
    fake.store.orca_jobs[tid].join(4)
    assert task_row(world, tid)['state'] == 'failed'
    assert fake.client.get(path+'/targets').status_code == 409
    assert fake.client.post(path+'/targets').status_code == 409
    assert fake.client.get(path+'/models').status_code == 409
    assert all(call[0] == 'account/read' for call in fake.calls)
    listing = fake.client.get('/api/connections').json()['connections'][0]
    assert listing['status'] == 'login_required' and listing['account'] == {}
    fake.replies = ACCOUNT
    assert fake.client.post(path+'/refresh').json()['status'] == 'connected'
