"""Profile and membership creation are one room-owner operation."""
from concurrent.futures import ThreadPoolExecutor

from test_backend import world, backend


def placement(key='add-000001'):
    return {'client_id': key, 'profile': {'name': '다온', 'role': '품질 검토', 'character_id': 'pip',
            'spec': {'persona': '검토 역할', 'skills': ['근거 확인', '재현 순서'], 'context': '간결하게'}}}


def test_concurrent_delivery_one_creation_and_no_retargeting(world):
    _, clients, users, _, rid, *_ = world
    owner = clients[0]
    url = f'/api/rooms/{rid}/placements'
    with ThreadPoolExecutor(2) as pool:
        receipts = list(pool.map(lambda _: owner.post(url, json=placement()), range(2)))
    assert [r.status_code for r in receipts] == [200, 200]
    assert receipts[0].json() == receipts[1].json()
    aid = receipts[0].json()['id']
    assert receipts[0].json()['room_id'] == rid
    agents = [a for a in owner.get('/api/state').json()['agents'] if a['name'] == '다온']
    assert len(agents) == 1 and agents[0]['id'] == aid
    profile = agents[0]
    assert profile['character_id'] == 'pip' and profile['owner_id'] == users[0]
    assert not profile['shared'] and profile['capability_status'] == 'configured_only'
    assert profile['spec']['skills'] == ['근거 확인', '재현 순서']
    room = owner.get(f'/api/rooms/{rid}').json()
    assert sum(m['participant_id'] == aid for m in room['members']) == 1
    assert room['tasks'] == []
    another = owner.post('/api/rooms', json={'name': 'Other'}).json()['id']
    assert owner.post(f'/api/rooms/{another}/placements', json=placement()).status_code == 409
    changed = placement()
    changed['profile']['name'] = '수정'
    assert owner.post(url, json=changed).status_code == 409
    existing = {'client_id': 'add-000002', 'agent_id': aid, 'revision': profile['revision']}
    assert owner.post(f'/api/rooms/{another}/placements', json=existing).json()['id'] == aid


def test_placement_authorization_and_validation_precede_creation(world):
    _, clients, _, aid, rid, *_ = world
    url = f'/api/rooms/{rid}/placements'
    assert clients[1].post(url, json=placement()).status_code == 403
    assert clients[3].post(url, json=placement()).status_code == 404
    assert not any(a['name']=='다온' for a in clients[1].get('/api/state').json()['agents'])
    for invalid in [{'character_id':'unknown'}, {'name':' '}, {'shared':True}, {'role':'x'*81},
                    {'name':'x'*41}, {'spec':{'skills':['x'*501]}}, {'spec':{'persona':'x'*6001}}]:
        request = placement()
        request['profile'].update(invalid)
        assert clients[0].post(url, json=request).status_code == 422
    assert clients[0].post(url, json={**placement(), 'agent_id':aid}).status_code == 422
    assert clients[0].post(url, json={'client_id':'add-000003', 'agent_id':aid, 'revision':999}).status_code == 409
    private = clients[1].post('/api/agents', json=placement()['profile']).json()
    assert clients[0].post(url, json={'client_id':'add-000004', 'agent_id':private['id'], 'revision':0}).status_code == 403
    assert not any(a['name']=='다온' for a in clients[0].get('/api/state').json()['agents'])


def test_placement_rolls_back_if_membership_fails(world, monkeypatch):
    _, clients, _, _, rid, *_ = world
    def reject(*args):
        raise backend.HTTPException(409, '배치 실패')
    with monkeypatch.context() as patch:
        patch.setattr(backend.Store, 'add_agent', reject)
        assert clients[0].post(f'/api/rooms/{rid}/placements', json=placement()).status_code == 409
    assert not any(a['name']=='다온' for a in clients[0].get('/api/state').json()['agents'])
    assert clients[0].post(f'/api/rooms/{rid}/placements', json=placement()).status_code == 200
