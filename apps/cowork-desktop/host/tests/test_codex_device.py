"""Device sign-in contracts with a fake app-server, fake clocks and temporary SQLite."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
import re
import webbrowser

import pytest

from test_backend import world
import codex_device


URL = 'https://auth.openai.com/codex/device'
CODE = 'DEMO-AB12'
LOGIN = 'provider-only-fixture-id'
PRIVATE = (LOGIN, URL, CODE)


class FakeRPC:
    def __init__(self):
        self.closed = False
        self.account = None
        self.start = {'type': 'chatgptDeviceCode', 'userCode': CODE, 'loginId': LOGIN,
                      'verificationUrl': URL, 'internal': 'not-for-browser'}
        self.calls = []
        self.fail = None

    def request(self, method, params):
        self.calls.append((method, params))
        if self.fail == method:
            raise RuntimeError(' '.join(PRIVATE))
        if method == 'account/read':
            return {'account': self.account}
        if method == 'account/login/start':
            return self.start.copy()
        if method == 'account/login/cancel':
            return {'status': 'canceled'}
        raise AssertionError(method)

    def close(self):
        self.closed = True


def create(client):
    response = client.post('/api/connections', json={'mode': 'isolated', 'name': 'Demo'})
    assert response.status_code == 200, response.text
    return response.json()['id']


@pytest.fixture
def setup(world, monkeypatch):
    store = world[0].state.store
    owner = world[1][1]
    rpc = FakeRPC()
    store.connections.factory = lambda *_: rpc
    monkeypatch.setattr(webbrowser, 'open', lambda *_: pytest.fail('unexpected browser launch'))
    timers = []

    class Timeout:
        def __init__(self, seconds, callback, args):
            self.seconds, self.callback, self.args = seconds, callback, args
            self.canceled = False

        def start(self):
            timers.append(self)

        def cancel(self):
            self.canceled = True

        def fire(self):
            # A stale callback may already be scheduled when the timer is canceled.
            self.callback(*self.args)

    monkeypatch.setattr(codex_device, 'Timer', Timeout)
    cid = create(owner)
    return store, owner, rpc, cid, '/api/connections/'+cid, timers


def test_code_seen_once_duplicate_and_competing_operations_blocked(world, setup, caplog):
    store, owner, rpc, cid, path, timers = setup
    outsider = world[1][2]
    assert outsider.post(path+'/device').status_code == 409
    assert not rpc.calls
    response = owner.post(path+'/device')
    assert response.status_code == 200, response.text
    assert response.headers['cache-control'] == 'no-store'
    attempt = response.json()['attempt']
    assert re.fullmatch('[0-9a-f]{32}', attempt)
    assert response.json() == {'attempt': attempt, 'verification_url': URL, 'user_code': CODE, 'ttl_seconds': 300}
    assert len(timers) == 1 and timers[0].seconds == 300
    rejected = [owner.post(path+'/device'), owner.post(path+'/login'), owner.delete(path),
                outsider.post(path+'/device-cancel', json={'attempt': attempt}),
                owner.post(path+'/device-cancel', json={'attempt': '0'*32})]
    assert all(r.status_code == 409 for r in rejected)
    for invalid in (CODE, {'attempt': CODE}, {'attempt': attempt, 'loginId': LOGIN}):
        bad_cancel = owner.post(path+'/device-cancel', json=invalid)
        assert bad_cancel.status_code == 422
        assert all(value not in bad_cancel.text for value in PRIVATE)
    assert rpc.calls == [('account/read', {'refreshToken': False}),
                         ('account/login/start', {'type': 'chatgptDeviceCode'})]
    assert owner.post(path+'/refresh').json()['status'] == 'login_required'
    assert owner.post(path+'/device').status_code == 409
    assert owner.post(path+'/device-cancel', json={'attempt': attempt}).json() == {'ok': True}
    assert rpc.calls[-1] == ('account/login/cancel', {'loginId': LOGIN})
    assert timers[0].canceled
    store.device.require_idle(cid, world[2][1])
    with store.db() as c:
        persisted = ''.join(c.iterdump())
    exposed = caplog.text + persisted + owner.get('/api/state').text + ''.join(r.text for r in rejected)
    assert all(value not in exposed for value in (*PRIVATE, attempt))


def test_require_new_isolated_unauthenticated_connection(setup):
    store, owner, rpc, cid, path, timers = setup
    for mode, status, key in [('existing', 'login_required', ''), ('isolated', 'connected', ''),
                              ('isolated', 'login_required', 'previous-account')]:
        with store.db(True) as c:
            c.execute('UPDATE connections SET mode=?,status=?,account_key=? WHERE id=?', (mode, status, key, cid))
        assert owner.post(path+'/device').status_code == 409
    assert not rpc.calls
    with store.db(True) as c:
        c.execute("UPDATE connections SET account_key='' WHERE id=?", (cid,))
    rpc.account = {'type': 'chatgpt', 'email': 'fixture@example.test'}
    assert owner.post(path+'/device').status_code == 409
    assert rpc.calls == [('account/read', {'refreshToken': False})]
    assert not timers


def test_verified_login_finishes_without_cancel_and_fences_old_timer(setup):
    store, owner, rpc, cid, path, timers = setup
    rpc.start['verificationUrl'] = 'https://chatgpt.com/activate'
    assert owner.post(path+'/device').json()['verification_url'] == rpc.start['verificationUrl']
    rpc.account = {'type': 'chatgpt', 'email': 'fixture@example.test'}
    assert owner.post(path+'/refresh').json()['status'] == 'connected'
    assert timers[0].canceled
    timers[0].fire()
    assert not any(name == 'account/login/cancel' for name, _ in rpc.calls)
    assert owner.post(path+'/device').status_code == 409
    assert owner.delete(path).status_code == 200


@pytest.mark.parametrize('override', [
    {'verificationUrl': URL+'?test=1'}, {'verificationUrl': URL+'#test'},
    {'verificationUrl': 'https://auth.openai.com.example.test/codex/device'},
    {'verificationUrl': 'https://auth.openai.com@other.invalid/codex/device'},
    {'verificationUrl': 'http://chatgpt.com/activate'},
    {'type': 'chatgpt'}, {'userCode': 'CODE\nEXTRA'}, {'userCode': LOGIN},
    {'userCode': 'A'*33}, {'loginId': ''},
])
def test_invalid_response_never_returned_or_left_running(setup, override, caplog):
    _, owner, rpc, _, path, timers = setup
    rpc.start.update(override)
    rejected = owner.post(path+'/device')
    assert rejected.status_code == 503 and not timers
    assert all(value not in rejected.text+caplog.text for value in PRIVATE)
    if rpc.start['loginId']:
        assert rpc.calls[-1] == ('account/login/cancel', {'loginId': LOGIN})
    else:
        assert rpc.closed


@pytest.mark.parametrize('method', ['account/read', 'account/login/start', 'account/login/cancel'])
def test_rpc_error_is_not_a_source_of_private_fields(setup, method, caplog):
    store, owner, rpc, _, path, _ = setup
    rpc.fail = method
    response = owner.post(path+'/device')
    if method == 'account/login/cancel':
        response = owner.post(path+'/device-cancel', json={'attempt': response.json()['attempt']})
        assert rpc.closed
    assert response.status_code in (409, 503)
    assert not store.device._pending
    assert all(value not in response.text+caplog.text for value in PRIVATE)


def test_expiry_does_not_reissue_or_cancel_a_later_request(setup):
    store, owner, rpc, _, path, timers = setup
    first = owner.post(path+'/device').json()
    timers[0].fire()
    assert rpc.calls[-1] == ('account/login/cancel', {'loginId': LOGIN})
    assert len(timers) == 1
    rpc.start['loginId'] = 'replacement-login'
    second = owner.post(path+'/device').json()
    assert first['attempt'] != second['attempt']
    timers[0].fire()
    assert owner.post(path+'/device-cancel', json={'attempt': first['attempt']}).status_code == 409
    assert not timers[1].canceled
    store.device.close()
    store.device.close()
    assert [args['loginId'] for method, args in rpc.calls if method == 'account/login/cancel'] == [
        LOGIN, 'replacement-login']
    assert owner.post(path+'/device').status_code == 503


def test_logout_only_cancels_own_session_even_on_error(world, setup, caplog):
    store, owner, rpc, _, path, timers = setup
    assert owner.post(path+'/device').status_code == 200
    other = world[1][0]
    other_path = '/api/connections/'+create(other)
    other_rpc = FakeRPC()
    store.connections.factory = lambda *_: other_rpc
    assert other.post(other_path+'/device').status_code == 200
    rpc.fail = 'account/login/cancel'
    store.device.cancel_owner(world[2][1])
    assert timers[0].canceled and rpc.closed
    assert not timers[1].canceled and not other_rpc.closed
    assert other.post(other_path+'/device').status_code == 409
    assert all(value not in caplog.text for value in PRIVATE)


def test_simultaneous_requests_only_issue_once(setup):
    _, owner, rpc, _, path, timers = setup
    barrier = Barrier(2)

    def run(_):
        barrier.wait(timeout=5)
        return owner.post(path+'/device').status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(run, range(2))) == [200, 409]
    assert len(timers) == 1
    assert sum(method == 'account/login/start' for method, _ in rpc.calls) == 1


@pytest.mark.parametrize('delayed', ['account/read', 'account/login/start'])
def test_logout_during_issuance_never_returns_late_code(world, setup, delayed, monkeypatch):
    store, owner, rpc, _, path, timers = setup
    entered, leaving = Event(), Event()
    request, guard = rpc.request, store.device.guard

    def wait_for_logout(method, params):
        if method == delayed:
            entered.set()
            assert leaving.wait(5)
        return request(method, params)

    def observe_logout(cid, user):
        if store.device._leaving[user]:
            leaving.set()
        return guard(cid, user)

    monkeypatch.setattr(rpc, 'request', wait_for_logout)
    monkeypatch.setattr(store.device, 'guard', observe_logout)
    with ThreadPoolExecutor(max_workers=1) as pool:
        sending = pool.submit(owner.post, path+'/device')
        assert entered.wait(5)
        store.device.cancel_owner(world[2][1])
        result = sending.result(timeout=5)
    assert leaving.is_set()
    assert result.status_code == 503 and not timers and not store.device._pending
    assert all(value not in result.text for value in PRIVATE)
    if delayed == 'account/read':
        assert rpc.calls == [('account/read', {'refreshToken': False})]
    else:
        assert rpc.calls[-1] == ('account/login/cancel', {'loginId': LOGIN})
