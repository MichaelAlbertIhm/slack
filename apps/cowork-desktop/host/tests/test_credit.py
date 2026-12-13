import json
from test_backend import world
from test_collaboration import owned, metric, room, start, finish, advance


def proposal(world,audit=False):
    app,clients,_,_,rid,*_=world
    worker=owned(world,'작업자')
    grader=owned(world,'평가자',True)
    auditor=owned(world,'오디터',True) if audit else ''
    mid=metric(world)
    f=start(world,worker).json()
    finish(world,f['task_id'],'검증 결과')
    advance(world)
    payload={'metric_id':mid,'collaboration_id':f['id'],'value':50,'expected_revision':1,'evidence':'근'*3000,
             'moderator_id':grader,'auditor_id':auditor,'client_id':'credit-test-001'}
    r=clients[0].post(f'/api/rooms/{rid}/assessments',json=payload)
    assert r.status_code==200
    a=room(world)['scoreboard']['assessments'][0]
    finish(world,a['grade_task_id'],json.dumps({'decision':'propose','shares':{worker:1},'reason':'제'*3000}))
    advance(world)
    return room(world)['scoreboard']['assessments'][0],payload,worker


def test_long_reasons_retained_once_and_published_cannot_be_graded_again(world):
    a,p,_=proposal(world,True)
    assert a['state']=='auditing'
    finish(world,a['audit_task_id'],json.dumps({'decision':'approve','reason':'감'*3000}))
    advance(world)
    b=room(world)['scoreboard']
    assert b['assessments'][0]['state']=='published'
    e=b['evaluations'][0]
    assert e['evidence']=='근'*3000
    assert e['publication']['moderator_reason']=='제'*3000
    assert e['publication']['audit_reason']=='감'*3000
    path=f'/api/rooms/{world[4]}/assessments'
    assert world[1][0].post(path,json=p).json()['id']==a['id']
    assert world[1][0].post(path,json=p|{'expected_revision':2,'client_id':'credit-test-002'}).status_code==409
    assert len(room(world)['scoreboard']['assessments'])==1


def test_expiry_committed_and_replacement_allowed(world):
    a,p,_=proposal(world)
    with world[0].state.store.db(True) as c:
        c.execute('UPDATE kpi_metrics SET revision=2')
    assert world[1][0].post(f"/api/assessments/{a['id']}/confirm").status_code==409
    assert room(world)['scoreboard']['assessments'][0]['state']=='expired'
    assert world[1][0].post(f'/api/rooms/{world[4]}/assessments',json=p|{'expected_revision':2,'client_id':'credit-test-002'}).status_code==200


def test_owner_may_decline_an_unpublished_proposal_before_manual_allocation(world):
    a,p,worker=proposal(world)
    path=f"/api/assessments/{a['id']}"
    vote={k:p[k] for k in ('collaboration_id','value','expected_revision','evidence','client_id')}
    vote['shares']={worker:1}
    def direct():
        return world[1][0].post(f"/api/metrics/{p['metric_id']}/evaluate",json=vote)
    assert direct().status_code==409
    assert world[1][1].post(path+'/dismiss').status_code==403
    assert world[1][0].post(path+'/dismiss').status_code==200
    assert world[1][0].post(path+'/dismiss').status_code==200
    assert world[1][0].post(path+'/confirm').status_code==409
    assert direct().status_code==200
    assert room(world)['scoreboard']['assessments'][0]['state']=='dismissed'


def test_audit_binding_is_rechecked_at_approval(world):
    a,p,_=proposal(world,True)
    with world[0].state.store.db(True) as c:
        c.execute('UPDATE agents SET revision=revision+1 WHERE id=?',(p['auditor_id'],))
    finish(world,a['audit_task_id'],json.dumps({'decision':'approve','reason':'검증 완료'}))
    advance(world)
    b=room(world)['scoreboard']
    assert b['assessments'][0]['state']=='blocked' and not b['evaluations']
