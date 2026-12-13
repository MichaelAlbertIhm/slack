"""Bounded local transcripts, real SQLite/auth routes; no provider execution."""
import hashlib
import json
from pathlib import Path
import threading
import time

from test_backend import world, backend
from history_import import transcript


def write(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows),encoding='utf-8')


def codex(session='session-1', cwd='C:/work/sample'):
    return [
        {'type':'session_meta','payload':{'id':session,'cwd':cwd,'git':{'branch':'main'}}},
        {'type':'response_item','payload':{'type':'message','role':'system','content':[{'type':'input_text','text':'SECRET SYSTEM'}]}},
        {'type':'event_msg','payload':{'type':'user_message','message':'프로젝트를 검토해주세요'}},
        {'type':'response_item','payload':{'type':'message','role':'user','content':[{'type':'input_text','text':'프로젝트를 검토해주세요'}]}},
        {'type':'response_item','payload':{'type':'reasoning','summary':'SECRET REASONING'}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','channel':'analysis','content':[{'type':'output_text','text':'SECRET ANALYSIS'}]}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','channel':'final','id':'reply-1','content':[{'type':'output_text','text':'검토 결과입니다.'}]}},
        {'type':'response_item','payload':{'type':'function_call_output','output':'SECRET TOOL'}},
    ]


def sources(world,tmp_path):
    history=world[0].state.store.history
    croot=tmp_path/'source-codex'; aroot=tmp_path/'source-claude'
    history.roots={'codex':[croot],'claude':[aroot]}
    cp=croot/'2026'/'sample.jsonl'; ap=aroot/'project'/'claude-session.jsonl'
    write(cp,codex())
    write(ap,[{'type':'user','sessionId':'claude-1','cwd':'C:\\work\\sample','uuid':'u1','message':{'role':'user','content':'설계를 확인해줘'}},
              {'type':'assistant','sessionId':'claude-1','uuid':'a1','message':{'content':[{'type':'thinking','thinking':'SECRET THINKING'},{'type':'text','text':'설계 확인했습니다.'}]}},
              {'type':'user','sessionId':'claude-1','isMeta':True,'message':{'content':'SECRET META'}},
              {'type':'user','sessionId':'claude-1','message':{'content':[{'type':'tool_result','content':'SECRET RESULT'}]}}])
    return cp,ap


def job(client,path,body=None):
    r=client.post(path,json=body)
    assert r.status_code==200,r.text
    return wait(client,r.json()['id'])


def wait(client,jid):
    for _ in range(500):
        r=client.get('/api/history/jobs/'+jid)
        assert r.status_code==200,r.text
        data=r.json()
        if data['status']!='running':
            return data
        time.sleep(.01)
    raise AssertionError('history job did not settle')


def test_discover_preview_import_repeat_and_reopen(world,tmp_path):
    files=sources(world,tmp_path); client=world[1][1]
    hashes=[hashlib.sha256(p.read_bytes()).hexdigest() for p in files]
    scan=job(client,'/api/history/scan',{'provider':'all'})
    candidates=scan['result']['candidates']; assert len(candidates)==2
    assert len(client.get(f"/api/history/jobs/{scan['id']}?limit=1").json()['result']['candidates']) == 1
    assert len(client.get(f"/api/history/jobs/{scan['id']}?limit=500").json()['result']['candidates']) == 2
    assert client.get(f"/api/history/jobs/{scan['id']}?limit=501").status_code == 422
    preview=job(client,f"/api/history/candidates/{candidates[0]['id']}/preview")
    assert preview['scan_id']==scan['id']
    assert preview['result']['can_resume'] is False
    assert 'SECRET' not in json.dumps(preview)
    imported=job(client,'/api/history/import',{'candidate_ids':[r['id'] for r in candidates]})
    assert imported['scan_id']==scan['id']
    assert imported['status']=='completed' and len(imported['result']['imported'])==2,imported
    assert [r['candidate_id'] for r in imported['result']['imported']]==[r['id'] for r in candidates]
    initial=client.get('/api/state').json()['history']
    assert len(initial['projects'])==1 and initial['projects'][0]['chat_count']==2
    project=client.get('/api/history/projects/'+initial['projects'][0]['id']).json()
    assert len(project['chats'])==2
    chat=client.get('/api/history/chats/'+project['chats'][0]['id']).json()
    assert chat['body']['mode']=='history_only' and chat['context']
    again=job(client,'/api/history/import',{'candidate_ids':[r['id'] for r in candidates]})
    assert again['result']['imported']==imported['result']['imported']
    assert client.get('/api/state').json()['history']['projects'][0]['chat_count']==2
    assert [hashlib.sha256(p.read_bytes()).hexdigest() for p in files]==hashes
    reopened=backend.Store(world[0].state.store.path)
    with reopened.db() as c:
        assert c.execute('SELECT count(*) FROM history_chats').fetchone()[0]==2
        assert 'SECRET' not in ''.join(r[0] for r in c.execute('SELECT body FROM history_chats'))


def test_history_title_search_is_owner_scoped_and_paged(world,tmp_path):
    sources(world,tmp_path)
    user,other=world[1][1:3]
    scan=job(user,'/api/history/scan',{'provider':'codex'})
    cid=scan['result']['candidates'][0]['id']
    item=job(user,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    with world[0].state.store.db(True) as db:
        for i in range(53):
            db.execute('''INSERT INTO history_chats
                SELECT ?,owner,project_id,?,provider,source_session,?,body,1000,source_path
                FROM history_chats WHERE id=?''',
                (f'{i:032x}',f'test-{i}',f'케이스 {i:02} 100%_A',item['id']))
    url='/api/history/projects'
    params={'q':'100%_a','search_chats':'true'}
    first=user.get(url,params=params).json()
    assert first['match_total']==53 and first['total']==0
    assert set(first['matches'][0])=={'id','title','provider','project_id','project_name'}
    assert other.get(url,params=params).json()['match_total']==0
    assert user.get(url,params={'q':'SECRET','search_chats':'true'}).json()['match_total']==0
    assert 'matches' not in user.get(url,params={'q':'케이스'}).json()
    found=[]
    for offset in [0,25,50]:
        hits=user.get(url,params={**params,'chat_offset':offset}).json()['matches']
        found.extend(h['id'] for h in hits)
    assert len(found)==len(set(found))==53
    project=url+'/'+item['project_id']
    assert user.get(project,params={'q':'케이스','offset':50}).json()['total']==53
    assert len(user.get(project,params={'q':'케이스','offset':50}).json()['chats'])==3
    assert user.get(project,params={'q':'케이스 09'}).json()['total']==1
    assert other.get(project,params={'q':'케이스'}).status_code==404
    assert user.get(project,params={'q':'x'*201}).status_code==422


def test_owner_isolation_and_onboarding(world,tmp_path):
    sources(world,tmp_path); owner,other=world[1][1:3]
    scan=job(owner,'/api/history/scan',{'provider':'all'}); cid=scan['result']['candidates'][0]['id']
    assert other.get('/api/history/jobs/'+scan['id']).status_code==404
    assert other.post(f'/api/history/candidates/{cid}/preview').status_code==404
    assert other.post('/api/history/import',json={'candidate_ids':[cid]}).status_code==404
    imported=job(owner,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    for kind,identifier in [('projects',imported['project_id']),('chats',imported['id'])]:
        assert other.get(f'/api/history/{kind}/{identifier}').status_code==404
    assert other.get('/api/state').json()['history']['projects']==[]
    assert owner.post('/api/history/onboarding/complete').status_code==200
    assert owner.get('/api/state').json()['history']['onboarding_complete']
    assert not other.get('/api/state').json()['history']['onboarding_complete']


def test_changed_source_is_rejected_then_rescan_updates_same_chat(world,tmp_path):
    files=sources(world,tmp_path); client=world[1][1]
    scan=job(client,'/api/history/scan',{'provider':'codex'}); cid=scan['result']['candidates'][0]['id']
    first=job(client,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    with files[0].open('a',encoding='utf-8') as f:
        f.write(json.dumps({'type':'event_msg','payload':{'type':'user_message','message':'추가 요청'}})+'\n')
    failed=job(client,'/api/history/import',{'candidate_ids':[cid]})
    assert len(failed['result']['failures'])==1
    job(client,'/api/history/scan',{'provider':'codex'})
    second=job(client,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    assert second==first
    chat=client.get('/api/history/chats/'+first['id']).json()
    assert chat['body']['messages'][-1]['text']=='추가 요청'


def test_attachment_preview_includes_the_tail_and_summary_is_private(world,tmp_path):
    path=sources(world,tmp_path)[0]
    owner,other=world[1][1:3]
    write(path,codex()+[{'type':'event_msg','payload':{'type':'user_message','message':f'Message #{i}'}} for i in range(81)])
    cid=job(owner,'/api/history/scan',{'provider':'codex'})['result']['candidates'][0]['id']
    saved=job(owner,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    path='/api/history/chats/'+saved['id']
    data=owner.get(path).json()
    assert len(data['body']['messages'])==40 and data['total']==83
    assert 'Message #80' in data['reference'] and 'Message #75' not in data['reference']
    assert 'SECRET' not in data['reference']
    assert data['reference']==owner.get(path+'?offset=40').json()['reference']
    assert owner.get(path+'?summary_only=true').json()=={k:data[k] for k in ('id','title','provider')}
    assert other.get(path+'?summary_only=true').status_code==404
    assert len(world[0].state.store.history.excerpt([{'role':'user','text':'가'*5000}]))==4000


def test_bounded_public_text_and_partial_tail(tmp_path):
    path=tmp_path/'bounded.jsonl'
    rows=codex()+[{'type':'response_item','payload':{'type':'message','role':'assistant','id':f'a{i}',
        'content':[{'type':'output_text','text':str(i)+' '+'x'*9000}]}} for i in range(300)]
    write(path,rows)
    with path.open('ab') as f:f.write(b'{"unfinished":')
    result=transcript(path,'codex')
    assert result['limited'] and result['omitted_messages']>100
    assert result['messages'][0]['text']=='프로젝트를 검토해주세요'
    assert result['messages'][-1]['text'].startswith('299 ')
    assert sum(len(m['text']) for m in result['messages'])<=120000
    assert 'SECRET' not in json.dumps(result)


def test_cancel_scan_and_keep_ui_responsive(world,tmp_path,monkeypatch):
    import history_import
    sources(world,tmp_path); client=world[1][1]
    entered,release=threading.Event(),threading.Event()
    original=history_import.metadata
    def blocked(*args,**kwargs):
        entered.set();assert release.wait(5)
        return original(*args,**kwargs)
    monkeypatch.setattr(history_import,'metadata',blocked)
    try:
        started=time.monotonic(); r=client.post('/api/history/scan',json={'provider':'all'})
        assert r.status_code==200 and time.monotonic()-started<1
        jid=r.json()['id'];assert entered.wait(2)
        started=time.monotonic(); assert client.get('/api/state').status_code==200
        assert time.monotonic()-started<1
        assert client.post('/api/history/scan',json={}).status_code==409
        assert client.post(f'/api/history/jobs/{jid}/cancel').status_code==200
    finally:release.set()
    assert wait(client,jid)['status']=='cancelled'
    assert client.get('/api/state').json()['history']['projects']==[]


def test_large_tool_record_does_not_hide_later_messages(tmp_path):
    path=tmp_path/'large-tool.jsonl'
    write(path,codex()+[
        {'type':'response_item','payload':{'type':'function_call_output','output':'x'*(2*1024*1024)}},
        {'type':'response_item','payload':{'type':'message','role':'assistant','channel':'final',
            'content':[{'type':'output_text','text':'큰 로그 다음의 실제 결과'}]}}])
    result=transcript(path,'codex')
    assert result['limited']
    assert result['messages'][-1]['text']=='큰 로그 다음의 실제 결과'


def test_source_path_escape_and_restart_are_fenced(world,tmp_path):
    sources(world,tmp_path); client=world[1][1];store=world[0].state.store
    scan=job(client,'/api/history/scan',{'provider':'codex'});cid=scan['result']['candidates'][0]['id']
    outside=tmp_path/'outside.jsonl';write(outside,codex())
    with store.db(True) as c:c.execute('UPDATE history_candidates SET path=? WHERE id=?',(str(outside),cid))
    imported=job(client,'/api/history/import',{'candidate_ids':[cid]})
    assert imported['result']['failures'] and imported['result']['imported']==[]
    with store.db(True) as c:
        c.execute("INSERT INTO history_jobs(id,owner,kind,status,created) VALUES('restart',?,'import','running',?)",(world[2][1],time.time()))
    # Constructor recovery only; no source job is automatically replayed.
    app2=backend.create_app(Path(store.path).parent,invite='other',worker=False)
    assert app2.state.store.history.summary(world[2][1])['job']['status']=='interrupted'


def test_archive_move_and_paged_discovery(world,tmp_path):
    history=world[0].state.store.history;client=world[1][1]
    active=tmp_path/'codex/sessions';archive=tmp_path/'codex/archived_sessions'
    history.roots={'codex':[active,archive]}
    for i in range(55):write(active/f'{i}.jsonl',codex(f'session-{i}'))
    scan=job(client,'/api/history/scan',{'provider':'codex'})
    assert len(scan['result']['candidates'])==50 and scan['result']['total']==55
    page=client.get('/api/history/jobs/'+scan['id']+'?offset=50').json()['result']
    assert len(page['candidates'])==5
    selected=scan['result']['candidates'][0];cid=selected['id']
    original=job(client,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    with history.store.db() as c:path=Path(c.execute('SELECT path FROM history_candidates WHERE id=?',(cid,)).fetchone()[0])
    archive.mkdir();path.rename(archive/path.name)
    scan2=job(client,'/api/history/scan',{'provider':'codex'})
    assert scan2['result']['total']==55
    updated=job(client,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    assert updated==original


def test_native_history_routes_require_login_and_survive_account_change(tmp_path):
    import asyncio
    from desktop_host import DesktopHost
    from test_desktop_host import VerifiedGoogle,sign_in
    async def run():
        host=DesktopHost(tmp_path,worker=False,google=VerifiedGoogle())
        host.app.state.store.history.roots={'codex':[tmp_path/'source']}
        write(tmp_path/'source/chat.jsonl',codex())
        assert (await host.request('POST','/api/history/scan',{}))['status']==401
        await sign_in(host)
        started=await host.request('POST','/api/history/scan',{'provider':'codex'})
        assert started['status']==200
        for _ in range(200):
            result=await host.request('GET','/api/history/jobs/'+started['body']['id']+'?offset=0')
            if result['body']['status']!='running':break
            await asyncio.sleep(.01)
        assert result['body']['result']['total']==1
        host.close_identity()
        assert (await host.request('GET','/api/history/jobs/'+started['body']['id']))['status']==401
        host.google=VerifiedGoogle('second-account');await sign_in(host)
        assert (await host.request('GET','/api/history/jobs/'+started['body']['id']))['status']==404
        host.close_identity()
    asyncio.run(run())


def test_cancel_import_preserves_only_committed_chats(world,tmp_path,monkeypatch):
    sources(world,tmp_path);client=world[1][1];history=world[0].state.store.history
    scan=job(client,'/api/history/scan',{'provider':'all'})
    entered,release,finished=threading.Event(),threading.Event(),threading.Event()
    original=history.save_chat;calls=0
    def paused(*args):
        nonlocal calls
        calls+=1
        if calls==2:
            entered.set();assert release.wait(5)
            try:return original(*args)
            finally:finished.set()
        return original(*args)
    monkeypatch.setattr(history,'save_chat',paused)
    try:
        r=client.post('/api/history/import',json={'candidate_ids':[c['id'] for c in scan['result']['candidates']]})
        assert r.status_code==200 and entered.wait(2)
        assert client.post('/api/history/jobs/'+r.json()['id']+'/cancel').status_code==200
    finally:release.set()
    assert finished.wait(2)
    assert client.get('/api/state').json()['history']['projects'][0]['chat_count']==1
    result=wait(client,r.json()['id'])
    assert result['status']=='cancelled' and len(result['result']['imported'])==1

def test_same_titles_keep_distinct_tags_across_page_boundaries_and_references(world,tmp_path):
    sources(world,tmp_path)
    client,other=world[1][1:3]
    cid=job(client,'/api/history/scan',{'provider':'codex'})['result']['candidates'][0]['id']
    item=job(client,'/api/history/import',{'candidate_ids':[cid]})['result']['imported'][0]
    with world[0].state.store.db(True) as db:
        for i in range(52):
            db.execute('''INSERT INTO history_chats
                SELECT ?,owner,project_id,?,provider,source_session,?,body,1000,source_path
                FROM history_chats WHERE id=?''',
                (f'{i:028x}abcd',f'alias-{i}','회고 A' if i%2 else '회고 a',item['id']))
    url='/api/history/projects'
    params={'q':'회고','search_chats':True,'room_links':True}
    hits=[hit for offset in (0,25,50)
          for hit in client.get(url,params={**params,'chat_offset':offset}).json()['matches']]
    assert len(hits)==len({h['tag'] for h in hits})==52
    assert all(h['project_room_id']==item['room_id'] and len(h['tag'])==6 for h in hits)
    assert all(not {'body','reference','source_path','path'} & h.keys() for h in hits)
    assert other.get(url,params=params).json()['matches']==[]
    page=[chat for offset in (0,50) for chat in client.get(
        url+'/'+item['project_id'],params={'q':'회고','offset':offset}).json()['chats']]
    assert [(h['id'],h['tag']) for h in hits]==[(h['id'],h['tag']) for h in page]
    for i in (24,25,49,50):
        path='/api/history/chats/'+hits[i]['id']
        summary=client.get(path,params={'summary_only':True}).json()
        assert set(summary)=={'id','title','provider','tag'}
        assert summary['tag']==hits[i]['tag']==client.get(path).json()['tag']
        assert other.get(path).status_code==404
