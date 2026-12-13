import json
import pytest
from test_backend import world, task, task_row
from test_connections import FreshRPC


class ReadRPC(FreshRPC):
    read_status = 'completed'
    read_id = 'turn-1'
    thread_id = 'fresh-thread'
    def request(self, method, params):
        if method == 'thread/read' and params.get('includeTurns'):
            self.methods.append(method)
            assert params['threadId'] == 'fresh-thread'
            return {'thread': {'id': self.thread_id, 'turns': [{'id': self.read_id,
                'status': self.read_status, 'items': [
                    {'type': 'reasoning', 'text': 'PRIVATE_REASONING_SENTINEL'},
                    {'type': 'agentMessage', 'text': 'saved public answer'},
                    {'type': 'commandExecution', 'id': 'check', 'status': 'completed',
                     'exitCode': 0, 'durationMs': 12, 'aggregatedOutput': 'hidden tool output'}]}]}}
        return super().request(method, params)


def prepared(world, tmp_path):
    app, clients, _, aid, _, _, _ = world
    store = app.state.store
    store.connections.factory = ReadRPC
    cid = clients[1].post('/api/connections', json={'name': 'Recovery', 'mode': 'isolated', 'cwd': str(tmp_path)}).json()['id']
    target = clients[1].post(f'/api/connections/{cid}/targets').json()['id']
    assert clients[1].put(f'/api/agents/{aid}/binding', json={
        'provider': 'codex', 'connection_id': cid, 'target_id': target, 'revision': 1}).status_code == 200
    tid = task(world, client=1).json()['id']
    step(store)
    assert task_row(world, tid)['state'] == 'completed'
    with store.db(True) as c:
        row = c.execute('SELECT result FROM tasks WHERE id=?', (tid,)).fetchone()
        result = json.loads(row['result'])
        result['phase'] = 'running'
        c.execute("UPDATE tasks SET state='interrupted',result=? WHERE id=?", (json.dumps(result), tid))
    return store, tid, store.connections.runtimes[cid]


def step(store):
    store.tick()
    for thread in list(store.orca_jobs.values()):
        thread.join(5)
        assert not thread.is_alive()


def test_recovers_only_exact_public_turn_without_start_or_resume(world, tmp_path):
    store, tid, rpc = prepared(world, tmp_path)
    before = list(rpc.methods)
    path = f'/api/tasks/{tid}/recover'
    assert world[1][0].post(path).status_code == 403
    assert world[1][1].post(path).status_code == 200
    assert world[1][1].post(path).status_code == 200
    step(store)
    row = task_row(world, tid)
    assert row['state'] == 'completed'
    assert row['result']['text'] == 'saved public answer'
    assert 'PRIVATE_REASONING' not in json.dumps(row)
    assert 'hidden tool output' not in json.dumps(row)
    assert row['result']['execution_checks'][0]['exitCode'] == 0
    assert rpc.methods[len(before):] == ['account/read', 'thread/read']
    assert world[1][1].post(path).json()['resent'] is False


@pytest.mark.parametrize('status,expected', [('failed', 'failed'), ('interrupted', 'stopped'), ('unknown', 'failed')])
def test_recovery_does_not_convert_failed_or_unknown_to_success(world, tmp_path, status, expected):
    store, tid, rpc = prepared(world, tmp_path)
    rpc.read_status = status
    world[1][1].post(f'/api/tasks/{tid}/recover')
    step(store)
    assert task_row(world, tid)['state'] == expected
    assert rpc.methods.count('turn/start') == 1


def test_running_turn_is_polled_and_other_turn_is_not_adopted(world, tmp_path):
    store, tid, rpc = prepared(world, tmp_path)
    rpc.read_status = 'inProgress'
    world[1][1].post(f'/api/tasks/{tid}/recover')
    step(store)
    assert task_row(world, tid)['state'] == 'running'
    rpc.read_status, rpc.read_id = 'completed', 'someone-elses-turn'
    step(store)
    assert task_row(world, tid)['state'] == 'failed'
    assert task_row(world, tid)['result']['text'] != 'saved public answer'
    assert rpc.methods.count('turn/start') == 1


def test_account_target_mismatch_rejected_before_rpc(world, tmp_path):
    store, tid, rpc = prepared(world, tmp_path)
    with store.db(True) as c:
        c.execute("UPDATE external_targets SET external_id='different-thread'")
    before = list(rpc.methods)
    assert world[1][1].post(f'/api/tasks/{tid}/recover').status_code == 409
    assert rpc.methods == before


def test_recovery_ignores_matching_turn_in_different_conversation(world, tmp_path):
    store, tid, rpc = prepared(world, tmp_path)
    rpc.thread_id = 'private-wrong-thread'
    before = list(rpc.methods)
    assert world[1][1].post(f'/api/tasks/{tid}/recover').status_code == 200
    step(store)
    row = task_row(world, tid)
    assert row['state'] == 'failed'
    assert 'saved public answer' not in json.dumps(row) and 'private-wrong-thread' not in json.dumps(row)
    assert rpc.methods[len(before):] == ['account/read', 'thread/read']
