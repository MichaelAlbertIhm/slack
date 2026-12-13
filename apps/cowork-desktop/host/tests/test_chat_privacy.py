"""Private execution receipts are never a room membership privilege."""
import json
from test_backend import world
from test_codex_recovery import prepared


def test_codex_private_events_and_errors_stay_with_connection_owner(world, tmp_path):
    store, tid, _ = prepared(world, tmp_path)
    _, clients, _, _, rid, _, _ = world
    with store.db(True) as c:
        raw = json.loads(c.execute('SELECT result FROM tasks WHERE id=?', (tid,)).fetchone()[0])
        raw.update(reason='diagnostic-private-sentinel', execution_checks=[
            {'id':'command-private-sentinel', 'exitCode':0, 'status':'completed'}])
        c.execute("UPDATE tasks SET result=? WHERE id=?", (json.dumps(raw), tid))
    private = clients[1].get(f'/api/tasks/{tid}').json()['result']
    assert private['thread_id'] == 'fresh-thread' and private['turn_id'] == 'turn-1'
    assert private['reason'] == 'diagnostic-private-sentinel'
    assert clients[1].get(f'/api/tasks/{tid}/events').status_code == 200
    for peer in (clients[0], clients[2]):
        assert peer.get(f'/api/tasks/{tid}/events').status_code == 403
        for path in (f'/api/tasks/{tid}', f'/api/rooms/{rid}', f'/api/rooms/{rid}/tasks'):
            res = peer.get(path)
            assert res.status_code == 200, res.text
            assert 'Verified fixture response' in res.text and 'exitCode' in res.text
            for key in ['private-sentinel','fresh-thread','turn-1','thread_id','turn_id']:
                assert key not in res.text
