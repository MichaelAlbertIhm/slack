"""Global chat admission, using synthetic users, SQLite and provider doubles."""
import json
from concurrent.futures import ThreadPoolExecutor

import pytest

from test_backend import task, task_row, world
from test_claude_accounts import claude, finish, place, submit
from test_connections import FreshRPC
from test_orca import bind
from chat_control import paused


@pytest.fixture(autouse=True)
def runtime_owner(monkeypatch):
    monkeypatch.setenv('COWORK_ORCA_OWNER', 'tester1')


def control(client, aid, revision, value):
    return client.post(f'/api/agents/{aid}/chat-control', json={'revision': revision, 'paused': value})


def agent(client, aid):
    return next(a for a in client.get('/api/state').json()['agents'] if a['id'] == aid)


def test_claude_all_rooms_new_work_only_and_same_session_on_resume(claude, world):
    store, cli, owner, _ = claude
    aid = place(claude)['id']
    other = owner.post('/api/rooms', json={'name': 'Second', 'agents': [aid]}).json()['id']
    second = f'/api/rooms/{other}/collaborations'
    body = {'client_id': 'request-other-room', 'agent_id': aid, 'text': 'second'}
    before = agent(owner, aid)
    assert before['chat_rooms'] == 2 and not before['chat_paused']
    first = submit(world, aid).json()['id']
    queued = submit(world, aid, 'already-queued').json()['id']
    cli.release.clear()
    store.tick()
    assert cli.entered.wait(3)
    try:
        assert control(owner, aid, 1, True).json() == {'revision': 2, 'paused': True}
        assert task_row(world, first)['state'] == 'running'
        assert task_row(world, queued)['state'] == 'queued'
        assert submit(world, aid).json()['id'] == first
        assert submit(world, aid, 'new-while-paused').status_code == 409
        assert owner.post(second, json=body).status_code == 409
        assert agent(owner, aid)['chat_paused'] is True
        assert len(cli.turns) == 1
    finally:
        cli.release.set()
    finish(store, first)
    store.tick()
    finish(store, queued)
    assert all(task_row(world, tid)['state'] == 'completed' for tid in (first, queued))
    assert owner.post(second, json=body).status_code == 409
    assert control(owner, aid, 2, False).json() == {'revision': 3, 'paused': False}
    assert agent(owner, aid) == dict(before, revision=3)
    result = owner.post(second, json=body)
    assert result.status_code == 200, result.text
    store.tick()
    finish(store, result.json()['task_id'])
    assert len({entry[2] for entry in cli.turns}) == 1
    assert [entry[3] for entry in cli.turns] == [True, False, False]


def test_codex_concurrent_replay_stale_fence_audit_and_no_provider_calls(world, tmp_path):
    app, clients, users, aid, *_ = world
    store = app.state.store
    store.connections.factory = FreshRPC
    owner, admin = clients[1], clients[0]
    cid = owner.post('/api/connections', json={'name': 'Fixture', 'mode': 'isolated', 'cwd': str(tmp_path)}).json()['id']
    target = owner.post(f'/api/connections/{cid}/targets').json()['id']
    original = {'provider': 'codex', 'target_id': target, 'connection_id': cid, 'revision': 1}
    path = f'/api/agents/{aid}/binding'
    assert owner.put(path, json=original).status_code == 200
    rpc = store.connections.runtimes[cid]
    prior = rpc.methods.copy()
    assert control(admin, aid, 2, True).status_code == 403
    assert control(owner, aid, 2, False).json() == {'revision': 2, 'paused': False}
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _: control(owner, aid, 2, True), range(2)))
    assert all(r.json() == {'revision': 3, 'paused': True} for r in replies)
    assert control(owner, aid, 2, False).status_code == 409
    assert control(owner, aid, 4, True).status_code == 409
    assert owner.put(path, json={'revision': 3, 'provider': ''}).status_code == 409
    assert task(world, client=1, key='blocked-codex').status_code == 409
    shared = agent(admin, aid)
    assert shared['chat_paused'] and 'chat_rooms' not in shared
    assert shared['binding'] == {'connected': False} and 'thread_title' not in shared
    with store.db() as c:
        assert paused(c, aid)
    for _ in range(2):
        assert control(owner, aid, 3, False).json() == {'revision': 4, 'paused': False}
    assert control(owner, aid, 2, True).status_code == 409
    assert rpc.methods == prior
    with store.db() as c:
        assert not paused(c, aid)
        rows = c.execute("""SELECT room_id,actor_id,action,target_id FROM audit
                            WHERE action LIKE 'agent.chat.%' ORDER BY id""").fetchall()
        assert [tuple(row) for row in rows] == [(None, users[1], 'agent.chat.'+action, aid)
                                               for action in ('paused', 'resumed')]
    assert task(world, client=1, key='resumed-codex').status_code == 200


def test_orca_owner_pause_is_independent_of_room_draining(world):
    app, clients, _, aid, rid, *_ = world
    fake = bind(world)
    owner = clients[1]
    assert control(owner, aid, 2, True).json() == {'revision': 3, 'paused': True}
    # Existing shared Orca workers can be contacted by other users.
    assert task(world, client=2, key='paused-orca').status_code == 409
    assert clients[0].post(f'/api/rooms/{rid}/agents/{aid}/drain').status_code == 200
    assert control(owner, aid, 3, False).json() == {'revision': 4, 'paused': False}
    assert task(world, client=2, key='draining-orca').status_code == 409
    assert clients[0].post(f'/api/rooms/{rid}/agents/{aid}/ready').status_code == 200
    assert task(world, client=2, key='ready-orca').status_code == 200
    assert not fake.sent


def test_control_rejects_foreign_pc_unbound_local_and_malformed_requests(world):
    app, clients, _, aid, _, _, profile = world
    store = app.state.store
    owner = clients[1]
    path = f'/api/agents/{aid}/chat-control'
    for bad in ({'revision': 1}, {'revision': 1, 'paused': 'false'}, {'revision': True, 'paused': False},
                {'revision': 0, 'paused': True}, {'revision': 1, 'paused': True, 'owner': 'fake'}):
        assert owner.post(path, json=bad).status_code == 422
    assert control(owner, aid, 1, True).status_code == 409
    foreign = clients[0].post('/api/agents', json=profile).json()['id']
    # Simulate a historic Orca binding whose PC authorization has since changed.
    with store.db(True) as c:
        c.execute('UPDATE agents SET binding=? WHERE id=?',
                  (json.dumps({'provider': 'orca', 'orca_session_id': 'private-fixture'}), foreign))
        c.execute('UPDATE agents SET binding=? WHERE id=?',
                  (json.dumps({'provider': 'local_api', 'connection_id': 'test'}), aid))
    assert control(owner, aid, 1, True).status_code == 409
    assert control(clients[0], foreign, 1, True).status_code == 403
    assert control(owner, foreign, 1, True).status_code == 403
    with store.db() as c:
        assert not paused(c, foreign) and not paused(c, aid)


def test_paused_orca_cannot_be_reassigned_by_placement(world, tmp_path, monkeypatch):
    app, clients, _, aid, *_ = world
    store = app.state.store
    bind(world)
    owner = clients[1]
    rid = owner.post('/api/rooms', json={'name': 'Second'}).json()['id']
    assert control(owner, aid, 2, True).status_code == 200
    before = agent(owner, aid)
    store.connections.factory = FreshRPC
    cid = owner.post('/api/connections', json={'name': 'Fixture', 'mode': 'isolated', 'cwd': str(tmp_path)}).json()['id']
    target = owner.post(f'/api/connections/{cid}/targets').json()['id']
    deployment = {'client_id': 'codex-switch', 'agent_id': aid, 'revision': 3, 'target_id': target}
    switched = owner.post(f'/api/rooms/{rid}/connections/{cid}/deploy', json=deployment)
    assert switched.status_code == 409 and '중지' in switched.text
    monkeypatch.setattr(store.local_api, 'row', lambda *args: {'revision': 1, 'api_kind': 'openai_compatible'})
    monkeypatch.setattr(store.local_api, 'model', lambda *args: None)
    local = {'connection_id': 'a'*32, 'model': 'test-only', 'revision': 1}
    request = {'client_id': 'local-switch', 'agent_id': aid, 'revision': 3, 'local_model': local}
    switched = owner.post(f'/api/rooms/{rid}/placements', json=request)
    assert switched.status_code == 409 and '중지' in switched.text
    assert agent(owner, aid) == before
