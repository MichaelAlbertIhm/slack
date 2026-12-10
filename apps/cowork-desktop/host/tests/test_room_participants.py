"""Participant summaries follow actual membership, not the global agent catalog."""
from fastapi.testclient import TestClient
from test_desktop_host import VerifiedGoogle
from test_web_host import ORIGIN, HEADERS, login
from web_host import create_web_app


def test_chat_participants_are_scoped_and_leave_updates_summary(tmp_path):
    identities = iter(['alice', 'bob'])
    app = create_web_app(tmp_path, tmp_path, worker=False,
                         google_factory=lambda _: VerifiedGoogle(next(identities)))
    with TestClient(app, base_url=ORIGIN, headers=HEADERS) as alice:
        login(alice)
        rooms = [alice.post('/api/rooms', json={'name': name}).json()['id']
                 for name in ('Build', 'Review', 'Empty')]
        agents = [alice.post('/api/agents', json={'name': name, 'role': role,
                  'character_id': character}).json()['id']
                  for name, role, character in [('Ari', 'Builder', 'ari'), ('Noah', 'Reviewer', 'noah'), ('Unused', 'Unused', 'sora')]]
        for room, agent in zip(rooms, agents[:2]):
            assert alice.post(f'/api/rooms/{room}/members', json={
                'kind': 'agent', 'participant_id': agent}).status_code == 200
        summaries = {r['id']: r['participants'] for r in alice.get('/api/state').json()['rooms']}
        assert [a['id'] for a in summaries[rooms[0]]] == [agents[0]]
        assert summaries[rooms[1]] == [{'id': agents[1], 'name': 'Noah', 'role': 'Reviewer', 'character_id': 'noah'}]
        assert summaries[rooms[2]] == []
        # Removal must stop displaying the profile even though it is still owned.
        assert alice.delete(f'/api/rooms/{rooms[0]}/members/agent/{agents[0]}').status_code == 200
        summaries = {r['id']: r['participants'] for r in alice.get('/api/state').json()['rooms']}
        assert summaries[rooms[0]] == []
        bob = TestClient(app, base_url=ORIGIN, headers=HEADERS)
        try:
            login(bob)
            assert bob.get('/api/state').json()['rooms'] == []
            assert bob.get(f'/api/rooms/{rooms[1]}').status_code in (403, 404)
        finally:
            bob.close()
