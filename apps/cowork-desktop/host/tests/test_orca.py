"""Transport fixtures exercise admission, result attribution and stop races."""
import json
import subprocess
import threading
import time
from types import SimpleNamespace

import pytest
from test_backend import world, task, task_row
from orca_bridge import OrcaBridge, OrcaError


class FakeOrca:
    def __init__(self):
        self.sent = []
        self.receipt = {'status': 'done', 'outcome': 'success', 'turn': 'own'}
        self.error = None
        self.entered = threading.Event()
        self.release = None

    def sessions(self):
        return [{'orcaSessionId': 'test-session', 'title': 'Fixture', 'agent': 'fixture', 'state': 'done'}]

    def send(self, session, prompt):
        self.sent.append((session, prompt))
        self.entered.set()
        if self.release:
            assert self.release.wait(5)
        if self.error:
            raise self.error
        return 'request-fixture'

    def wait(self, request):
        assert request == 'request-fixture'
        return self.receipt

    def reply(self, session, prompt):
        assert (session, prompt) in self.sent
        return 'Orca fixture answer <script>not HTML</script>'


def bind(world):
    app, clients, _, aid, _, _, _ = world
    fake = FakeOrca()
    app.state.store.orca = fake
    # Runtime owner is captured by create_app; construct fixtures with this env.
    response = clients[1].put(f'/api/agents/{aid}/binding', json={
        'provider': 'orca', 'orca_session_id': 'test-session', 'revision': 1})
    assert response.status_code == 200, response.text
    return fake


@pytest.fixture(autouse=True)
def runtime_owner(monkeypatch):
    monkeypatch.setenv('COWORK_ORCA_OWNER', 'tester1')


def step(world):
    store = world[0].state.store
    store.tick()
    for thread in list(store.orca_jobs.values()):
        thread.join(5)
        assert not thread.is_alive()


def test_orca_task_roundtrip_snapshot_and_idempotence(world):
    fake = bind(world)
    tid = task(world).json()['id']
    assert task(world).json()['id'] == tid
    step(world)
    assert task_row(world, tid)['state'] == 'running'
    assert 'request_id' not in task_row(world, tid)['result']
    assert world[1][1].get(f'/api/tasks/{tid}').json()['result']['request_id'] == 'request-fixture'
    step(world)
    row = task_row(world, tid)
    assert row['state'] == 'completed' and row['processed'] == 1
    assert 'fixture answer' in row['result']['text']
    assert len(fake.sent) == 1
    assert 'Careful reviewer' in fake.sent[0][1] and 'Keep decisions' in fake.sent[0][1]
    assert 'vault/example' not in fake.sent[0][1]


@pytest.mark.parametrize('receipt', [
    {'status': 'done', 'outcome': 'failure'},
    {'status': 'done', 'outcome': 'success', 'turn': 'shared'},
    {'status': 'done', 'outcome': 'success'},
    {'status': 'done', 'outcome': 'success', 'turn': 'unknown'},
    {'status': 'fenced'}, {'status': 'unproven'}, {'status': 'refused'}])
def test_no_false_success(world, receipt):
    fake = bind(world)
    fake.receipt = receipt
    tid = task(world).json()['id']
    step(world)
    step(world)
    row = task_row(world, tid)
    assert row['state'] == 'failed' and 'text' not in row['result']
    assert len(fake.sent) == 1


def test_timeout_is_observation_and_ambiguous_send_not_retried(world):
    fake = bind(world)
    fake.receipt = {'status': 'timed_out', 'stage': 'queued'}
    tid = task(world).json()['id']
    for _ in range(3):
        step(world)
    assert len(fake.sent) == 1 and task_row(world, tid)['state'] == 'running'
    world[1][2].post(f'/api/tasks/{tid}/stop')
    step(world)
    fake.error = OrcaError('Uncertain transport')
    tid2 = task(world, key='uncertain-send').json()['id']
    step(world)
    step(world)
    assert task_row(world, tid2)['state'] == 'failed'
    assert len(fake.sent) == 2


def test_stop_during_send_preserves_receipt_without_publishing_answer(world):
    fake = bind(world)
    fake.release = threading.Event()
    tid = task(world).json()['id']
    world[0].state.store.tick()
    assert fake.entered.wait(3)
    try:
        world[1][2].post(f'/api/tasks/{tid}/stop')
        world[0].state.store.tick()
        assert task_row(world, tid)['state'] == 'detached'
    finally:
        fake.release.set()
        for thread in list(world[0].state.store.orca_jobs.values()):
            thread.join(5)
    row = task_row(world, tid)
    assert 'request_id' not in row['result']
    assert world[1][1].get(f'/api/tasks/{tid}').json()['result']['request_id'] == 'request-fixture'
    assert 'text' not in row['result']


def test_owner_discovery_binding_access_and_size_limit(world):
    bind(world)
    _, clients, _, aid, _, _, _ = world
    assert clients[1].get('/api/orca/sessions').status_code == 200
    assert clients[0].get('/api/orca/sessions').status_code == 403
    assert clients[0].put(f'/api/agents/{aid}/binding', json={
        'provider': 'orca', 'orca_session_id': 'test-session', 'revision': 2}).status_code == 403
    assert task(world, text='x' * 25000).status_code == 422
    assert 'orca_session_id' not in clients[2].get('/api/state').json()['agents'][0]['binding']


def test_restart_never_resends(world):
    fake = bind(world)
    tid = task(world).json()['id']
    step(world)
    world[0].state.store.recover()
    step(world)
    assert len(fake.sent) == 1 and task_row(world, tid)['state'] == 'interrupted'


def test_cli_uses_observed_nested_receipt_and_literal_arguments(monkeypatch):
    calls = []
    def run(args, **kwargs):
        calls.append((args, kwargs))
        return SimpleNamespace(stdout=json.dumps({'ok': True, 'result': {
            'status': 'accepted', 'receipt': {'requestId': 'r1'}}}), returncode=0)
    monkeypatch.setattr(subprocess, 'run', run)
    bridge = OrcaBridge('fixture.exe')
    assert bridge.send('session', '`echo secret` $() 한글\nnext') == 'r1'
    assert calls[0][0][5] == '`echo secret` $() 한글\nnext'
    assert calls[0][1]['shell'] is False


def test_reply_is_attributed_to_exact_prompt(monkeypatch):
    bridge = OrcaBridge('fixture.exe')
    entries = [{'kind': 'message', 'role': r, 'text': t} for r, t in [
        ('assistant', 'old secret'), ('user', 'exact task'), ('assistant', 'answer'),
        ('user', 'unrelated'), ('assistant', 'another secret')]]
    monkeypatch.setattr(bridge, 'call', lambda *a: {'entries': entries})
    assert bridge.reply('s', 'exact task') == 'answer'
    with pytest.raises(OrcaError):
        bridge.reply('s', 'absent')
