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
