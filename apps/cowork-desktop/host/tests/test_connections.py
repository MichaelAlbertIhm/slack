"""Fresh threads have no rollout until the first turn; resume only persisted work."""
import queue
import time
import json

import pytest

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
            assert params['threadId'] == 'fresh-thread'
            return {'thread': {'id': params['threadId'], 'status': {'type': 'idle'}}}
        if method == 'turn/start':
            self.last_start=params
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
        assert not {'model','effort'}.intersection(rpc.last_start)
        if n == 0:
            assert 'thread/read' not in rpc.methods and 'thread/resume' not in rpc.methods
        else:
            assert rpc.methods.count('thread/resume') == 1
    assert rpc.methods.count('turn/start') == 2


@pytest.mark.parametrize('failure', ['none', 'target', 'read', 'resume', 'missing-id', 'missing-thread'])
def test_existing_chat_verifies_both_replies_before_first_turn(world, tmp_path, failure):
    class ExistingRPC(FreshRPC):
        def request(self, method, params):
            if method == 'thread/list':
                assert params['currentAccountOnly']
                return {'data': [{'id': 'selected-thread', 'name': 'Previous', 'cwd': str(tmp_path)}]}
            if method in ('thread/read', 'thread/resume'):
                self.methods.append(method)
                assert params['threadId'] == 'selected-thread'
                if failure == 'missing-thread' and method == 'thread/resume':
                    return {}
                if failure == 'missing-id' and method == 'thread/read':
                    return {'thread': {}}
                mismatch = method == 'thread/'+failure
                return {'thread': {'id': 'private-unrelated-thread' if mismatch else params['threadId'],
                                   'status': {'type': 'idle'}}}
            return super().request(method, params)

    app, clients, _, aid, *_ = world
    store = app.state.store
    store.connections.factory = ExistingRPC
    owner = clients[1]
    cid = owner.post('/api/connections', json={'name': 'Fixture', 'mode': 'isolated', 'cwd': str(tmp_path)}).json()['id']
    target = owner.get(f'/api/connections/{cid}/targets').json()['targets'][0]['id']
    assert owner.put(f'/api/agents/{aid}/binding', json={
        'provider': 'codex', 'connection_id': cid, 'target_id': target, 'revision': 1}).status_code == 200
    rpc = store.connections.runtimes[cid]
    tid = task(world, client=1, key='existing-001').json()['id']
    if failure == 'target':
        with store.db(True) as c:
            c.execute("UPDATE external_targets SET external_id='changed' WHERE id=?", (target,))
    store.tick()
    store.orca_jobs[tid].join(5)
    assert not store.orca_jobs[tid].is_alive()
    row = task_row(world, tid)
    assert rpc.methods.count('thread/read') == int(failure != 'target')
    assert rpc.methods.count('thread/resume') == int(failure not in ('target', 'read', 'missing-id'))
    assert rpc.methods.count('turn/start') == int(failure == 'none')
    if failure == 'none':
        assert row['state'] == 'completed' and rpc.last_start['threadId'] == 'selected-thread'
    else:
        assert row['state'] == 'failed' and not row['result'].get('text')
        assert 'private-unrelated-thread' not in json.dumps(row)
        assert task(world, client=1, key='existing-001').json()['id'] == tid
        store.tick()
        assert 'turn/start' not in rpc.methods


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

def test_owned_codex_catalog_and_explicit_thread_change(world,tmp_path):
    class Catalog(FreshRPC):
        available=True
        def request(self,method,params):
            if method=='model/list':
                if not self.available: raise AssertionError('Do not query again on replay')
                assert params['includeHidden'] is False
                if 'cursor' not in params:
                    return {'data':[{'model':'hidden','hidden':True}],'nextCursor':'last'}
                return {'data':[{'model':'codex-case','inputModalities':['text'],
                    'defaultReasoningEffort':'medium',
                    'supportedReasoningEfforts':[{'reasoningEffort':'medium'},{'reasoningEffort':'high'}]}]}
            if method=='turn/start': self.sent=params
            return super().request(method,params)
    app,clients,users,aid,rid,*_=world
    store=app.state.store
    store.connections.factory=Catalog
    owner=clients[1]
    cid=owner.post('/api/connections',json={'name':'Fixture','mode':'isolated','cwd':str(tmp_path)}).json()['id']
    base=f'/api/connections/{cid}'
    target=owner.post(base+'/targets').json()['id']
    binding=dict(provider='codex',connection_id=cid,target_id=target,revision=1)
    assert owner.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    assert clients[0].get(base+'/models').status_code==409
    assert owner.get(base+'/models').json()['models']==[{'model':'codex-case','images':False,
        'default_effort':'medium','efforts':['medium','high']}]
    room=f'/api/rooms/{rid}'
    option=dict(agent_id=aid,agent_revision=2,connection_id=cid,target_id=target,model='codex-case',effort='high')
    draft=dict(mode=True,text='plan',recipient=aid,run_model=option)
    assert owner.put(room+'/draft',json=dict(owner_id=users[1],revision=0,content=draft)).status_code==200
    job=dict(text='plan',agent_id=aid,client_id='explicit-change',draft_revision=1,run_model=option)
    assert owner.post(room+'/collaborations',json=job).status_code==422
    job['confirm_thread_change']=True
    for invalid in [{'model':'hidden'},{'effort':'xhigh'}]:
        res=owner.post(room+'/collaborations',json={**job,'run_model':{**option,**invalid}})
        assert res.status_code==409 and '추론' in res.json()['detail']
    saved=owner.get(room+'/draft').json()['content']
    assert all(saved[k]==v for k,v in draft.items())
    result=owner.post(room+'/collaborations',json=job)
    assert result.status_code==200,result.text
    tid=result.json()['task_id']
    store.tick()
    for _ in range(200):
        row=task_row(world,tid)
        if row['state']!='running': break
        time.sleep(.01)
    assert row['state']=='completed',row['result']
    rpc=store.connections.runtimes[cid]
    assert rpc.sent['model']=='codex-case' and rpc.sent['effort']=='high'
    assert owner.get('/api/tasks/'+tid).json()['requested_model']=='codex-case'
    assert not owner.get(room+'/draft').json()['content'].get('run_model')
    rpc.available=False
    assert owner.post(room+'/collaborations',json=job).json()==result.json()
    assert rpc.turns==1
