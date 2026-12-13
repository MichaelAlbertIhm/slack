"""Appearance updates must not invalidate saved work or active execution snapshots."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from test_backend import task, world
from test_drafts import payload
from desktop_host import ROUTES


CHANGE = {'character_id': 'noah', 'expected_character_id': 'sora', 'revision': 1}


def test_character_change_preserves_running_work_and_saved_draft(world):
    app, clients, owners, aid, rid, _, _ = world
    path = f'/api/agents/{aid}/character'
    assert ROUTES.fullmatch(path) and not ROUTES.fullmatch(path + '/extra')
    assert task(world).status_code == 200
    draft = f'/api/rooms/{rid}/draft'
    body = payload(owners[1])
    body['content']['recipient'] = aid
    assert clients[1].put(draft, json=body).status_code == 200
    saved = clients[1].get(draft).json()
    with app.state.store.db(True) as c:
        c.execute("UPDATE tasks SET state='running' WHERE agent_id=?", (aid,))
        c.execute('UPDATE agents SET binding=? WHERE id=?', ('{"provider":"test","private":"unchanged"}', aid))
        agent = dict(c.execute('SELECT * FROM agents WHERE id=?', (aid,)).fetchone())
        job = dict(c.execute('SELECT * FROM tasks WHERE agent_id=?', (aid,)).fetchone())
    for _ in range(2):
        assert clients[1].post(path, json=CHANGE).json() == {'character_id': 'noah', 'revision': 1}
    with app.state.store.db() as c:
        assert dict(c.execute('SELECT * FROM agents WHERE id=?', (aid,)).fetchone()) == agent | {'character_id': 'noah'}
        assert dict(c.execute('SELECT * FROM tasks WHERE agent_id=?', (aid,)).fetchone()) == job
    assert clients[1].get(draft).json() == saved
    room = clients[0].get(f'/api/rooms/{rid}').json()
    visible = next(m['profile'] for m in room['members'] if m['participant_id'] == aid)
    assert visible['character_id'] == 'noah' and 'private' not in visible['binding']


def test_character_change_checks_ownership_revision_and_exact_fields(world):
    _, clients, _, aid, _, _, profile = world
    path = f'/api/agents/{aid}/character'
    for client in (clients[0], clients[2], clients[3]):
        assert client.post(path, json=CHANGE).status_code == 403
    owner = clients[1]
    for invalid in (dict(character_id='../other'), dict(expected_character_id='unknown'),
                    dict(revision=True), dict(revision='1'), dict(binding={}), dict(shared=False)):
        assert owner.post(path, json=CHANGE | invalid).status_code == 422
    for field in CHANGE:
        assert owner.post(path, json={k: v for k, v in CHANGE.items() if k != field}).status_code == 422
    assert owner.post(path, json=CHANGE | {'expected_character_id': 'ari'}).status_code == 409
    assert owner.put(f'/api/agents/{aid}', json=profile | {'revision': 1}).status_code == 200
    assert owner.post(path, json=CHANGE).status_code == 409
    assert owner.post(path, json=CHANGE | {'revision': 2, 'character_id': 'orbit'}).status_code == 200


def test_simultaneous_character_changes_have_one_winner(world):
    _, clients, _, aid, _, _, _ = world
    gate = Barrier(2)

    def change(face):
        gate.wait(timeout=5)
        return clients[1].post(f'/api/agents/{aid}/character', json=CHANGE | {'character_id': face})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(change, ['ari', 'rin']))
    assert sorted(r.status_code for r in results) == [200, 409]
