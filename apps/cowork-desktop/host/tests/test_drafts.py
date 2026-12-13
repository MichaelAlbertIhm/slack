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

def test_submission_consumes_only_the_exact_draft_once(world):
    import concurrent.futures
    _,clients,users,aid,rid,*_=world
    client=clients[0]
    room=f'/api/rooms/{rid}'
    draft=room+'/draft'
    content={'text':'  같은 작업  ','mode':True,'recipient':aid}
    assert client.get(draft).json()['consume_on_send'] is True
    assert client.put(draft,json={'owner_id':users[0],'revision':0,'content':content}).json()['revision']==1
    job={'client_id':'tab-first','text':'같은 작업','agent_id':aid,'draft_revision':1}
    for change in ({'text':'다른 작업'},{'reviewer_id':'unknown'},{'source_task_id':'other'},{'draft_revision':2}):
        response=client.post(room+'/collaborations',json={**job,**change})
        assert response.status_code==409 and response.json()['code']=='draft_changed'
    assert client.get(draft).json()['content']['text']==content['text']
    def send(key):
        return client.post(room+'/collaborations',json={**job,'client_id':key})
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        replies=list(pool.map(send,['tab-first','tab-second']))
    assert sorted(x.status_code for x in replies)==[200,409]
    accepted=next(x for x in replies if x.status_code==200)
    tab=TestClient(world[0],headers={'x-cowork-request':'1'},cookies=client.cookies)
    try:
        stored=tab.get(draft).json()
        assert stored['revision']==2 and stored['content']['recipient']==aid and not stored['content']['text']
        assert len(tab.get(room).json()['collaborations'])==1
        assert tab.put(draft,json={'owner_id':users[0],'revision':2,'content':dict(content,text='새 입력')}).status_code==200
    finally:
        tab.close()
    assert send('tab-first' if accepted is replies[0] else 'tab-second').json()==accepted.json()
    assert client.get(draft).json()['content']['text']=='새 입력' and client.get(draft).json()['revision']==3


def test_channel_send_preserves_task_only_context_and_rolls_back_rejection(world):
    _,clients,users,aid,rid,*_=world
    client=clients[0]
    room=f'/api/rooms/{rid}'
    draft=room+'/draft'
    content={'text':'  😀 공개  ','mode':False,'recipient':'unknown','reviewer':'review','source_task':'saved'}
    post={'client_id':'message-id','body':'😀 공개','target_kind':'agent','target_id':'unknown','draft_revision':1}
    def save(v):
        return client.put(draft,json={'owner_id':users[0],'revision':v,'content':content})
    assert save(0).status_code==200
    assert client.post(room+'/messages',json=post).status_code==422
    assert client.get(draft).json()['content']['text']==content['text']
    content['recipient']=aid
    assert save(1).status_code==200
    post.update(draft_revision=2,target_id=aid)
    receipt=client.post(room+'/messages',json=post)
    assert receipt.status_code==200 and client.post(room+'/messages',json=post).json()==receipt.json()
    assert client.post(room+'/messages',json=dict(post,client_id='second-id')).status_code==409
    stored=client.get(draft).json()
    assert stored['revision']==3 and stored['content']['text']==''
    assert stored['content']['source_task']=='saved' and stored['content']['reviewer']=='review'
