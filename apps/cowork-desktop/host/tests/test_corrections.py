from concurrent.futures import ThreadPoolExecutor

from test_backend import world
from test_collaboration import room, start, finish
from desktop_host import ROUTES


def example(world):
    original = start(world).json()
    finish(world,original['task_id'],'작업')
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE collaborations SET state='held',note='개입' WHERE id=?",(original['id'],))
        revision = c.execute("SELECT revision FROM agents WHERE id=?",(world[3],)).fetchone()[0]
    path = f'/api/rooms/{world[4]}/collaborations/{original["id"]}/correction'
    assert ROUTES.fullmatch(path)
    return original, path, {'text':'범위 수정','agent_id':world[3],'client_id':'fix-0000001','revisions':{world[3]:revision}}


def test_corrected_flow_and_idempotency_across_endpoints(world):
    original,path,body = example(world)
    actor = world[1][0]
    other = start(world,client_id='other-flow').json()
    assert actor.post(path,json=body|{'client_id':'flow-test-0001'}).status_code==409
    response = actor.post(path,json=body)
    assert response.status_code==200,response.text
    assert actor.post(path,json=body).json()==response.json()
    assert actor.post(path,json=body|{'text':'edited'}).status_code==409
    assert actor.post(path.replace(original['id'],other['id']),json=body).status_code==409
    assert start(world,text=body['text'],client_id=body['client_id']).status_code==409
    assert start(world).json()==original
    saved = actor.get('/api/collaborations/'+original['id']).json()
    assert saved['correction_task_id']==response.json()['task_id']
    assert saved['correction_client_id']==body['client_id']
    assert 'correction_client_id' not in world[1][2].get('/api/collaborations/'+original['id']).json()
    assert saved['state']=='stopped' and saved['note']=='개입'
    corrected=actor.get('/api/tasks/'+saved['correction_task_id']).json()
    assert corrected['corrects_flow_id']==original['id']
    request=actor.get('/api/tasks/'+original['task_id']).json()['original_request']
    assert corrected['original_request']['message_id']!=request['message_id']
    assert corrected['original_request']['text']==body['text']!=request['text']
    assert len(room(world)['tasks'])==3


def test_policy_and_unsettled_runs_block_before_enqueue(world):
    original,path,body = example(world)
    actor = world[1][0]
    assert world[1][2].post(path,json=body).status_code==403
    assert actor.post(path,json=body|{'revisions':{world[3]:-1}}).status_code==409
    assert actor.post(path,json=body|{'source_task_id':original['task_id']}).status_code==422
    for state in ['queued','running','stop_requested','detached','interrupted']:
        with world[0].state.store.db(True) as c:
            c.execute("UPDATE tasks SET state=? WHERE id=?",(state,original['task_id']))
        assert actor.get('/api/collaborations/'+original['id']).json()['settled'] is False
        assert actor.post(path,json=body).status_code==409
    assert len(room(world)['tasks'])==1


def test_competing_windows_cannot_create_orphaned_jobs(world):
    _,path,body = example(world)
    with ThreadPoolExecutor(2) as pool:
        replies = list(pool.map(lambda n:world[1][0].post(path,json=body|{'client_id':f'concurrent-{n}'}),[1,2]))
    assert sorted(r.status_code for r in replies)==[200,409]
    snapshot = room(world)
    assert len(snapshot['tasks'])==len(snapshot['messages'])==len(snapshot['collaborations'])==2


def test_link_failure_rolls_back_entire_operation(world):
    _,path,body = example(world)
    with world[0].state.store.db(True) as c:
        c.execute("""CREATE TRIGGER reject_link BEFORE INSERT ON collaboration_corrections
                   BEGIN SELECT RAISE(ABORT,'reject_link'); END""")
    from fastapi.testclient import TestClient
    actor = TestClient(world[0],cookies=world[1][0].cookies,headers={'x-cowork-request':'1'},raise_server_exceptions=False)
    assert actor.post(path,json=body).status_code==500
    snapshot=room(world)
    assert snapshot['collaborations'][0]['state']=='held'
    assert len(snapshot['tasks'])==len(snapshot['messages'])==len(snapshot['collaborations'])==1
    with world[0].state.store.db(True) as c:
        c.execute('DROP TRIGGER reject_link')
    assert actor.post(path,json=body).status_code==200
