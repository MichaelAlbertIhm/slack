"""API contracts and races; isolated SQLite databases, no server or model calls."""
import concurrent.futures
import importlib.util
from pathlib import Path
import sys
import threading
import time
import statistics

from fastapi.testclient import TestClient
import pytest

spec = importlib.util.spec_from_file_location('cowork_backend', Path(__file__).parents[1] / 'app.py')
backend = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = backend
spec.loader.exec_module(backend)


@pytest.fixture
def world(tmp_path):
    app = backend.create_app(tmp_path, invite='local-test-invite', worker=False)
    clients = [TestClient(app, headers={'x-cowork-request': '1'}) for _ in range(4)]
    with clients[0]:
        people = []
        for i, client in enumerate(clients):
            response = client.post('/api/register', json={
                'username': f'tester{i}', 'name': f'Person {i}',
                'password': 'test-only-password', 'invite': 'local-test-invite'})
            assert response.status_code == 200, response.text
            people.append(response.json()['id'])
        profile = {'name': 'Sora', 'role': 'Reviewer', 'shared': True, 'spec': {
            'persona': 'Careful reviewer', 'skills': ['document-review'], 'context': 'Keep decisions',
            'folders': [{'path': 'D:/example', 'mode': 'read'}],
            'mcp': [{'name': 'docs', 'connection_ref': 'connection/example'}],
            'env_refs': [{'name': 'EXAMPLE_TOKEN', 'secret_ref': 'vault/example'}]}}
        aid = clients[1].post('/api/agents', json=profile).json()['id']
        rid = clients[0].post('/api/rooms', json={'name': 'Bridge', 'agents': [aid]}).json()['id']
        for pid in people[1:3]:
            assert clients[0].post(f'/api/rooms/{rid}/members', json={'kind': 'human', 'participant_id': pid}).status_code == 200
        room = clients[0].get(f'/api/rooms/{rid}').json()
        obj = next(o['id'] for o in room['objects'] if o['kind'] == 'table')
        yield app, clients, people, aid, rid, obj, profile
    for client in clients[1:]:
        client.close()


def task(world, client=2, key='task-0001', text='review me ' * 300):
    _, clients, _, aid, rid, oid, _ = world
    return clients[client].post(f'/api/rooms/{rid}/tasks', json={
        'agent_id': aid, 'object_id': oid, 'title': 'Review', 'text': text, 'client_id': key})


def task_row(world, tid):
    return next(t for t in world[1][0].get(f'/api/rooms/{world[4]}').json()['tasks'] if t['id'] == tid)


def test_character_selection_is_owned_persistent_and_keeps_profile_and_binding(world):
    app, clients, _, aid, rid, _, profile = world
    endpoint = f'/api/agents/{aid}'
    with app.state.store.db(True) as c:
        c.execute('UPDATE agents SET binding=? WHERE id=?', ('{"provider":"test","credential_ref":"private-reference"}', aid))
    payload = profile | {'revision': 1, 'character_id': 'orbit'}
    assert clients[0].put(endpoint, json=payload).status_code == 403
    assert clients[1].put(endpoint, json=payload | {'character_id': '../outside'}).status_code == 422
    assert clients[1].put(endpoint, json=payload).status_code == 200
    assert clients[1].put(endpoint, json=payload | {'character_id': 'pip'}).status_code == 409
    # Older clients that do not send appearance must not reset it.
    assert clients[1].put(endpoint, json=profile | {'revision': 2}).status_code == 200
    saved = next(a for a in clients[1].get('/api/state').json()['agents'] if a['id'] == aid)
    assert saved['character_id'] == 'orbit'
    assert saved['spec'] == profile['spec']
    assert saved['binding'] == {'provider': 'test', 'credential_ref': 'private-reference'}
    visible = next(m['profile'] for m in clients[0].get(f'/api/rooms/{rid}').json()['members'] if m['participant_id'] == aid)
    assert visible['character_id'] == 'orbit'
    assert 'credential_ref' not in visible['binding']
    reopened = backend.Store(app.state.store.path)
    with reopened.db() as c:
        assert c.execute('SELECT character_id FROM agents WHERE id=?', (aid,)).fetchone()[0] == 'orbit'


def test_character_migration_preserves_legacy_profile(tmp_path):
    import sqlite3
    path = tmp_path / 'legacy.sqlite'
    with sqlite3.connect(path) as c:
        c.executescript('''CREATE TABLE agents(id TEXT PRIMARY KEY, owner_id TEXT, name TEXT,
            role TEXT, avatar TEXT, shared INTEGER, spec TEXT, binding TEXT, revision INTEGER DEFAULT 1);
            INSERT INTO agents VALUES('old','owner','Original','Reviewer','fox',0,'{}','{}',7);''')
    for _ in range(2):
        store = backend.Store(path)
        with store.db() as c:
            row = c.execute('SELECT * FROM agents').fetchone()
            assert (row['name'], row['revision'], row['character_id']) == ('Original', 7, 'sora')


def test_every_bundled_character_can_be_saved(world):
    import json
    _, clients, _, _, _, _, profile = world
    catalog = json.loads((Path(__file__).parents[2] / 'assets/characters.json').read_text(encoding='utf-8'))
    for character in catalog['characters']:
        result = clients[1].post('/api/agents', json=profile | {'name': character['name'], 'character_id': character['id']})
        assert result.status_code == 200, result.text
        saved = next(a for a in clients[1].get('/api/state').json()['agents'] if a['id'] == result.json()['id'])
        assert saved['character_id'] == character['id']


def test_message_retry_order_targets_and_reconnect(world):
    _, clients, people, aid, rid, _, _ = world
    endpoint = f'/api/rooms/{rid}/messages'
    payload = {'body': 'Please review', 'target_kind': 'agent', 'target_id': aid, 'client_id': 'message-0001'}
    first = clients[2].post(endpoint, json=payload)
    assert first.status_code == 200
    assert clients[2].post(endpoint, json=payload).json() == first.json()
    assert clients[2].post(endpoint, json=payload | {'body': 'changed'}).status_code == 409
    assert clients[2].post(endpoint, json=payload | {'client_id': 'message-0002', 'target_kind': 'all'}).status_code == 422
    assert clients[2].post(endpoint, json=payload | {'client_id': 'message-0003', 'target_id': 'absent'}).status_code == 422
    for i in range(2, 8):
        assert clients[0].post(endpoint, json={'body': str(i), 'client_id': f'message-{i:04}', 'target_kind': 'human', 'target_id': people[2]}).status_code == 200
    # Addressing is channel-visible. An unrelated outsider cannot read it.
    assert clients[3].get(endpoint).status_code == 404
    first_page = clients[1].get(endpoint, params={'after': 0, 'limit': 3}).json()
    assert [m['seq'] for m in first_page['messages']] == [1, 2, 3]
    assert first_page['messages'][0]['target_name'] == 'Sora'
    assert first_page['has_more'] is True
    reconnect = clients[1].get(endpoint, params={'after': first_page['next_seq']}).json()
    assert [m['seq'] for m in reconnect['messages']] == [4, 5, 6, 7]
    assert reconnect['has_more'] is False
    assert clients[1].get(endpoint, params={'after': 7}).json()['messages'] == []
    assert clients[1].get(endpoint, params={'after': 8}).status_code == 409
    assert clients[1].get(endpoint, params={'after': -1}).status_code == 422
    assert clients[1].get(endpoint, params={'limit': 201}).status_code == 422
    room = clients[0].get(f'/api/rooms/{rid}', params={'include_messages': 'false'}).json()
    assert room['messages'] == [] and room['latest_message_seq'] == 7 and room['message_cursor'] == 0


def test_parallel_messages_have_unique_order_and_retry_identity(world):
    _, clients, _, _, rid, _, _ = world
    endpoint = f'/api/rooms/{rid}/messages'
    def send(i):
        return clients[0].post(endpoint, json={'body': f'item {i}', 'client_id': f'parallel-{i:04}'}).json()
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        receipts = list(pool.map(send, list(range(24)) + list(range(8))))
    assert len({r['id'] for r in receipts}) == 24
    page = clients[0].get(endpoint).json()
    assert [m['seq'] for m in page['messages']] == list(range(1, 25))


def test_draining_blocks_new_work_until_stopped_then_removed(world):
    app, clients, _, aid, rid, _, _ = world
    tid = task(world).json()['id']
    app.state.store.tick()
    assert task_row(world, tid)['state'] == 'running'
    queued = task(world, key='task-0002').json()['id']
    endpoint = f'/api/rooms/{rid}/members/agent/{aid}'
    assert clients[0].delete(endpoint).status_code == 409
    assert clients[2].post(f'/api/rooms/{rid}/agents/{aid}/drain').status_code == 403
    assert clients[1].post(f'/api/rooms/{rid}/agents/{aid}/drain').status_code == 200
    assert task_row(world, tid)['state'] == 'stop_requested'
    assert task_row(world, queued)['state'] == 'stopped'
    assert task(world, key='task-0003').status_code == 409
    assert clients[0].delete(endpoint).status_code == 409
    assert clients[0].post(f'/api/rooms/{rid}/agents/{aid}/ready').status_code == 409
    app.state.store.tick()
    assert task_row(world, tid)['state'] == 'stopped'
    assert clients[0].delete(endpoint).status_code == 200
    assert clients[0].delete(endpoint).status_code == 200
    assert clients[0].post(f'/api/rooms/{rid}/agents/{aid}/ready').status_code == 404
    assert task(world, key='task-0004').status_code == 409


def test_stop_fences_inflight_computation(world, monkeypatch):
    app, clients, _, _, _, _, _ = world
    tid = task(world).json()['id']
    entered, release = threading.Event(), threading.Event()
    original = backend.re.findall
    def blocked(pattern, text, *args, **kwargs):
        if threading.current_thread().name == 'blocked-worker':
            entered.set()
            assert release.wait(5)
        return original(pattern, text, *args, **kwargs)
    monkeypatch.setattr(backend.re, 'findall', blocked)
    worker = threading.Thread(target=app.state.store.tick, name='blocked-worker')
    worker.start()
    try:
        assert entered.wait(5)
        assert clients[2].post(f'/api/tasks/{tid}/stop').status_code == 200
    finally:
        release.set()
        worker.join(5)
    result = task_row(world, tid)
    assert result['state'] == 'stopped'
    assert result['processed'] == 0 and result['result'] == {}
    assert clients[2].post(f'/api/tasks/{tid}/stop').status_code == 200
    assert task_row(world, tid)['state'] == 'stopped'


def test_cross_account_requests_permissions_and_idempotence(world):
    _, clients, _, aid, rid, _, _ = world
    tid = task(world, client=1).json()['id']
    assert task(world, client=1).json()['id'] == tid
    assert task(world, client=1, text='changed').status_code == 409
    assert clients[2].post(f'/api/tasks/{tid}/stop').status_code == 403
    assert clients[3].post(f'/api/tasks/{tid}/stop').status_code == 404
    assert clients[0].post(f'/api/tasks/{tid}/stop').status_code == 200
    # A participant can request another account's explicitly shared agent.
    own = task(world, client=2, key='task-cross').json()['id']
    row = task_row(world, own)
    assert row['requester_id'] == world[2][2] and row['owner_id'] == world[2][1]
    assert clients[2].post(f'/api/tasks/{own}/stop').status_code == 200
    agent = next(a for a in clients[1].get('/api/state').json()['agents'] if a['id'] == aid)
    assert clients[1].put(f'/api/agents/{aid}', json=world[6] | {'shared': False, 'revision': agent['revision']}).status_code == 200
    assert task(world, client=2, key='task-denied').status_code == 403
    assert clients[2].delete(f'/api/rooms/{rid}/members/agent/{aid}').status_code == 403


def test_model_swap_preserves_persona_skills_context_access(world):
    _, clients, _, aid, _, _, profile = world
    def read(client=1):
        return next(a for a in clients[client].get('/api/state').json()['agents'] if a['id'] == aid)
    before = read()
    binding = {'provider': 'example', 'model': 'first', 'credential_ref': 'vault/model', 'revision': before['revision']}
    assert clients[1].put(f'/api/agents/{aid}/binding', json=binding).status_code == 200
    after = read()
    assert after['spec'] == before['spec']
    assert after['name'] == before['name'] and after['avatar'] == before['avatar']
    assert after['binding']['connected'] is False
    assert clients[1].put(f'/api/agents/{aid}/binding', json=binding | {'model': 'stale'}).status_code == 409
    assert clients[1].put(f'/api/agents/{aid}/binding', json=binding | {'model': 'second', 'revision': after['revision']}).status_code == 200
    assert read()['spec'] == before['spec']
    assert clients[2].put(f'/api/agents/{aid}/binding', json=binding).status_code == 403
    shared = read(2)
    assert set(shared['spec']) == {'skills', 'persona'}
    assert shared['binding'] == {'connected': False}
    invalid = profile | {'spec': profile['spec'] | {'skills': ['x' * 501]}, 'revision': read()['revision']}
    assert clients[1].put(f'/api/agents/{aid}', json=invalid).status_code == 422


def test_finished_result_and_recovery_never_auto_reexecute(world):
    app, _, _, _, _, _, _ = world
    complete = task(world, text='TODO 확인 필요 test', key='task-done').json()['id']
    app.state.store.tick()
    row = task_row(world, complete)
    assert row['state'] == 'completed' and row['result']['findings'] == 2
    assert row['processed'] == row['total'] == 1
    assert row['elapsed_seconds'] >= 0 and row['active_seconds'] >= 0
    interrupted = task(world, key='task-restart').json()['id']
    app.state.store.tick()
    app.state.store.recover()
    app.state.store.tick()
    assert task_row(world, interrupted)['state'] == 'interrupted'
    assert task_row(world, complete)['state'] == 'completed'


def test_read_after_removal_rechecks_membership(world):
    _, clients, people, _, rid, _, _ = world
    assert clients[0].delete(f'/api/rooms/{rid}/members/human/{people[2]}').status_code == 200
    assert clients[2].get(f'/api/rooms/{rid}/messages').status_code == 404
    assert clients[2].post(f'/api/rooms/{rid}/messages', json={'body': 'no', 'client_id': 'removed-1'}).status_code == 404


def test_remove_and_new_task_are_serialized(world):
    app, clients, _, aid, rid, _, _ = world
    gate = threading.Barrier(2)
    def remove():
        gate.wait()
        return clients[0].delete(f'/api/rooms/{rid}/members/agent/{aid}')
    def request():
        gate.wait()
        return task(world, key='racing-task')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        removing, requesting = pool.submit(remove), pool.submit(request)
        removed, requested = removing.result(), requesting.result()
    assert (removed.status_code, requested.status_code) in ((200, 409), (409, 200))
    with app.state.store.db() as c:
        active = c.execute("SELECT active FROM members WHERE room_id=? AND participant_id=?", (rid, aid)).fetchone()[0]
        jobs = c.execute("SELECT count(*) FROM tasks WHERE room_id=? AND agent_id=? AND state IN ('queued','running','stop_requested')", (rid, aid)).fetchone()[0]
    assert active or jobs == 0


def test_drain_and_new_task_are_serialized(world):
    app, clients, _, aid, rid, _, _ = world
    gate = threading.Barrier(2)
    def drain():
        gate.wait()
        return clients[0].post(f'/api/rooms/{rid}/agents/{aid}/drain')
    def request():
        gate.wait()
        return task(world, key='racing-drain')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        draining, requesting = pool.submit(drain), pool.submit(request)
        drained, requested = draining.result(), requesting.result()
    assert drained.status_code == 200 and requested.status_code in (200, 409)
    app.state.store.tick()
    if requested.status_code == 200:
        assert task_row(world, requested.json()['id'])['state'] == 'stopped'
    assert task(world, key='after-drain').status_code == 409


def test_cursor_query_uses_index_and_measure_local_requests(world):
    app, clients, people, _, rid, _, _ = world
    with app.state.store.db(True) as c:
        c.executemany('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?)', [
            (f'bench-{i}', rid, i, people[0], 'x' * 1000, 'all', '', time.time(), f'bench-{i}')
            for i in range(1, 10001)])
        plan = ' '.join(str(tuple(r)) for r in c.execute(
            'EXPLAIN QUERY PLAN SELECT * FROM messages WHERE room_id=? AND seq>? ORDER BY seq LIMIT ?', (rid, 9999, 100)))
    assert 'INDEX' in plan and 'SCAN messages' not in plan
    timings = []
    for _ in range(30):
        start = time.perf_counter()
        response = clients[0].get(f'/api/rooms/{rid}/messages?after=9999')
        timings.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200 and len(response.json()['messages']) == 1
    print(f'\nLocal TestClient 10k-message cursor read, n=30: median={statistics.median(timings):.2f} ms, p95={sorted(timings)[28]:.2f} ms, bytes={len(response.content)}')

def test_message_search_scoped_literal_and_stable_on_append(world):
    app,clients,people,_,rid,_,_=world
    path=f'/api/rooms/{rid}/messages/search'
    from desktop_host import ROUTES
    assert ROUTES.fullmatch(path) and not ROUTES.fullmatch(path+'/extra')
    with app.state.store.db(True) as c:
        for seq in range(1,132):
            text='응답 '+str(seq) if seq>1 else '🎨'+'가'*500+' TOdo %_ 📎 준비'+'나'*500
            c.execute('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?)',
                (f'm{seq}',rid,seq,people[0],text,'all','',seq,f'client-{seq}'))
    def find(query,before=0):
        answer=clients[2].post(path,json={'query':query,'before':before})
        assert answer.status_code==200
        return answer.json()
    hit=find('todo %_ 📎')['results']
    assert len(hit)==1 and hit[0]['seq']==1 and hit[0]['match']=='TOdo %_ 📎'
    assert hit[0]['prefix'].startswith('…') and hit[0]['suffix'].endswith('…')
    assert 'body' not in hit[0] and 'client_id' not in hit[0]
    assert not find('_%')['results']
    page=find('응답')
    assert page['room_id']==rid and len(page['results'])==24
    assert clients[0].post(path[:-7],json={'body':'응답 추가','client_id':'new-entry'}).status_code==200
    seqs=[m['seq'] for m in page['results']]
    while page['next_before']:
        page=find('응답',page['next_before'])
        seqs.extend(m['seq'] for m in page['results'])
    assert seqs==list(range(131,1,-1))
    for bad in [{'query':' '},{'query':'a'*161},{'query':'x','before':-1},{'query':'x','before':2**64}]:
        assert clients[0].post(path,json=bad).status_code==422
    assert clients[3].post(path,json={'query':'응답'}).status_code==404
    clients[0].delete(f'/api/rooms/{rid}/members/human/{people[2]}')
    assert clients[2].post(path,json={'query':'응답'}).status_code==404


def test_search_does_not_read_other_rooms_private_drafts_or_task_context(world):
    app,clients,people,_,rid,_,_=world
    another=clients[0].post('/api/rooms',json={'name':'두번째 방'}).json()['id']
    needle='시험용-비공개'
    assert clients[0].post(f'/api/rooms/{another}/messages',json={'body':needle,'client_id':'private-1'}).status_code==200
    task(world,text=needle)
    with app.state.store.db(True) as c:
        c.execute('INSERT INTO private_drafts VALUES(?,?,?,?,?)',(people[0],rid,'{"text":"시험용-비공개"}',1,1))
    assert not clients[0].post(f'/api/rooms/{rid}/messages/search',json={'query':needle}).json()['results']

def test_read_receipt_scopes_sender_kind_room_and_excludes_derived_messages(world):
    app,(client,worker,other,outsider),people,aid,rid,*_=world
    path=f'/api/rooms/{rid}'
    key='client-origin-unique'
    query=path+'/receipts?client_id='+key+'&kind='
    msg={'client_id':key,'body':'공개 대화'}
    task={'client_id':key,'text':'공개 작업','agent_id':aid}
    assert client.get(query+'messages').json()['receipt'] is None
    sent=client.post(path+'/collaborations',json=task).json()
    assert client.get(query+'messages').json()['receipt'] is None
    assert client.get(path+'/receipts?kind=messages&client_id=collab-'+sent['id']).json()['receipt'] is None
    chat=client.post(path+'/messages',json=msg).json()
    for kind in ('messages','collaborations'):
        assert other.get(query+kind).json()['receipt'] is None
        assert worker.get(query+kind).json()['receipt'] is None
        assert outsider.get(query+kind).status_code in (403,404)
    another=client.post('/api/rooms',json={'name':'다른 방'}).json()['id']
    assert client.get(query.replace(rid,another)+'collaborations').json()['receipt'] is None
    assert client.get(query+'messages').json()['receipt']==chat
    receipt=client.get(query+'collaborations').json()
    assert receipt['owner_id']==people[0] and receipt['room_id']==rid and receipt['client_id']==key
    assert receipt['receipt']['id']==sent['id'] and receipt['receipt']['task_id']==sent['task_id']
    assert set(receipt['receipt'])=={'id','task_id','message_id'}
    assert client.get(query+'unrelated').status_code==422
