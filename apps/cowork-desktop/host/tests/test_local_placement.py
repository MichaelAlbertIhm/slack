from test_backend import world
from test_local_api import create, endpoint


def test_creation_is_replayable_without_storing_key_and_checks_fence_revisions(world, endpoint):
    app, clients, *_ = world
    owner = clients[1]
    cid, body = create(world, endpoint, client_id='api-create-00001')
    assert owner.post('/api/local-api', json=body).json()['id'] == cid
    assert owner.post('/api/local-api', json={**body, 'api_key':'different'}).status_code == 409
    assert owner.post('/api/local-api', json={**body, 'name':'different'}).status_code == 409
    assert len(owner.get('/api/local-api').json()['connections']) == 1
    with app.state.store.db() as c:
        receipt = dict(c.execute("SELECT * FROM connection_operations WHERE operation='local_create'").fetchone())
        assert 'test-secret' not in str(receipt) and endpoint[0] not in str(receipt)
    for operation in ('models', 'test'):
        assert owner.post(f'/api/local-api/{cid}/{operation}',json={'model':'local-small','revision':2}).status_code == 409
    assert not endpoint[1]


def test_owner_places_one_long_model_and_rejects_invalid_rebinding(world, endpoint):
    app, clients, ids, *_ = world
    owner = clients[1]
    model = 'org/' + 'x'*196
    cid, body = create(world, endpoint, models=[model])
    rid = owner.post('/api/rooms',json={'name':'API'}).json()['id']
    url = f'/api/rooms/{rid}/placements'
    local = {'connection_id':cid, 'model':model, 'revision':1}
    req = {'profile':{'name':'테스트 작업자','role':'요약'}, 'local_model':local, 'client_id':'place-00001'}
    for patch, code in [({'model':'not registered'},422),({'revision':2},409),({'model':model+'x'},422)]:
        assert owner.post(url,json={**req,'local_model':{**local,**patch}}).status_code==code
    assert not any(a['name']=='테스트 작업자' for a in owner.get('/api/state').json()['agents'])
    other = clients[0].post('/api/rooms',json={'name':'Other'}).json()['id']
    assert clients[0].post(f'/api/rooms/{other}/placements',json=req).status_code==403
    response = owner.post(url,json=req)
    assert response.status_code==200,response.text
    assert owner.post(url,json=req).json()==response.json()
    aid = response.json()['id']
    room = owner.get(f'/api/rooms/{rid}').json()
    members = [m for m in room['members'] if m['kind']=='agent']
    assert len(members)==1 and not room['tasks']
    profile = members[0]['profile']
    assert profile['id']==aid and profile['capability_status']=='local_api'
    assert profile['binding']['model']==model and 'test-secret' not in str(room)
    assert owner.put(f'/api/local-api/{cid}',json={**body,'revision':1,'models':[]}).status_code==409
    row=app.state.store.local_api.get(cid,ids[1])
    assert row['revision']==1
    assert owner.put(f'/api/agents/{aid}/binding',json={**local,'provider':'local_api','revision':profile['revision']}).status_code==200
    assert not endpoint[1]
