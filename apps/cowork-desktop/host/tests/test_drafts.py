"""Draft isolation, byte/whitespace preservation and stale-write protection."""
from fastapi.testclient import TestClient
from test_backend import world, backend


def payload(owner, text='  첫 줄\n\n한😀글\n마지막 줄  ', revision=0):
    return {'owner_id': owner, 'revision': revision, 'content': {
        'text': text, 'mode': True, 'recipient': 'worker',
        'selection_start': len('  첫 줄\n'.encode()),
        'selection_end': len('  첫 줄\n\n한😀글'.encode()), 'reversed': True, 'scroll': 42}}


def test_private_draft_roundtrip_restart_and_room_isolation(world, tmp_path):
    app, clients, users, _, rid, _, _ = world
    url = f'/api/rooms/{rid}/draft'
    data = payload(users[0])
    assert clients[0].put(url, json=data).status_code == 200
    saved = clients[0].get(url).json()
    assert saved['content']['text'] == data['content']['text']
    assert saved['content']['selection_start'] == data['content']['selection_start']
    assert saved['content']['reversed'] is True
    assert clients[1].get(url).json()['revision'] == 0
    assert clients[1].get(f'/api/rooms/{rid}').json()['draft']['revision'] == 0
    assert clients[3].get(url).status_code == 404
    other = clients[0].post('/api/rooms', json={'name': 'Other'}).json()['id']
    assert clients[0].get(f'/api/rooms/{other}/draft').json()['revision'] == 0
    reopened = backend.create_app(tmp_path, invite='local-test-invite', worker=False)
    client = TestClient(reopened, headers={'x-cowork-request': '1'}, cookies=clients[0].cookies)
    assert client.get(url).json() == saved
    client.close()
    # Saving private text must not create room chat messages or publish it through an audit row.
    room = clients[0].get(f'/api/rooms/{rid}').json()
    assert not any(data['content']['text'] in m['body'] for m in room['messages'])


def test_draft_conflict_idempotence_owner_and_membership(world):
    _, clients, users, _, rid, _, _ = world
    url = f'/api/rooms/{rid}/draft'
    data = payload(users[0])
    assert clients[0].put(url, json=data).json()['revision'] == 1
    assert clients[0].put(url, json=data).json()['revision'] == 1
    changed = payload(users[0]); changed['content']['text'] += ' 추가'
    assert clients[0].put(url, json=changed).status_code == 409
    changed['revision'] = 1
    assert clients[0].put(url, json=changed).json()['revision'] == 2
    assert clients[1].put(url, json=data).status_code == 403
    clients[0].delete(f'/api/rooms/{rid}/members/human/{users[1]}')
    assert clients[1].put(url, json=payload(users[1])).status_code == 404


def test_draft_invalid_selection_and_oversize_are_rejected_without_overwrite(world):
    _, clients, users, _, rid, _, _ = world
    url = f'/api/rooms/{rid}/draft'
    data = payload(users[0])
    clients[0].put(url, json=data)
    before = clients[0].get(url).json()
    data['content']['selection_start'] = 3  # inside the first Korean character
    assert clients[0].put(url, json=data).status_code == 422
    data['content']['selection_start'] = 0
    data['content']['text'] = 'x' * 32001
    assert clients[0].put(url, json=data).status_code == 422
    assert clients[0].get(url).json() == before
