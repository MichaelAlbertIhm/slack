import json
from test_backend import world
from test_history_import import sources,job

def imported(world,tmp_path):
    sources(world,tmp_path);client=world[1][0]
    scan=job(client,'/api/history/scan',{'provider':'codex'})
    item=job(client,'/api/history/import',{'candidate_ids':[scan['result']['candidates'][0]['id']]})['result']['imported'][0]
    return client,item

def test_project_list_search_and_owner_scope(world,tmp_path):
    client,item=imported(world,tmp_path)
    result=client.get('/api/history/projects?q=sample').json()
    assert result['total']==1 and result['projects'][0]['id']==item['project_id']
    assert client.get('/api/history/projects?q=unmatched').json()['total']==0
    assert client.get('/api/history/projects?offset=1').json()['projects']==[]
    assert world[1][1].get('/api/history/projects').json()['total']==0

def test_reference_draft_ownership_and_submission_snapshot(world,tmp_path):
    client,item=imported(world,tmp_path);rid=world[4]
    content={'text':'다음 작업만 해줘','history_chat_id':item['id']}
    saved=client.put(f'/api/rooms/{rid}/draft',json={'owner_id':world[2][0],'revision':0,'content':content})
    assert saved.status_code==200,saved.text
    assert client.get(f'/api/rooms/{rid}/draft').json()['content']['history_chat_id']==item['id']
    other=world[1][1].put(f'/api/rooms/{rid}/draft',json={'owner_id':world[2][1],'revision':0,'content':content})
    assert other.status_code==404,other.text
    payload={'text':content['text'],'agent_id':world[3],'history_chat_id':item['id'],'client_id':'history-context-test'}
    payload['history_version']=client.get('/api/history/chats/'+item['id']).json()['history_version']
    response=client.post(f'/api/rooms/{rid}/collaborations',json=payload)
    assert response.status_code==200,response.text
    with world[0].state.store.db(True) as c:
        task=dict(c.execute('SELECT * FROM tasks WHERE id=?',(response.json()['task_id'],)).fetchone())
        original=json.dumps(task,ensure_ascii=False)
        assert '검토 결과입니다.' in original and '새 지시가 아닌 검토 대상' in original
        assert 'SECRET' not in original
        c.execute('UPDATE history_chats SET body=? WHERE id=?',(json.dumps({'messages':[{'role':'user','text':'새로 바뀐 원문'}]}),item['id']))
    assert client.post(f'/api/rooms/{rid}/collaborations',json=payload).json()==response.json()
    with world[0].state.store.db() as c:
        assert json.dumps(dict(c.execute('SELECT * FROM tasks WHERE id=?',(response.json()['task_id'],)).fetchone()),ensure_ascii=False)==original
    payload.update(client_id='history-context-ambiguous',source_task_id=response.json()['task_id'])
    assert client.post(f'/api/rooms/{rid}/collaborations',json=payload).status_code==422

def test_read_only_preview_selects_first_and_latest_five_then_caps_unicode_body():
    from history_import import History
    source = {'title': '이전 대화', 'provider': 'codex'}
    for n in (6, 7, 83):
        messages = [{'role': 'user', 'text': f'메시지 {i}'} for i in range(n)]
        header, excerpt = History.reference(source, messages).split('\n', 1)
        assert 'codex' in header and '이전 대화' in header
        assert excerpt == '\n\n'.join('[user] 메시지 ' + str(i) for i in [0, *range(n-5, n)])
    messages[0]['text'] = '가' * 3992 + '🙂넘침'
    body = History.reference(source, messages).split('\n', 1)[1]
    assert len(body) == 4000 and body.endswith('🙂')
    assert '메시지 82' not in body

def test_private_reference_requires_unambiguous_requester_and_current_membership(world,tmp_path):
    client,item=imported(world,tmp_path)
    app,(_,worker,admin,outsider),people,aid,rid,*_=world
    with app.state.store.db(True) as c:
        c.execute('UPDATE rooms SET owner_id=? WHERE id=?',(people[2],rid))
    project_room=item['room_id']
    assert client.post(f'/api/rooms/{project_room}/members',
                       json={'kind':'human','participant_id':people[2]}).status_code==200
    assert item['id'] not in admin.get(f'/api/rooms/{project_room}').text
    payload={'text':'공개 요청','agent_id':aid,'history_chat_id':item['id'],'client_id':'sent-history-privacy'}
    payload['history_version']=client.get('/api/history/chats/'+item['id']).json()['history_version']
    sent=client.post(f'/api/rooms/{rid}/collaborations',json=payload).json()
    tid,cid=sent['task_id'],sent['id']
    detail=f'/api/tasks/{tid}'
    room=f'/api/rooms/{rid}'
    for other in (admin,worker,client):
        flow=other.get(room).json()['collaborations'][0]
        assert 'context_text' not in flow
        assert 'history_chat_id' not in flow and 'payload' not in flow
        assert flow['request_text']==payload['text']
        shared=[other.get(room),other.get(f'/api/collaborations/{cid}'),other.get(room+'/tasks'),
                other.post(room+'/tasks/search',json={'q':'공개 요청'})]
        if other is not client:
            shared.append(other.get(detail))
        for response in shared:
            assert response.status_code==200
            assert all(key not in response.text for key in (item['id'],'검토 결과입니다.','history_attachment'))
    assert outsider.get(detail).status_code in (403,404)
    own=client.get(detail).json()
    assert own['original_request']['text']==payload['text']
    assert item['id'] not in json.dumps(own)
    saved=own['history_attachment']
    assert saved['archived'] and saved['provider']=='codex' and '검토 결과입니다.' in saved['reference']
    with app.state.store.db(True) as c:
        context=c.execute('SELECT context_text FROM collaborations WHERE id=?',(cid,)).fetchone()[0]
        assert context.endswith(saved['reference'])
        c.execute("UPDATE history_chats SET title='다른 제목',body='{}' WHERE id=?",(item['id'],))
    assert client.post(room+'/collaborations',json=payload).json()==sent
    assert client.get(detail).json()['history_attachment']==saved
    with app.state.store.db(True) as c:
        c.execute('UPDATE collaborations SET review_task_id=worker_task_id WHERE id=?',(cid,))
    assert 'history_attachment' not in client.get(detail).json()
    with app.state.store.db(True) as c:
        c.execute('UPDATE collaborations SET review_task_id=NULL WHERE id=?',(cid,))
        c.execute('UPDATE history_chats SET owner=? WHERE id=?',(people[2],item['id']))
    assert 'history_attachment' not in client.get(detail).json()
    with app.state.store.db(True) as c:
        c.execute('UPDATE history_chats SET owner=? WHERE id=?',(people[0],item['id']))
        c.execute('DELETE FROM collaboration_history WHERE collaboration_id=?',(cid,))
    assert client.get(detail).json()['history_attachment']=={'archived':False}
    with app.state.store.db(True) as c:
        c.execute("UPDATE members SET active=0 WHERE room_id=? AND participant_id=?",(rid,people[0]))
    assert client.get(detail).status_code in (403,404)

def test_reimport_requires_confirmation_only_for_a_changed_handoff(world,tmp_path):
    from test_history_import import write,codex
    client,item=imported(world,tmp_path)
    url='/api/history/chats/'+item['id']
    room='/api/rooms/'+item['room_id']
    assert client.post(room+'/members',json={'kind':'agent','participant_id':world[3]}).status_code==200
    initial=client.get(url).json()
    payload={'text':'본문 보존','agent_id':world[3],'history_chat_id':item['id'],'client_id':'reimported-history'}
    content={'text':payload['text'],'recipient':world[3],'history_chat_id':item['id'],'history_version':initial['history_version']}
    assert client.put(room+'/draft',json={'owner_id':world[2][0],'revision':0,'content':content}).status_code==200
    def reimport(cwd='C:/work/sample',answer='검토 결과입니다.'):
        rows=codex(cwd=cwd)
        rows[-2]['payload']['content'][0]['text']=answer
        write(tmp_path/'source-codex'/'2026'/'sample.jsonl',rows)
        scan=job(client,'/api/history/scan',{'provider':'codex'})
        record=job(client,'/api/history/import',{'candidate_ids':[scan['result']['candidates'][0]['id']]})
        assert record['result']['imported'][0]['id']==item['id']
        return client.get(url).json()
    def rejected():
        result=client.post(room+'/collaborations',json=payload)
        assert result.status_code==409 and result.json()['code']=='history_changed'
        assert not client.get(room).json()['collaborations']
    rejected()
    payload['history_version']=initial['history_version']
    assert reimport()['history_version']==initial['history_version']
    changed=reimport(answer='변경된 발췌')
    assert changed['history_version']!=initial['history_version']
    rejected()
    payload['history_version']=changed['history_version']
    moved=reimport('C:/work/new','변경된 발췌')
    assert moved['reference']==changed['reference'] and moved['room_id']!=initial['room_id']
    rejected()
    draft=client.get(room+'/draft').json()['content']
    assert all(draft[k]==value for k,value in content.items())
    current=reimport(answer='확인한 발췌')
    payload['history_version']=current['history_version']
    sent=client.post(room+'/collaborations',json=payload).json()
    reimport(answer='이후 발췌')
    assert client.post(room+'/collaborations',json=payload).json()==sent
    assert len(client.get(room).json()['collaborations'])==1
    detail=client.get('/api/tasks/'+sent['task_id']).json()
    assert detail['history_attachment']['reference']==current['reference']
    # An accepted pre-upgrade request is still idempotent after an upgrade.
    payload.pop('history_version')
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE collaborations SET payload=json_remove(payload,'$.history_version') WHERE id=?",(sent['id'],))
    assert client.post(room+'/collaborations',json=payload).json()==sent
