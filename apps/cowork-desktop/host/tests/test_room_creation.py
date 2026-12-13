"""Room create replays must return one room, including after HTTP response loss."""
from concurrent.futures import ThreadPoolExecutor

from test_backend import world


def test_replay_and_isolation(world):
    _, clients, users, *_ = world
    request = {'client_id': 'room-00001', 'name': '새 작업실'}
    def send(client):
        response = client.post('/api/rooms', json=request)
        assert response.status_code == 200
        return response.json()['id']
    owner = clients[0]
    with ThreadPoolExecutor(2) as pool:
        first, second = pool.map(send, [owner, owner])
    assert first == second
    assert owner.post('/api/rooms', json={**request, 'name': '다른 방'}).status_code == 409
    assert send(clients[1]) != first
    matches = [r for r in owner.get('/api/state').json()['rooms'] if r['name'] == request['name']]
    assert [r['id'] for r in matches] == [first]
    room = owner.get('/api/rooms/' + first).json()
    assert room['room']['owner_id'] == users[0]
    assert len(room['members']) == 1 and len(room['objects']) == 4
    # Legacy native clients do not yet supply an operation id.
    legacy = [owner.post('/api/rooms', json={'name': '같은 이름'}).json()['id'] for _ in range(2)]
    assert legacy[0] != legacy[1]
