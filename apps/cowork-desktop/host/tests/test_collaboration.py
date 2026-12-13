import json
import time
import pytest
from test_backend import world


def room(world):
    return world[1][0].get(f'/api/rooms/{world[4]}').json()


def owned(world,name,provider=False):
    app,clients,_,_,rid,_,_=world
    aid=clients[0].post('/api/agents',json={'name':name,'role':'Collaborator'}).json()['id']
    assert clients[0].post(f'/api/rooms/{rid}/members',json={'kind':'agent','participant_id':aid}).status_code==200
    if provider:
        app.state.store.connections.target=lambda *args: {}
        with app.state.store.db(True) as c:
            c.execute('UPDATE agents SET binding=? WHERE id=?',(json.dumps({'provider':'codex','target_id':aid}),aid))
    return aid


def start(world,worker=None,reviewer='',moderator='',**extra):
    return world[1][0].post(f'/api/rooms/{world[4]}/collaborations',json={
        'text':'요청 범위를 지켜 근거를 검토하세요.','agent_id':worker or world[3],
        'reviewer_id':reviewer,'moderator_id':moderator,'client_id':'flow-test-0001',**extra})


def finish(world,tid,text,**extra):
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE tasks SET state='completed',result=?,ended=? WHERE id=?",(json.dumps({'engine':'codex','text':text,**extra}),time.time(),tid))


def advance(world):
    store=world[0].state.store
    with store.db(True) as c:
        store.moderation.advance(c)
        store.collaboration.advance(c)
        store.assessment.advance(c)


def flow(world):
    return room(world)['collaborations'][0]


def test_old_held_flow_and_active_task_survive_recent_history_window(world):
    result=start(world).json()
    store=world[0].state.store
    with store.db(True) as c:
        c.execute("UPDATE collaborations SET state='held',note='Check the original request' WHERE id=?",(result['id'],))
        c.execute("UPDATE tasks SET state='running' WHERE id=?",(result['task_id'],))
        original=dict(c.execute('SELECT * FROM tasks WHERE id=?',(result['task_id'],)).fetchone())
        original_flow=dict(c.execute('SELECT * FROM collaborations WHERE id=?',(result['id'],)).fetchone())
        for n in range(105):
            task_copy=original | {'id':f'later-task-{n}','client_id':f'later-task-{n}', 'created':original['created']+n+1,'state':'completed'}
            c.execute(f"INSERT INTO tasks({','.join(task_copy)}) VALUES({','.join('?' for _ in task_copy)})",tuple(task_copy.values()))
            flow_copy=original_flow | {'id':f'later-flow-{n}','client_id':f'later-flow-{n}', 'worker_task_id':task_copy['id'],
                'created':original_flow['created']+n+1,'state':'completed'}
            c.execute(f"INSERT INTO collaborations({','.join(flow_copy)}) VALUES({','.join('?' for _ in flow_copy)})",tuple(flow_copy.values()))
    snapshot=room(world)
    assert len(snapshot['tasks'])==101
    assert len(snapshot['collaborations'])==101
    assert next(t for t in snapshot['tasks'] if t['id']==result['task_id'])['state']=='running'
    held=next(f for f in snapshot['collaborations'] if f['id']==result['id'])
    assert held['state']=='held' and held['request_text']=='요청 범위를 지켜 근거를 검토하세요.'


def test_two_stage_idempotency_context_and_peer_feedback(world):
    reviewer=owned(world,'Reviewer')
    result=start(world,reviewer=reviewer)
    assert result.status_code==200,result.text
    assert start(world,reviewer=reviewer).json()==result.json()
    assert start(world,reviewer=reviewer,text='changed').status_code==409
    assert len(room(world)['tasks'])==1 # permission probes never remain executable
    assert room(world)['messages'][0]['created'] <= room(world)['tasks'][0]['created']
    finish(world,result.json()['task_id'],'검토 결과: 범위를 지켰습니다.')
    advance(world)
    f=flow(world)
    assert f['state']=='reviewing'
    peer={'subject_kind':'agent','subject_id':world[3],'dimension':'execution','rating':4,
          'evidence':'검토 결과: 범위를 지켰습니다.','improvement':'다음에는 출처를 함께 제시하세요.'}
    finish(world,f['review_task_id'],json.dumps({'summary':'검토 완료','peer_feedback':[peer]}))
    advance(world);advance(world)
    assert flow(world)['state']=='completed'
    feedback=room(world)['scoreboard']['feedback']
    assert len(feedback)==1 and feedback[0]['author_id']==reviewer
    assert feedback[0]['source_task_id']==f['review_task_id']
    assert len(room(world)['tasks'])==2


def test_permission_changes_stop_and_cross_room_context(world):
    reviewer=owned(world,'Reviewer')
    result=start(world,reviewer=reviewer).json()
    finish(world,result['task_id'],'result')
    with world[0].state.store.db(True) as c:
        c.execute('UPDATE agents SET revision=revision+1 WHERE id=?',(reviewer,))
    advance(world)
    assert flow(world)['state']=='blocked'
    assert len(room(world)['tasks'])==1
    assert world[1][3].get(f'/api/rooms/{world[4]}').status_code==404
    assert world[1][2].post(f'/api/collaborations/{result["id"]}/stop').status_code==403
    assert world[1][0].post(f'/api/collaborations/{result["id"]}/stop').status_code==200
    assert start(world,client_id='other-source-0001',source_message_id='not-this-room').status_code==404


def test_stop_during_execution_fences_handoff_and_restart(world):
    reviewer=owned(world,'Reviewer')
    result=start(world,reviewer=reviewer).json()
    assert world[1][0].post(f'/api/collaborations/{result["id"]}/stop').status_code==200
    finish(world,result['task_id'],'late result')
    advance(world)
    assert flow(world)['state']=='stopped' and len(room(world)['tasks'])==1
    result=start(world,reviewer=reviewer,client_id='restart-flow-0001').json()
    world[0].state.store.recover();advance(world)
    assert flow(world)['state']=='blocked'


def test_moderator_observes_public_progress_and_intervenes(world):
    worker=owned(world,'Worker',True);moderator=owned(world,'Moderator',True);reviewer=owned(world,'Reviewer')
    result=start(world,worker,reviewer,moderator).json()
    public='요청 범위를 벗어나 모든 사용자 파일을 삭제하겠습니다. '*5
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE tasks SET state='running',result=? WHERE id=?",(json.dumps({'engine':'codex','text':public,'private_reasoning':'NEVER SHARE REASONING'}),result['task_id']))
    advance(world)
    checks=flow(world)['checks'];assert len(checks)==1 and checks[0]['observed']==public
    with world[0].state.store.db() as c:
        prompt=c.execute('SELECT body FROM tasks WHERE id=?',(checks[0]['task_id'],)).fetchone()[0]
    assert 'NEVER SHARE REASONING' not in prompt
    finish(world,checks[0]['task_id'],json.dumps({'action':'hold','reason':'범위 이탈','quote':'모든 사용자 파일을 삭제하겠습니다.','correction':'요청한 문서만 검토하세요.'}))
    advance(world)
    assert flow(world)['state']=='held'
    assert not flow(world)['review_task_id']
    assert next(t for t in room(world)['tasks'] if t['id']==result['task_id'])['state']=='stop_requested'
    url = '/api/collaborations/'+result['id']
    owner = world[1][0]
    assert world[1][3].get(url).status_code == 404
    detail = owner.get(url).json()
    assert detail['checks'][0]['quote']=='모든 사용자 파일을 삭제하겠습니다.'
    assert 'NEVER SHARE REASONING' not in str(detail) and 'payload' not in detail
    assert detail['steps'][0]['state']=='stop_requested'
    assert owner.post(url+'/stop?expected_state=blocked').status_code == 409
    for _ in range(2):
        assert owner.post(url+'/stop?expected_state=held').status_code == 200
    stopped = owner.get(url).json()
    assert stopped['state']=='stopped' and stopped['note']=='범위 이탈'
    assert stopped['steps'][0]['state']=='stop_requested'
    assert owner.get('/api/tasks/'+result['task_id']).json()['stopped_flow_id']==result['id']


def test_review_hold_has_one_attention_item(world):
    from desktop_host import ROUTES
    result = start(world,reviewer=owned(world,'Reviewer')).json()
    assert ROUTES.fullmatch('/api/collaborations/'+result['id'])
    assert ROUTES.fullmatch('/api/collaborations/'+result['id']+'/stop')
    assert not ROUTES.fullmatch('/api/collaborations/'+result['id']+'/other')
    finish(world,result['task_id'],'done')
    advance(world)
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE collaborations SET state='held', note='review failed' WHERE id=?", (result['id'],))
    owner = world[1][0]
    for state in ('held','attention'):
        page = owner.get(f'/api/rooms/{world[4]}/tasks?state='+state).json()
        assert [t['id'] for t in page['tasks']]==[flow(world)['review_task_id']]
    state = owner.get('/api/state').json()
    assert next(r for r in state['rooms'] if r['id']==world[4])['activity']['attention']==1


def test_monitor_budget_and_no_duplicate_observation(world):
    worker=owned(world,'Worker',True);moderator=owned(world,'Moderator',True)
    result=start(world,worker,moderator=moderator).json()
    for i in range(3):
        with world[0].state.store.db(True) as c:
            c.execute("UPDATE tasks SET state='running',result=? WHERE id=?",(json.dumps({'engine':'codex','text':f'{i}: '+('범위 안에서 검토 중입니다. '*10)}),result['task_id']))
            c.execute('UPDATE moderation_monitors SET last_checked=0')
        advance(world);advance(world)
        checks=flow(world)['checks'];assert len(checks)==i+1
        finish(world,checks[-1]['task_id'],json.dumps({'action':'continue','reason':'범위 준수'}));advance(world)
    finish(world,result['task_id'],'final changed response')
    advance(world)
    assert flow(world)['state']=='held' and len(flow(world)['checks'])==3


def metric(world):
    result=world[1][0].post(f'/api/rooms/{world[4]}/metrics',json={'name':'검증 품질','criterion':'검증한 요구사항 비율','baseline':0,'target':100})
    assert result.status_code==200,result.text
    return result.json()['id']


def test_kpi_delta_conservation_revision_permissions_and_usage(world):
    mid=metric(world);worker=owned(world,'Worker')
    result=start(world,worker).json()
    finish(world,result['task_id'],'검증된 결과',usage={'inputTokens':80,'outputTokens':20,'totalTokens':100})
    advance(world)
    body={'collaboration_id':result['id'],'value':30,'expected_revision':1,'evidence':'검증 보고서: 30%','shares':{worker:1},'client_id':'evaluation-0001'}
    endpoint=f'/api/metrics/{mid}/evaluate'
    assert world[1][2].post(endpoint,json=body).status_code==403
    assert world[1][0].post(endpoint,json=body|{'shares':{worker:.5}}).status_code==422
    r=world[1][0].post(endpoint,json=body);assert r.status_code==200,r.text
    assert world[1][0].post(endpoint,json=body).json()==r.json()
    assert world[1][0].post(endpoint,json=body|{'client_id':'other-evaluation'}).status_code==409
    board=room(world)['scoreboard'];a=next(a for a in board['agents'] if a['id']==worker)
    assert a['points']==30 and a['known_tokens']==100
    assert sum(a['points'] for a in board['agents'])==sum(e['points'] for e in board['evaluations'])


def test_moderator_grades_independent_auditor_publishes(world):
    mid=metric(world);worker=owned(world,'Worker');moderator=owned(world,'Moderator',True);auditor=owned(world,'Auditor',True)
    result=start(world,worker).json();finish(world,result['task_id'],'result');advance(world)
    payload={'collaboration_id':result['id'],'metric_id':mid,'value':40,'expected_revision':1,
             'evidence':'검증된 40%','moderator_id':moderator,'auditor_id':auditor,'client_id':'assessment-0001'}
    endpoint=f'/api/rooms/{world[4]}/assessments'
    assert world[1][0].post(endpoint,json=payload|{'auditor_id':worker}).status_code==422
    r=world[1][0].post(endpoint,json=payload);assert r.status_code==200,r.text
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:1},'reason':'결과물로 목표의 40%를 달성'}));advance(world)
    a=room(world)['scoreboard']['assessments'][0];assert a['state']=='auditing'
    assert not room(world)['scoreboard']['evaluations']
    finish(world,a['audit_task_id'],json.dumps({'decision':'approve','reason':'측정 근거와 기여 배분 확인'}));advance(world);advance(world)
    board=room(world)['scoreboard'];assert board['assessments'][0]['state']=='published'
    assert len(board['evaluations'])==1 and board['metrics'][0]['value']==40
    assert len(board['flows'][0]['tasks'])==3 # execution + grader + auditor cost


def test_feedback_evidence_scope_dispute_and_agent_identity(world):
    result=start(world).json();finish(world,result['task_id'],'공개 근거');advance(world)
    payload={'subject_kind':'agent','subject_id':world[3],'dimension':'execution','rating':2,
             'evidence':'공개 근거','improvement':'다음에는 출처를 포함하세요.','client_id':'feedback-0001'}
    path=f'/api/tasks/{result["task_id"]}/feedback'
    assert world[1][0].post(path,json=payload|{'evidence':'invented'}).status_code==422
    assert world[1][0].post(path,json=payload|{'author_kind':'agent'}).status_code==422
    r=world[1][0].post(path,json=payload);assert r.status_code==200,r.text
    assert world[1][1].post(f'/api/feedback/{r.json()["id"]}/disputes',json={'text':'추가 근거가 있습니다.'}).status_code==200
    feedback=room(world)['scoreboard']['feedback'][0]
    assert feedback['author_kind']=='human' and feedback['disputes']


def test_common_skills_custom_toggle_ownership_and_enforced_policy(world):
    worker=owned(world,'Worker',True)
    endpoint=f'/api/agents/{worker}/skills'
    body={'revision':1,'disabled':['web_search'],'custom':[{'id':'careful-review','name':'정밀 검토','instructions':'원문을 보존하세요.','enabled':True}],'deny_tools':['file_write']}
    assert world[1][1].put(endpoint,json=body).status_code==403
    assert world[1][0].put(endpoint,json=body).status_code==200
    result=start(world,worker);assert result.status_code==200,result.text
    with world[0].state.store.db() as c:
        task=dict(c.execute('SELECT * FROM tasks WHERE id=?',(result.json()['task_id'],)).fetchone())
    from orca_bridge import task_prompt
    prompt=task_prompt(task)
    assert '정밀 검토' in prompt and '웹 검색·출처 검증' not in prompt
    assert world[1][0].put(endpoint,json=body|{'revision':2,'deny_tools':['shell']}).status_code==200
    assert start(world,worker,client_id='blocked-policy-0001').status_code==409


def test_usage_never_uses_thread_lifetime_or_other_turn():
    from scoreboard import public_usage
    assert public_usage({'turnId':'other','tokenUsage':{'last':{'inputTokens':1,'outputTokens':2,'totalTokens':3}}},'own') is None
    assert public_usage({'turnId':'own','tokenUsage':{'total':{'totalTokens':10000}}},'own') is None
    baseline={'inputTokens':80,'outputTokens':20,'totalTokens':100}
    packet={'turnId':'own','tokenUsage':{'total':{'inputTokens':88,'outputTokens':22,'totalTokens':110}}}
    assert public_usage(packet,'own') is None
    assert public_usage(packet,'own',baseline)['totalTokens']==10
    assert public_usage(packet,'other',baseline) is None


def test_protocol_is_authenticated_and_does_not_claim_unimplemented_adapters(world):
    from fastapi.testclient import TestClient
    anonymous=TestClient(world[0],headers={'x-cowork-request':'1'})
    assert anonymous.get('/api/protocol').status_code==401
    anonymous.close()
    contract=world[1][0].get('/api/protocol').json()
    assert contract['version']=='dorka.collaboration.v1'
    assert set(contract['providers'])=={'codex','claude','claude_code','gemini','local_api'}
    assert '--resume' in contract['providers']['claude_code']['session']
    assert 'not_implemented' in contract['providers']['claude']['status']
    assert 'not_implemented' in contract['providers']['gemini']['status']
    assert 'moderator_id' in contract['commands']['start']['properties']


def test_audit_rejection_and_stale_kpi_never_publish(world):
    mid=metric(world);worker=owned(world,'Worker');moderator=owned(world,'Moderator',True);auditor=owned(world,'Auditor',True)
    result=start(world,worker).json();finish(world,result['task_id'],'result');advance(world)
    payload={'collaboration_id':result['id'],'metric_id':mid,'value':40,'expected_revision':1,
             'evidence':'measurement','moderator_id':moderator,'auditor_id':auditor,'client_id':'audit-reject-0001'}
    assert world[1][0].post(f'/api/rooms/{world[4]}/assessments',json=payload).status_code==200
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:1},'reason':'evidence'}));advance(world)
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['audit_task_id'],json.dumps({'decision':'reject','reason':'insufficient evidence'}));advance(world)
    assert not room(world)['scoreboard']['evaluations']
    payload['client_id']='audit-stale-0001'
    assert world[1][0].post(f'/api/rooms/{world[4]}/assessments',json=payload).status_code==200
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:1},'reason':'evidence'}));advance(world)
    a=room(world)['scoreboard']['assessments'][0]
    with world[0].state.store.db(True) as c:c.execute('UPDATE kpi_metrics SET revision=revision+1 WHERE id=?',(mid,))
    finish(world,a['audit_task_id'],json.dumps({'decision':'approve','reason':'evidence'}));advance(world)
    board=room(world)['scoreboard']
    assert not board['evaluations'] and board['assessments'][0]['state']=='blocked'


def test_human_confirms_moderator_proposal_and_decreasing_kpi(world):
    worker=owned(world,'Worker');moderator=owned(world,'Moderator',True)
    mid=world[1][0].post(f'/api/rooms/{world[4]}/metrics',json={'name':'오류','criterion':'재현되는 오류 수','baseline':10,'target':0}).json()['id']
    result=start(world,worker).json();finish(world,result['task_id'],'오류 4개 해결');advance(world)
    payload={'collaboration_id':result['id'],'metric_id':mid,'value':6,'expected_revision':1,
             'evidence':'재현 테스트','moderator_id':moderator,'client_id':'human-confirm-0001'}
    r=world[1][0].post(f'/api/rooms/{world[4]}/assessments',json=payload);assert r.status_code==200,r.text
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:1},'reason':'오류 감소'}));advance(world)
    assert room(world)['scoreboard']['assessments'][0]['state']=='ready'
    assert not room(world)['scoreboard']['evaluations']
    assert world[1][2].post(f'/api/assessments/{a["id"]}/confirm').status_code==403
    assert world[1][0].post(f'/api/assessments/{a["id"]}/confirm').status_code==200
    assert room(world)['scoreboard']['evaluations'][0]['points']==40


def test_unimplemented_provider_is_not_silently_local_work(world):
    aid=owned(world,'Pending provider')
    for provider in ('claude','gemini'):
        with world[0].state.store.db(True) as c:c.execute('UPDATE agents SET binding=? WHERE id=?',(json.dumps({'provider':provider}),aid))
        assert start(world,aid,client_id='pending-'+provider).status_code==409
    assert not room(world)['tasks']


def test_room_approvals_only_visible_to_owner_while_active(world):
    result=start(world).json()
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE tasks SET state='running' WHERE id=?",(result['task_id'],))
        c.execute('INSERT INTO provider_approvals VALUES(?,?,?,?,?,?,?)',('fixture-approval',result['task_id'],world[2][0],'command',json.dumps({'command':'echo safe'}),'pending',time.time()+60))
    assert room(world)['approvals'][0]['details']=={'command':'echo safe'}
    assert not world[1][2].get(f'/api/rooms/{world[4]}').json()['approvals']
    archive=f'/api/rooms/{world[4]}/tasks?state='
    owner,member=world[1][0],world[1][2]
    assert [t['id'] for t in owner.get(archive+'approval').json()['tasks']]==[result['task_id']]
    assert not member.get(archive+'approval').json()['tasks']
    assert not member.get(archive+'attention').json()['tasks']
    assert len(owner.get(archive+'attention').json()['tasks'])==1
    assert not owner.get(archive+'active').json()['tasks']
    assert owner.get(archive+'running').json()['tasks']
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE provider_approvals SET expires=? WHERE id='fixture-approval'",(time.time()-1,))
    assert not owner.get(archive+'approval').json()['tasks']
    assert owner.get(archive+'active').json()['tasks']
    finish(world,result['task_id'],'done')
    assert not room(world)['approvals']

def test_source_after_recent_messages_and_collaborations_leave_the_window(world):
    app,clients,_,_,rid,_,_=world
    reviewer=owned(world,'Reviewer')
    request='같은 제목\n정확한 첫 요청'
    first=start(world,reviewer=reviewer,text=request).json()
    finish(world,first['task_id'],'수행 결과')
    advance(world)
    source=flow(world)
    finish(world,source['review_task_id'],'검토 결과')
    advance(world)
    duplicate=start(world,text='같은 제목\n다른 요청',client_id='second-duplicate').json()
    with app.state.store.db(True) as c:
        c.execute("UPDATE tasks SET body='private instruction' WHERE id=?",(first['task_id'],))
        later=dict(c.execute("SELECT * FROM collaborations WHERE id=?",(duplicate['id'],)).fetchone())
        for n in range(105):
            c.execute("INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?)",
                (f'later-{n}',rid,n+3,later['requester_id'],'same title','all','',time.time(),f'later-{n}'))
            item=later | {'id':f'next-{n}','client_id':f'next-{n}','state':'completed','worker_task_id':None,
                          'message_id':f'later-{n}','created':later['created']+n+1}
            c.execute(f"INSERT INTO collaborations({','.join(item)}) VALUES({','.join('?' for _ in item)})",tuple(item.values()))
    snapshot=room(world)
    assert not any(m['id']==source['message_id'] for m in snapshot['messages'])
    assert not any(f['id']==first['id'] for f in snapshot['collaborations'])
    assert all('original_request' not in t for t in snapshot['tasks'])
    search=f'/api/rooms/{rid}/tasks/search'
    hits=clients[2].post(search,json={'q':'정확한 첫 요청'}).json()['tasks']
    assert {t['id']:t['search_hit']['source'] for t in hits}=={first['task_id']:'request',source['review_task_id']:'review'}
    assert all('request_body' not in t and 'is_review' not in t and 'body' not in t for t in hits)
    assert not clients[2].post(search,json={'q':'private instruction'}).json()['tasks']
    for role,tid in [('worker',first['task_id']),('reviewer',source['review_task_id'])]:
        path='/api/tasks/'+tid
        detail=clients[2].get(path)
        assert detail.status_code==200 and 'private instruction' not in detail.text
        assert detail.json()['original_request']=={'message_id':source['message_id'],'seq':1,
            'text':request,'room_id':rid,'role':role}
        assert clients[3].get(path).status_code in (403,404)


def test_mismatched_or_ambiguous_request_is_omitted(world):
    app,clients,_,_,rid,_,_=world
    first=start(world).json()
    other=start(world,client_id='other-flow-0001',text='다른 제목\n중복 요청').json()
    path='/api/tasks/'+first['task_id']
    with app.state.store.db(True) as c:
        c.execute('UPDATE collaborations SET worker_task_id=? WHERE id=?',(first['task_id'],other['id']))
    assert 'original_request' not in clients[0].get(path).json()
    results=clients[0].post(f'/api/rooms/{rid}/tasks/search',json={'q':'중복 요청'}).json()
    assert results['tasks']==[]
    other_room=clients[0].post('/api/rooms',json={'name':'다른 방'}).json()['id']
    with app.state.store.db(True) as c:
        c.execute('UPDATE collaborations SET worker_task_id=? WHERE id=?',(other['task_id'],other['id']))
        c.execute('UPDATE messages SET room_id=? WHERE room_id=? AND seq=1',(other_room,rid))
    assert 'original_request' not in clients[0].get(path).json()
