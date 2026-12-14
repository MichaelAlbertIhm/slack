"""Private PC candidate visibility and removal of Dorka copies only."""
from test_backend import world
from test_history_import import codex, job, sources, write
from desktop_host import ROUTES

API = '/api/history'
VISIBILITY = API + '/candidates/visibility'


def scan(client, provider='all'):
    return job(client, API+'/scan', {'provider': provider})


def listing(client, jid, **params):
    response = client.get(API+'/jobs/'+jid, params=params)
    assert response.status_code == 200, response.text
    return response.json()['result']


def test_latest_line_is_explicit_bounded_and_uses_public_text_only(world, tmp_path):
    path, claude = sources(world, tmp_path)
    owner, other = world[1][1:3]
    # A pre-existing scan needs no metadata backfill. A partial write cannot
    # become a preview, and a large prior tool record cannot eclipse the tail.
    write(path, codex()+[
        {'type':'response_item','payload':{'type':'function_call_output','output':'SECRET'*20000}},
        {'type':'event_msg','payload':{'type':'user_message','message':'마지막\n 문장\t'+'가'*200}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','recipient':'tools.exec','content':'SECRET TOOL'}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','channel':'analysis','content':'SECRET'}},
    ])
    with path.open('ab') as f:
        f.write(b'{"type":"event_msg","payload":{"type":"user_message","message":"SECRET"}}')
    original = scan(owner)
    jid = original['id']
    assert 'latest_text' not in str(original)
    page = listing(owner, jid, include_latest=True)
    assert 'SECRET' not in str(page)
    items = {r['provider']: r for r in page['candidates']}
    latest = items['codex']['latest_text']
    assert latest.startswith('마지막 문장 가') and len(latest) == 120
    assert items['claude']['latest_text'] == '설계 확인했습니다.'
    assert 'latest_text' not in str(listing(owner, jid))
    assert other.get(API+'/jobs/'+jid+'?include_latest=true').status_code == 404
    receipt = job(owner, API+'/import', {'candidate_ids':[r['id'] for r in items.values()]})
    project = API+'/projects/'+receipt['result']['imported'][0]['project_id']
    assert 'latest_text' not in owner.get(project).text
    assert 'latest_text' not in owner.get('/api/state').text
    assert other.get(project+'?include_latest=true').status_code == 404
    path.write_bytes(b'changed')
    claude.unlink()
    assert 'latest_text' not in str(listing(owner, jid, include_latest=True))
    rows = owner.get(project+'?include_latest=true').json()['chats']
    assert {r['latest_text'] for r in rows} == {latest, '설계 확인했습니다.'}
    hits = owner.get(API+'/projects',params={'q':'프로젝트','search_chats':True,'include_latest':True}).json()
    assert hits['matches'][0]['latest_text'] == latest and hits['matches'][0]['imported'] > 0
    assert not {'body','path','source_path','reference'} & hits['matches'][0].keys()
    assert owner.get(API+'/projects',params={'q':'마지막','search_chats':True,'include_latest':True}).json()['match_total'] == 0


def test_visibility_is_atomic_private_and_survives_a_new_scan(world, tmp_path):
    files = sources(world, tmp_path)
    originals = [path.read_bytes() for path in files]
    owner, other = world[1][1:3]
    first = scan(owner)
    jid = first['id']
    ids = [r['id'] for r in first['result']['candidates']]
    preview_path = API+'/candidates/'+ids[0]+'/preview'
    preview = job(owner, preview_path)
    body = {'scan_id':jid, 'candidate_ids':ids, 'hidden':True}
    assert ROUTES.fullmatch(VISIBILITY) and not ROUTES.fullmatch(VISIBILITY+'/extra')
    assert other.post(VISIBILITY,json=body).status_code == 404
    assert owner.post(VISIBILITY,json=body | {'candidate_ids':[ids[0],'0'*32]}).status_code == 404
    assert listing(owner,jid)['hidden_total'] == 0
    for invalid in ([], ids*16):
        assert owner.post(VISIBILITY,json=body | {'candidate_ids':invalid}).status_code == 422
    for _ in range(2):
        assert owner.post(VISIBILITY,json=body).json() == {'hidden':True}
    assert 'messages' not in listing(owner,preview['id'])
    assert listing(owner,jid)['candidates'] == []
    assert owner.post(preview_path).status_code == 409
    assert owner.post(API+'/import',json={'candidate_ids':ids}).status_code == 409
    assert scan(other)['result']['total'] == 2
    second = scan(owner)
    assert second['result']['total'] == 0 and second['result']['hidden_total'] == 2
    page = listing(owner,second['id'],hidden=True,limit=1,offset=1)
    assert page['total'] == 2 and len(page['candidates']) == 1
    restore = body | {'candidate_ids':[ids[0]], 'hidden':False}
    assert owner.post(VISIBILITY,json=restore).status_code == 409
    assert owner.post(VISIBILITY,json=restore | {'scan_id':second['id']}).json() == {'hidden':False}
    assert [r['id'] for r in listing(owner,second['id'])['candidates']] == ids[:1]
    assert job(owner,preview_path)['result']['messages']
    assert [path.read_bytes() for path in files] == originals


def test_delete_checks_import_version_drafts_and_owner_preserving_sent_work(world, tmp_path):
    path = sources(world, tmp_path)[0]
    original = path.read_bytes()
    app, (owner, other, *_), people, aid, rid, *_ = world
    scanned = scan(owner, 'codex')
    cid = scanned['result']['candidates'][0]['id']
    preview = job(owner, API+'/candidates/'+cid+'/preview')
    payload = {'candidate_ids':[cid]}
    receipt = job(owner, API+'/import',payload)
    item = receipt['result']['imported'][0]
    url = API+'/chats/'+item['id']
    assert ROUTES.fullmatch(url)
    old = owner.get(url).json()
    second = job(owner, API+'/import',payload)
    assert owner.delete(url).status_code == 422
    assert owner.delete(url,params={'imported':old['imported']}).status_code == 409
    current = owner.get(url).json()
    params = {'imported':current['imported']}
    assert other.delete(url,params=params).status_code == 404
    draft_path = f'/api/rooms/{rid}/draft'
    draft = {'owner_id':people[0], 'revision':0, 'content':{'history_chat_id':item['id'],'text':'작성 중'}}
    assert owner.put(draft_path,json=draft).status_code == 200
    assert owner.delete(url,params=params).status_code == 409
    assert owner.get(draft_path).json()['content']['text'] == '작성 중'
    assert owner.put(draft_path,json=draft | {'revision':1,'content':{}}).status_code == 200
    request = {'text':'새 요청','agent_id':aid,'client_id':'history-remove-task',
               'history_chat_id':item['id'],'history_version':current['history_version']}
    sent = owner.post(f'/api/rooms/{rid}/collaborations',json=request).json()
    detail = '/api/tasks/'+sent['task_id']
    attachment = owner.get(detail).json()['history_attachment']
    with app.state.store.db(True) as db:
        db.execute("INSERT INTO history_jobs(id,owner,kind,status,created) VALUES('busy',?,'import','running',1)",(people[0],))
    assert owner.delete(url,params=params).status_code == 409
    assert owner.post(VISIBILITY,json={'scan_id':scanned['id'],'hidden':True,**payload}).status_code == 409
    owner.post(API+'/jobs/busy/cancel')
    assert owner.delete(url,params=params).json() == {'deleted':True}
    assert owner.get(url).status_code == 404
    assert owner.get(API+'/projects').json()['total'] == 0
    assert owner.get('/api/state').json()['history']['projects'] == []
    assert owner.get('/api/rooms/'+item['room_id']).status_code == 200
    assert owner.get(detail).json()['history_attachment'] == attachment
    assert 'history_attachment' not in other.get(detail).json()
    assert owner.post(f'/api/rooms/{rid}/collaborations',json=request).json() == sent
    assert owner.post(f'/api/rooms/{rid}/collaborations',json=request | {'client_id':'new-task-after-delete'}).status_code == 404
    assert 'messages' not in listing(owner,preview['id'])
    for prior in (receipt,second):
        assert listing(owner,prior['id'])['imported'] == []
    assert path.read_bytes() == original
    assert job(owner, API+'/import',payload)['result']['imported'] == [item]
    assert owner.delete(url,params=params).status_code == 409


def test_web_host_restart_preserves_visibility_and_removes_only_selected_receipt(tmp_path):
    from fastapi.testclient import TestClient
    from test_web_host import HEADERS, ORIGIN, VerifiedGoogle, create_web_app, login

    root = tmp_path/'pc-history'
    write(root/'a.jsonl',codex('a'))
    write(root/'b.jsonl',codex('b'))

    def browser():
        app = create_web_app(tmp_path,tmp_path,worker=False,google_factory=lambda _: VerifiedGoogle('synthetic'))
        app.state.domain.state.store.history.roots = {'codex':[root]}
        return TestClient(app,base_url=ORIGIN,headers=HEADERS)

    with browser() as tab:
        login(tab)
        scanned = scan(tab)
        ids = [item['id'] for item in scanned['result']['candidates']]
        visibility = {'scan_id':scanned['id'], 'hidden':True, 'candidate_ids':ids[:1]}
        assert tab.post(VISIBILITY,json=visibility,headers={'x-dorka-owner':'old-owner'}).status_code == 409
        receipt = job(tab, API+'/import', {'candidate_ids':ids})
        first, second = receipt['result']['imported']
        path = API+'/chats/'+first['id']
        imported = tab.get(path).json()['imported']
        assert tab.delete(path,params={'imported':imported}).status_code == 200
        assert tab.post(VISIBILITY,json=visibility).json() == {'hidden':True}

    with browser() as tab:
        login(tab)
        assert listing(tab,receipt['id'])['imported'] == [second]
        assert tab.get(path).status_code == 404
        assert tab.get(API+'/projects').json()['projects'][0]['chat_count'] == 1
        page = listing(tab,scanned['id'],include_latest=True)
        assert page['hidden_total'] == 1 and page['total'] == 1
        assert page['candidates'][0]['id'] == ids[1]
        assert page['candidates'][0]['latest_text'] == '검토 결과입니다.'
        assert tab.post(VISIBILITY,json=visibility | {'hidden':False}).json() == {'hidden':False}
        assert listing(tab,scanned['id'])['total'] == 2
