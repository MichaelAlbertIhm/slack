"""Durable receipt recovery, shared session scheduling and bounded history."""
import json
import threading
import time

import pytest

from test_backend import world, task, task_row
from test_orca import bind, step, runtime_owner


def test_stale_queue_cancel_cannot_stop_a_running_task(world):
    tid = task(world).json()['id']
    client = world[1][2]
    path = f'/api/tasks/{tid}/stop?expected_state='
    assert client.post(path+'running').status_code == 409
    assert task_row(world,tid)['state'] == 'queued'
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE tasks SET state='running' WHERE id=?", (tid,))
    assert client.post(path+'queued').status_code == 409
    assert task_row(world,tid)['state'] == 'running'
    assert client.post(path+'running').status_code == 200
    assert task_row(world,tid)['state'] == 'stop_requested'


def test_receipt_recovery_after_restart_does_not_resend(world):
    fake = bind(world)
    tid = task(world).json()['id']
    step(world)
    store = world[0].state.store
    store.recover()
    with store.db(True) as c:
        c.execute('UPDATE tasks SET started=? WHERE id=?', (time.time() - 3600, tid))
    assert task_row(world, tid)['can_recover']
    path = f'/api/tasks/{tid}/recover'
    assert world[1][3].post(path).status_code == 404
    response = world[1][2].post(path)
    assert response.status_code == 200 and response.json()['resent'] is False
    assert world[1][2].post(path).status_code == 200
    step(world)
    row = task_row(world, tid)
    assert row['state'] == 'completed' and row['result']['recovery_count'] == 1
    assert len(fake.sent) == 1
    assert not row['can_recover']
    assert world[1][2].post(path).json() == {'id': tid, 'state': 'completed', 'resent': False}


def test_receipt_recovery_requires_controller_even_for_room_member(world):
    bind(world)
    tid = task(world).json()['id']
    step(world)
    world[0].state.store.recover()
    assert world[1][0].post(f'/api/rooms/{world[4]}/members', json={
        'kind': 'human', 'participant_id': world[2][3]}).status_code == 200
    assert not next(t for t in world[1][3].get(f'/api/rooms/{world[4]}/tasks').json()['tasks'] if t['id'] == tid)['can_recover']
    assert world[1][3].post(f'/api/tasks/{tid}/recover').status_code == 403


def test_live_detached_collector_blocks_recovery_and_next_dispatch(world):
    fake = bind(world)
    first = task(world).json()['id']
    second = task(world, key='queued-next').json()['id']
    step(world)
    entered, release = threading.Event(), threading.Event()
    def wait(request):
        entered.set()
        assert release.wait(5)
        return {'status': 'timed_out'}
    fake.wait = wait
    store = world[0].state.store
    store.tick()
    assert entered.wait(3)
    try:
        world[1][2].post(f'/api/tasks/{first}/stop')
        store.tick()
        assert task_row(world, first)['state'] == 'detached'
        assert task_row(world, second)['state'] == 'queued'
        assert world[1][2].post(f'/api/tasks/{first}/recover').status_code == 409
    finally:
        release.set()
        for thread in list(store.orca_jobs.values()):
            thread.join(5)
    step(world)
    assert task_row(world, second)['state'] == 'running'
    assert len(fake.sent) == 2


def test_uncertain_send_and_local_interruption_cannot_recover(world):
    tid = task(world).json()['id']
    world[0].state.store.recover()
    assert not task_row(world, tid)['can_recover']
    assert world[1][2].post(f'/api/tasks/{tid}/recover').status_code == 409
    fake = bind(world)
    from orca_bridge import OrcaError
    fake.error = OrcaError('ambiguous')
    tid = task(world, key='ambiguous').json()['id']
    step(world)
    assert not task_row(world, tid)['can_recover']
    assert world[1][2].post(f'/api/tasks/{tid}/recover').status_code == 409
    step(world)
    assert len(fake.sent) == 1


def test_late_send_must_finish_before_recovery(world):
    fake = bind(world)
    fake.release = threading.Event()
    store = world[0].state.store
    tid = task(world).json()['id']
    store.tick()
    assert fake.entered.wait(3)
    try:
        world[1][2].post(f'/api/tasks/{tid}/stop')
        store.tick()
        assert world[1][2].post(f'/api/tasks/{tid}/recover').status_code == 409
    finally:
        fake.release.set()
        for thread in list(store.orca_jobs.values()):
            thread.join(5)
    assert task_row(world, tid)['can_recover']
    assert world[1][2].post(f'/api/tasks/{tid}/recover').status_code == 200
    step(world)
    assert task_row(world, tid)['state'] == 'completed'
    assert len(fake.sent) == 1


def alias_task(world, key='alias-task'):
    app, clients, _, _, rid, oid, profile = world
    aid = clients[1].post('/api/agents', json=profile | {'name': 'Same session'}).json()['id']
    # The public binding route already rejects duplicate live bindings. Exercise
    # historical snapshots/legacy data independently of that admission guard.
    with app.state.store.db(True) as c:
        c.execute('UPDATE agents SET binding=? WHERE id=?', (json.dumps({
            'provider': 'orca', 'orca_session_id': 'test-session', 'connected': True}), aid))
    assert clients[0].post(f'/api/rooms/{rid}/members', json={
        'kind': 'agent', 'participant_id': aid}).status_code == 200
    return clients[2].post(f'/api/rooms/{rid}/tasks', json={
        'agent_id': aid, 'object_id': oid, 'title': 'Alias', 'text': 'next', 'client_id': key}).json()['id']


def test_profiles_sharing_session_are_serialized_and_recovery_respects_lane(world):
    fake = bind(world)
    first = task(world).json()['id']
    second = alias_task(world)
    assert task_row(world, second)['queue_position'] == 2
    fake.receipt = {'status': 'timed_out'}
    step(world)
    step(world)
    assert task_row(world, first)['state'] == 'running'
    assert task_row(world, second)['state'] == 'queued'
    assert len(fake.sent) == 1
    world[1][2].post(f'/api/tasks/{first}/stop')
    step(world)
    assert task_row(world, second)['state'] == 'running'
    assert world[1][2].post(f'/api/tasks/{first}/recover').status_code == 409
    fake.receipt = {'status': 'done', 'outcome': 'success', 'turn': 'own'}
    step(world)
    assert task_row(world, second)['state'] == 'completed'
    assert len(fake.sent) == 2


def test_history_keyset_search_and_membership(world):
    tid = task(world).json()['id']
    store, client, rid = world[0].state.store, world[1][0], world[4]
    with store.db(True) as c:
        original = dict(c.execute('SELECT * FROM tasks WHERE id=?', (tid,)).fetchone())
        for i in range(125):
            row = original | {'id': f'{i:032x}', 'client_id': f'history-{i}', 'state': 'completed',
                              'title': f'기록 {i}', 'created': 1000.0, 'body':'hidden-instructions',
                              'result':json.dumps({'text':'🚀희귀표현 100%_needle' if i==0 else 'common',
                                                  'private_marker':'metadata-only'})}
            c.execute('INSERT INTO tasks(' + ','.join(row) + ') VALUES(' + ','.join('?' for _ in row) + ')', list(row.values()))
    endpoint = f'/api/rooms/{rid}/tasks'
    assert world[1][3].get(endpoint).status_code == 404
    ids, before = [], ''
    for _ in range(8):
        response = client.get(endpoint, params={'before': before, 'limit': 21, 'state': 'completed'})
        assert response.status_code == 200
        page = response.json()
        ids.extend(row['id'] for row in page['tasks'])
        assert all('snapshot' not in row and 'body' not in row for row in page['tasks'])
        if not page['has_more']:
            break
        before = page['next_cursor']
    assert len(ids) == len(set(ids)) == 125
    assert ids == sorted(ids, reverse=True)
    rows = client.get(endpoint, params={'q': '100%_needle'}).json()['tasks']
    assert len(rows) == 1 and rows[0]['title'] == '기록 0'
    assert rows[0]['search_hit']['source']=='result'
    assert rows[0]['search_hit']['offset']==7
    from desktop_host import ROUTES
    from task_control import PUBLIC_REQUEST_JOIN
    assert ROUTES.fullmatch(endpoint+'/search')
    with store.db() as c:
        sql='EXPLAIN QUERY PLAN SELECT t.id,original.body FROM tasks t '+PUBLIC_REQUEST_JOIN+' WHERE t.room_id=?'
        plan=' '.join(r['detail'] for r in c.execute(sql,(rid,)))
        assert 'flow_worker_lookup' in plan and 'flow_review_lookup' in plan
    for term in ['hidden-instructions','metadata-only','private_marker','100aaaneedle']:
        hidden=client.get(endpoint,params={'q':term,'limit':1}).json()
        assert not hidden['tasks'] and not hidden['has_more'] and not hidden['next_cursor']
    for before in ('',ids[15]):
        params={'q':'Common','limit':9,'state':'completed','before':before}
        public=client.get(endpoint,params=params).json()
        posted=client.post(endpoint+'/search',json=params).json()
        assert [t['id'] for t in public['tasks']]==[t['id'] for t in posted['tasks']]
        assert len(posted['tasks'])==9 and posted['has_more'] and posted['next_cursor']==public['next_cursor']
        assert all(t['search_hit']['match']=='common' for t in posted['tasks'])
    assert world[1][3].post(endpoint+'/search',json={'q':'common'}).status_code==404
    assert client.get(endpoint, params={'q': 'no match'}).json()['tasks'] == []
    assert client.get(endpoint, params={'before': 'missing'}).status_code == 409
    assert client.get(endpoint, params={'state': 'imaginary'}).status_code == 422
    assert client.get(endpoint, params={'limit': 101}).status_code == 422


def test_codex_lane_uses_snapshot_target_not_profile():
    from task_control import execution_key
    def row(agent, target):
        return {'agent_id': agent, 'snapshot': json.dumps({'binding': json.dumps({
            'provider': 'codex', 'target_id': target})})}
    assert execution_key(row('a', 'thread1')) == execution_key(row('b', 'thread1'))
    assert execution_key(row('a', 'thread1')) != execution_key(row('b', 'thread2'))


def test_desktop_allowlist_exposes_history_and_recovery():
    from desktop_host import ROUTES
    assert ROUTES.fullmatch('/api/rooms/' + 'a' * 32 + '/tasks')
    assert ROUTES.fullmatch('/api/tasks/' + 'b' * 32 + '/recover')
