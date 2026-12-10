"""Fresh threads have no rollout until the first turn; resume only persisted work."""
import queue
import time
import json

from test_backend import world, task, task_row


class FreshRPC:
    def __init__(self, home, cwd):
        self.closed = False
        self.stream = queue.Queue()
        self.methods = []
        self.turns = 0

    def request(self, method, params):
        self.methods.append(method)
        if method == 'account/read':
            return {'account': {'type': 'chatgpt', 'email': 'fixture@example.test'}}
        if method == 'thread/start':
            return {'thread': {'id': 'fresh-thread'}}
        if method in ('thread/read', 'thread/resume'):
            assert self.turns > 0, 'A fresh thread has no persisted rollout'
            return {'thread': {'id': 'fresh-thread', 'status': {'type': 'idle'}}}
        if method == 'turn/start':
            self.turns += 1
            turn = f'turn-{self.turns}'
            self.stream.put({'method': 'item/completed', 'params': {'turnId': turn,
                'item': {'type': 'agentMessage', 'id': turn, 'text': 'Verified fixture response'}}})
            self.stream.put({'method': 'turn/completed', 'params': {'turn': {'id': turn, 'status': 'completed'}}})
            return {'turn': {'id': turn}}
        raise AssertionError(method)

    def subscribe(self, thread): return self.stream
    def unsubscribe(self, thread): pass
    def close(self): self.closed = True


def test_new_thread_first_turn_then_persisted_resume(world, tmp_path):
    app, clients, _, aid, _, _, _ = world
    store = app.state.store
    store.connections.factory = FreshRPC
    owner = clients[1]
    connection = owner.post('/api/connections', json={'name': 'Fixture', 'mode': 'isolated', 'cwd': str(tmp_path)}).json()['id']
    target = owner.post(f'/api/connections/{connection}/targets').json()['id']
    bound = owner.put(f'/api/agents/{aid}/binding', json={
        'provider': 'codex', 'connection_id': connection, 'target_id': target, 'revision': 1})
    assert bound.status_code == 200, bound.text
    rpc = store.connections.runtimes[connection]
    for n in range(2):
        response = task(world, client=1, key=f'fresh-test-{n}', text='Only reply with the fixture text')
        assert response.status_code == 200, response.text
        tid = response.json()['id']
        store.tick()
        for _ in range(200):
            row = task_row(world, tid)
            if row['state'] not in ('queued', 'running'): break
            time.sleep(.01)
        assert row['state'] == 'completed', row
        # Terminal state commits before the collector unsubscribes. Dispatch
        # remains fenced until that cleanup finishes.
        for thread in list(store.orca_jobs.values()):
            thread.join(5)
            assert not thread.is_alive()
        assert row['result']['text'] == 'Verified fixture response'
        if n == 0:
            assert 'thread/read' not in rpc.methods and 'thread/resume' not in rpc.methods
        else:
            assert rpc.methods.count('thread/resume') == 1
    assert rpc.methods.count('turn/start') == 2


def test_approval_requires_current_owner_live_task_and_only_answers_once(world):
    store=world[0].state.store
    owner,other=world[1][1:3]
    tid=task(world,client=1,key='approval-domain-task').json()['id']
    approval='aabbccddeeff00112233445566778899'
    class Sink:
        sent=[]
        def send(self,packet): self.sent.append(packet)
    sink=Sink()
    with store.db(True) as c:
        c.execute("UPDATE tasks SET state='running' WHERE id=?",(tid,))
        c.execute('INSERT INTO provider_approvals VALUES(?,?,?,?,?,?,?)',
            (approval,tid,world[2][1],'item/commandExecution/requestApproval',json.dumps({'command':['echo','fixture']}),'pending',time.time()+100))
    store.connections.approvals[approval]=(sink,42)
    path=f'/api/approvals/{approval}'
    assert other.post(path,json={'decision':'approve'}).status_code==409
    assert not sink.sent
    with store.db(True) as c: c.execute("UPDATE tasks SET state='completed' WHERE id=?",(tid,))
    assert owner.post(path,json={'decision':'approve'}).status_code==409
    assert not sink.sent
    with store.db(True) as c: c.execute("UPDATE tasks SET state='running' WHERE id=?",(tid,))
    assert owner.post(path,json={'decision':'deny'}).status_code==200
    assert sink.sent==[{'id':42,'result':{'decision':'decline'}}]
    assert owner.post(path,json={'decision':'approve'}).status_code==409
    assert len(sink.sent)==1
