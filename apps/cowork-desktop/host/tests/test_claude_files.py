"""Claude attachment boundaries. Synthetic accounts, CLI and files only."""
import hashlib
import json
from uuid import uuid4

from fastapi import HTTPException
import pytest

from test_backend import task_row, world
from test_claude_accounts import ACCOUNT, claude, finish, place, submit
from test_task_files import pdf, picture, send


def draft(world, aid, files=None, *, who=0, text='summary'):
    client = world[1][who]
    room = f'/api/rooms/{world[4]}'
    refs = []
    for name, data in files or [('private.md', b'private-input-421')]:
        response = send(client, room, name, data)
        assert response.status_code == 200, response.text
        refs.append(response.json())
    content = {'mode': True, 'recipient': aid, 'text': text, 'files': refs, 'files_for': aid}
    saved = client.put(room+'/draft', json={'owner_id': world[2][who], 'revision': 0, 'content': content})
    assert saved.status_code == 200, saved.text
    job = {'agent_id': aid, 'client_id': 'send-files', 'text': text, 'draft_revision': 1,
           'file_ids': [ref['id'] for ref in refs], 'file_agent_revision': 1}
    return room, job


def accept(client, room, job):
    result = client.post(room+'/collaborations', json=job)
    assert result.status_code == 200, result.text
    assert not client.get(room+'/draft').json()['content'].get('files')
    return result.json()['task_id']


def test_claude_file_delivery_once_and_no_public_context(claude, world):
    store, cli, client, _ = claude
    receipt = place(claude)
    files = [('sensitive.md', '비공개 첨부-421'.encode()), ('private.pdf', pdf())]
    room, job = draft(world, receipt['id'], files)
    tid = accept(client, room, job)
    assert client.post('/api/claude/refresh').json()['targets'][0]['room_id'] == world[4]
    assert client.get(room+'/files/'+job['file_ids'][0]).status_code == 404
    with store.db() as c:
        task = c.execute('SELECT body,snapshot FROM tasks WHERE id=?', (tid,)).fetchone()
        context = c.execute('SELECT context_text,payload FROM collaborations WHERE worker_task_id=?', (tid,)).fetchone()
    store.tick()
    finish(store, tid)
    assert task_row(world, tid)['state'] == 'completed'
    assert accept(client, room, job) == tid
    store.claude.run(tid)
    assert len(cli.turns) == 1
    _, _, session, fresh, prompt, _, model = cli.turns[0]
    assert fresh and model == 'sonnet' and '%PDF-' not in prompt
    items = json.loads(prompt.splitlines()[-1])
    assert items[0] == {'name': 'sensitive.md', 'kind': 'text', 'text': '비공개 첨부-421'}
    assert items[1]['kind'] == 'pdf' and 'confidential-example-371' in items[1]['text']
    detail = client.get('/api/tasks/'+tid).json()
    assert detail['file_kinds'] == ['text', 'pdf']
    other = world[1][1]
    assert 'file_kinds' not in other.get('/api/tasks/'+tid).json()
    for secret in ('비공개 첨부-421', 'confidential-example-371', 'sensitive.md', 'private.pdf', session):
        assert all(secret not in value for value in (*task, *context, other.get(room).text, client.get(room).text))
    with store.db() as c:
        assert not c.execute('SELECT 1 FROM task_files').fetchone()
    second = submit(world, receipt['id']).json()['id']
    store.tick()
    finish(store, second)
    assert cli.turns[1][2:4] == (session, False)
    assert '비공개 첨부-421' not in cli.turns[1][4]


@pytest.mark.parametrize('case', ['image', 'other-user', 'too-large', 'stale'])
def test_rejected_claim_preserves_draft_and_does_not_pin(claude, world, case):
    store, cli, client, _ = claude
    aid = place(claude)['id']
    who = int(case == 'other-user')
    if who:
        with store.db(True) as c:
            c.execute('UPDATE agents SET shared=1 WHERE id=?', (aid,))
    files, text = None, 'summary'
    if case == 'image':
        files = [('private.png', picture())]
    if case == 'too-large':
        files = [(f'{i}.md', ('😀'*10000).encode()) for i in range(3)]
        text = '😀'*6000
    room, job = draft(world, aid, files, who=who, text=text)
    if case == 'stale':
        job['file_agent_revision'] = 2
    actor = world[1][who]
    res = actor.post(room+'/collaborations', json=job)
    assert res.status_code == {'other-user': 403, 'stale': 409}.get(case, 422), res.text
    if case == 'too-large':
        assert '128' in res.text
    assert actor.get(room+'/draft').json()['content']['files'][0]['id'] == job['file_ids'][0]
    assert 'room_id' not in client.post('/api/claude/refresh').json()['targets'][0]
    assert not cli.turns and not client.get(room).json()['tasks']


def test_orca_claim_disallowed_even_with_own_file(claude, world):
    store, cli, _, _ = claude
    aid = place(claude)['id']
    _, job = draft(world, aid)
    tid = submit(world, aid).json()['id']
    # Exercise the final claim guard in isolation without invoking an Orca bridge.
    with store.db(True) as c:
        task = c.execute('SELECT snapshot FROM tasks WHERE id=?', (tid,)).fetchone()
        snap = json.loads(task['snapshot'])
        snap['binding'] = json.dumps({'provider': 'orca', 'orca_session_id': 'fake'})
        c.execute('UPDATE tasks SET snapshot=? WHERE id=?', (json.dumps(snap), tid))
        with pytest.raises(HTTPException) as exc:
            store.files.claim(c, world[4], world[2][0], tid, job['file_ids'], 1)
        assert exc.value.status_code == 403
    assert not cli.turns


@pytest.mark.parametrize('history', ['active', 'removed', 'task-only'])
def test_ever_shared_target_cannot_accept_first_file(claude, world, history):
    store, cli, client, _ = claude
    receipt = place(claude)
    aid = receipt['id']
    rid = client.post('/api/rooms', json={'name': 'Second', 'agents': [aid]}).json()['id']
    second = f'/api/rooms/{rid}'
    if history == 'removed':
        assert client.delete(second+'/members/agent/'+aid).status_code == 200
    if history == 'task-only':
        res = client.post(second+'/collaborations', json={'agent_id': aid, 'client_id': 'prior-task', 'text': 'First'})
        assert res.status_code == 200
        store.tick()
        finish(store, res.json()['task_id'])
        with store.db(True) as c:
            c.execute("DELETE FROM members WHERE room_id=? AND kind='agent'", (rid,))
    room, job = draft(world, aid)
    rejected = client.post(room+'/collaborations', json=job)
    assert rejected.status_code == 409 and '새 Claude 대화' in rejected.text
    assert client.get(room+'/draft').json()['content']['files']
    assert len(cli.turns) == int(history == 'task-only')


def test_pinned_conversation_cannot_move_or_run_in_second_room(claude, world):
    store, cli, client, _ = claude
    receipt = place(claude)
    aid = receipt['id']
    room, job = draft(world, aid)
    tid = accept(client, room, job)
    store.tick()
    finish(store, tid)
    assert client.delete(room+'/members/agent/'+aid).status_code == 200
    rid = client.post('/api/rooms', json={'name': 'Second'}).json()['id']
    second = f'/api/rooms/{rid}'
    reuse = {'target_id': receipt['target_id'], 'client_id': 'new-deploy'}
    member = {'kind': 'agent', 'participant_id': aid}
    assert client.post(second+'/claude/deploy', json=reuse).status_code == 409
    assert client.post(second+'/members', json=member).status_code == 409
    assert client.post('/api/rooms', json={'name': 'Third', 'agents': [aid]}).status_code == 409
    assert client.post(room+'/members', json=member).status_code == 200
    with store.db(True) as c:
        c.execute("INSERT INTO members VALUES(?,'agent',?,1,0)", (rid, aid))
    result = client.post(second+'/collaborations', json={'text': 'resume', 'agent_id': aid, 'client_id': 'bad-room'})
    assert result.status_code == 409 and len(cli.turns) == 1


@pytest.mark.parametrize('failure', ['account', 'session', 'pin', 'digest', 'length', 'type', 'response'])
def test_claude_worker_rechecks_claim_and_never_replays(claude, world, failure):
    store, cli, client, _ = claude
    aid = place(claude)['id']
    room, job = draft(world, aid)
    tid = accept(client, room, job)
    with store.db(True) as c:
        if failure == 'account':
            cli.account = dict(ACCOUNT, email='different@example.invalid')
        elif failure == 'session':
            c.execute('UPDATE claude_targets SET session_id=?', (str(uuid4()),))
        elif failure == 'pin':
            c.execute('DELETE FROM claude_file_rooms')
        elif failure == 'digest':
            c.execute("UPDATE task_files SET digest='bad'")
        elif failure == 'length':
            data = b'x'*12001
            c.execute('UPDATE task_files SET data=?,digest=?', (data, hashlib.sha256(data).hexdigest()))
        elif failure == 'type':
            c.execute("UPDATE task_files SET kind='image/png'")
        else:
            cli.error = True
    store.tick()
    finish(store, tid)
    result = task_row(world, tid)
    assert result['state'] == 'failed'
    assert 'synthetic-private-error' not in str(result) and 'private-input-421' not in str(result)
    assert accept(client, room, job) == tid
    store.claude.run(tid)
    store.tick()
    assert len(cli.turns) == int(failure == 'response')
    with store.db() as c:
        assert not c.execute('SELECT 1 FROM task_files').fetchone()
