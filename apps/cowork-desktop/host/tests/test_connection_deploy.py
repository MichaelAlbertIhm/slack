import json
import time
from test_backend import world
from test_connections import FreshRPC


def setup(world,tmp_path):
    app,clients,people,aid,_,_,_=world
    app.state.store.connections.factory=FreshRPC
    owner=clients[1]
    rid=owner.post('/api/rooms',json={'name':'Deploy room'}).json()['id']
    body={'name':'Test Codex','mode':'isolated','cwd':str(tmp_path),'client_id':'create-test-0001'}
    cid=owner.post('/api/connections',json=body).json()['id']
    target=owner.post(f'/api/connections/{cid}/targets').json()['id']
    return app,owner,rid,cid,target,body


def test_creation_and_deployment_retry_returns_one_profile_and_receipt(world,tmp_path):
    app,owner,rid,cid,target,body=setup(world,tmp_path)
    assert owner.post('/api/connections',json=body).json()['id']==cid
    assert owner.post('/api/connections',json=body|{'name':'changed'}).status_code==409
    path=f'/api/rooms/{rid}/connections/{cid}/deploy'
    payload={'target_id':target,'name':'Connected worker','role':'Implementer','client_id':'deploy-test-0001'}
    first=owner.post(path,json=payload)
    assert first.status_code==200,first.text
    assert owner.post(path,json=payload).json()==first.json()
    assert owner.post(path,json=payload|{'role':'Different'}).status_code==409
    room=owner.get(f'/api/rooms/{rid}').json()
    workers=[m for m in room['members'] if m['kind']=='agent']
    assert len(workers)==1
    agent=workers[0]['profile']
    assert agent['binding']['target_id']==target
    assert agent['capability_status']=='codex'
    # First task uses the real dispatcher against a deterministic provider double.
    response=owner.post(f'/api/rooms/{rid}/collaborations',json={'text':'Reply to this test','agent_id':agent['id'],'client_id':'first-task-0001'})
    assert response.status_code==200,response.text
    app.state.store.tick()
    for _ in range(200):
        task=owner.get(f'/api/rooms/{rid}').json()['tasks'][0]
        if task['state'] not in ('queued','running'):break
        time.sleep(.01)
    assert task['state']=='completed'
    assert task['result']['text']=='Verified fixture response'


def test_deployment_ownership_revision_and_target_conflict_leave_no_extra_profiles(world,tmp_path):
    app,owner,rid,cid,target,_=setup(world,tmp_path)
    aid=world[3]
    path=f'/api/rooms/{rid}/connections/{cid}/deploy'
    body={'target_id':target,'agent_id':aid,'revision':999,'client_id':'deploy-revision-0001'}
    assert owner.post(path,json=body).status_code==409
    assert world[1][0].post(path,json=body).status_code in (403,404)
    body['revision']=1
    assert owner.post(path,json=body).status_code==200
    before=len(owner.get('/api/state').json()['agents'])
    assert owner.post(path,json={'target_id':target,'client_id':'deploy-conflict-0001'}).status_code==409
    assert len(owner.get('/api/state').json()['agents'])==before
    agent=next(a for a in owner.get('/api/state').json()['agents'] if a['id']==aid)
    assert agent['spec']['persona']=='Careful reviewer'
    assert agent['character_id']=='sora'
    # Joining an additional room with the same binding is not a profile edit.
    second=owner.post('/api/rooms',json={'name':'Second room'}).json()['id']
    response=owner.post(f'/api/rooms/{second}/connections/{cid}/deploy',
                        json={**body,'revision':agent['revision'],'client_id':'deploy-second-room'})
    assert response.status_code==200
    room=owner.get(f'/api/rooms/{second}').json()
    joined=next(m['profile'] for m in room['members'] if m['participant_id']==aid)
    assert joined['revision']==agent['revision'] and joined['binding']==agent['binding']


def test_deployment_does_not_rebind_active_worker_or_cross_connection(world,tmp_path):
    app,owner,rid,cid,target,_=setup(world,tmp_path)
    aid=world[3]
    path=f'/api/rooms/{rid}/connections/{cid}/deploy'
    body={'target_id':target,'agent_id':aid,'revision':1,'client_id':'deploy-active-0001'}
    assert owner.post(path,json=body).status_code==200
    assert owner.post(f'/api/rooms/{rid}/collaborations',json={'text':'pending','agent_id':aid,'client_id':'pending-task-0001'}).status_code==200
    assert owner.post(path,json=body|{'revision':2,'client_id':'deploy-active-0002'}).status_code==409
    other=owner.post('/api/connections',json={'name':'Other','mode':'isolated','cwd':str(tmp_path)}).json()['id']
    assert owner.post(f'/api/rooms/{rid}/connections/{other}/deploy',json={'target_id':target,'client_id':'mismatch-target-0001'}).status_code==422
