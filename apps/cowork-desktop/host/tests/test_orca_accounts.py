"""Isolated SQLite and a local Orca double. No real sessions or credentials."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi import HTTPException
import pytest

from test_backend import world
from test_orca import FakeOrca, step
from orca_accounts import check_session
from orca_bridge import OrcaError


SESSION = {'orcaSessionId': 'chat-1', 'agent': 'fixture', 'state': 'done',
           'title': 'Private conversation title', 'workspace': 'private-workspace'}
BODY = {'client_id': 'place-orca-0001', 'orca_session_id': 'chat-1', 'name': '모바일 담당'}


class Bridge(FakeOrca):
    def __init__(self):
        super().__init__()
        self.rows = [SESSION.copy()]
        self.lookups = 0

    def sessions(self):
        self.lookups += 1
        if self.rows is None:
            raise OrcaError('private upstream detail')
        return self.rows


@pytest.fixture(autouse=True)
def pc_owner(monkeypatch):
    monkeypatch.setenv('COWORK_ORCA_OWNER', 'tester1')


@pytest.fixture
def setup(world):
    store = world[0].state.store
    store.orca = Bridge()
    owner = world[1][1]
    rid = owner.post('/api/rooms', json={'name': 'Orca fixture'}).json()['id']
    return store, owner, rid, f'/api/rooms/{rid}/orca/deploy'


@pytest.mark.parametrize('rows', [
    [], [SESSION, SESSION], [dict(SESSION, orcaSessionId='chat-2')],
    [dict(SESSION, agent='other')], [dict(SESSION, agent=None)],
    [dict(SESSION, state=None)], [dict(SESSION, state='working')],
    [dict(SESSION, state='RUNNING')], [dict(SESSION, state='in_progress')],
    [dict(SESSION, state='busy')], [dict(SESSION, state='error')],
    [dict(SESSION, state='failed')], [None], None,
])
def test_check_rejects_missing_ambiguous_busy_or_changed_chat(rows):
    bridge = Bridge()
    bridge.rows = rows
    with pytest.raises(OrcaError):
        check_session(bridge, 'chat-1', 'fixture')
    assert not bridge.sent


def test_only_pc_owner_and_room_admin_can_list_for_placement(world, setup):
    store, owner, _, path = setup
    other = world[1][0]
    assert other.post(path, json=BODY).status_code == 403
    assert owner.post(f'/api/rooms/{world[4]}/orca/deploy', json=BODY).status_code == 403
    assert owner.post(path, json=dict(BODY, name='   ')).status_code == 422
    assert store.orca.lookups == 0
    store.orca.rows = None
    failure = owner.post(path, json=BODY)
    assert failure.status_code == 503 and 'private upstream detail' not in failure.text
    store.orca.rows = [dict(SESSION, state='working')]
    assert owner.post(path, json=BODY).status_code == 409
    assert len(owner.get('/api/state').json()['agents']) == 1


def test_agent_changed_since_picker_rejects_new_placement_and_preserves_saved_binding(setup):
    store, owner, rid, path = setup
    selected = owner.get('/api/orca/sessions').json()['sessions'][0]
    request = dict(BODY, expected_agent=selected['agent'])
    store.orca.rows = [dict(SESSION, agent='different')]
    assert owner.post(path, json=request).status_code == 409
    assert len(owner.get('/api/state').json()['agents']) == 1
    assert not any(m['kind'] == 'agent' for m in owner.get(f'/api/rooms/{rid}').json()['members'])
    store.orca.rows = [SESSION]
    placed = owner.post(path, json=request)
    assert placed.status_code == 200, placed.text
    changed = dict(request, expected_agent='different')
    assert owner.post(path, json=changed).status_code == 409
    # A new picker hint cannot override the worker's stored agent identity.
    store.orca.rows = [dict(SESSION, agent='different')]
    another = dict(changed, client_id='verify-another-room', agent_id=placed.json()['id'], revision=1)
    assert owner.post(path, json=another).status_code == 409
    assert owner.post(path, json=request).json() == placed.json()


def test_private_placement_replays_without_live_lookup_and_checks_dispatch(world, setup):
    store, owner, rid, path = setup
    first = owner.post(path, json=BODY)
    assert first.status_code == 200, first.text
    aid = first.json()['id']
    assert first.json() == {'room_id': rid, 'id': aid}
    store.orca.rows = None
    assert owner.post(path, json=BODY).json() == first.json()
    assert owner.post(path, json=dict(BODY, name='different')).status_code == 409
    assert store.orca.lookups == 1
    agent = next(a for a in owner.get('/api/state').json()['agents'] if a['id'] == aid)
    assert not agent['shared'] and agent['name'] == BODY['name']
    assert agent['binding'] == {'provider': 'orca', 'orca_session_id': 'chat-1',
                                'connected': True, 'owner_only': True,
                                'chat_title': SESSION['title'], 'chat_agent': 'fixture'}
    root = f'/api/rooms/{rid}'
    member = world[1][2]
    assert owner.post(root+'/members', json={'kind': 'human', 'participant_id': world[2][2]}).status_code == 200
    room = member.get(root)
    assert SESSION['title'] not in room.text and 'chat-1' not in room.text
    table = next(o for o in room.json()['objects'] if o['kind'] == 'table')
    payload = {'client_id': 'orca-task-1', 'title': 'test', 'text': 'test',
               'agent_id': aid, 'object_id': table['id']}
    assert member.post(root+'/tasks', json=payload).status_code == 403
    store.orca.rows = [dict(SESSION, agent='other')]
    assert owner.post(root+'/tasks', json=payload).status_code == 200
    step(world)
    assert not store.orca.sent
    assert owner.get(root).json()['tasks'][0]['state'] == 'failed'
    store.orca.rows = [dict(SESSION, state='idle')]
    response = owner.post(root+'/tasks', json=dict(payload, client_id='orca-task-2'))
    assert response.status_code == 200, response.text
    step(world)
    step(world)
    assert len(store.orca.sent) == 1 and store.orca.sent[0][0] == 'chat-1'
    task = next(t for t in owner.get(root).json()['tasks'] if t['id'] == response.json()['id'])
    assert task['state'] == 'completed'


def test_only_explicit_unchanged_worker_can_join_another_room(world, setup):
    store, owner, rid, path = setup
    aid = world[3]
    endpoint = f'/api/agents/{aid}/binding'
    assert owner.put(endpoint, json={'provider': 'orca', 'orca_session_id': 'chat-1',
                                     'revision': 1}).status_code == 200
    before = owner.get('/api/state').json()['agents'][0]
    assert before['id'] == aid and 'owner_only' not in before['binding']
    for changes in ({}, {'agent_id': aid}, {'agent_id': aid, 'revision': 1},
                    {'agent_id': 'other', 'revision': 2}):
        assert owner.post(path, json=BODY | changes).status_code == 409
    store.orca.rows.append(dict(SESSION, orcaSessionId='chat-2'))
    existing = dict(BODY, agent_id=aid, revision=2)
    assert owner.post(path, json=dict(existing, orca_session_id='chat-2')).status_code == 409
    assert owner.post(path, json=existing).json() == {'room_id': rid, 'id': aid}
    assert before['chat_rooms'] == 1
    assert owner.get('/api/state').json()['agents'] == [dict(before, chat_rooms=2)]
    assert [m['participant_id'] for m in owner.get(f'/api/rooms/{rid}').json()['members']
            if m['kind'] == 'agent'] == [aid]


def test_placement_rolls_back_membership_worker_and_receipt(setup, monkeypatch):
    store, owner, rid, path = setup
    record = store.connections.record_operation

    def fail(*args):
        record(*args)
        raise HTTPException(409, 'simulated failure after insert')

    with monkeypatch.context() as patch:
        patch.setattr(store.connections, 'record_operation', fail)
        assert owner.post(path, json=BODY).status_code == 409
    with store.db() as c:
        assert c.execute('SELECT count(*) FROM agents').fetchone()[0] == 1
        assert not c.execute("SELECT 1 FROM members WHERE room_id=? AND kind='agent'", (rid,)).fetchone()
        assert not c.execute('SELECT 1 FROM connection_operations WHERE client_id=?', (BODY['client_id'],)).fetchone()
    assert owner.post(path, json=BODY).status_code == 200


@pytest.mark.parametrize('same_request', [True, False])
def test_parallel_deployments_do_not_duplicate_or_overwrite(setup, same_request):
    store, owner, _, path = setup
    ready = Barrier(2)

    def sessions():
        ready.wait(timeout=5)
        return [SESSION]

    store.orca.sessions = sessions
    other = BODY if same_request else dict(BODY, client_id='place-orca-0002')
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda body: owner.post(path, json=body), [BODY, other]))
    assert sorted(r.status_code for r in replies) == ([200, 200] if same_request else [200, 409])
    if same_request:
        assert replies[0].json() == replies[1].json()
    assert len(owner.get('/api/state').json()['agents']) == 2
