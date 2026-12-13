import json
from test_backend import world,task
from test_collaboration import start,finish,advance,room,owned


def rated(world):
    result=start(world).json()
    tid=result['task_id']
    finish(world,tid,'공개 결과\n재현 완료')
    advance(world)
    return tid,{'subject_kind':'agent','subject_id':world[3],'dimension':'execution','rating':4,
                'evidence':'재현 완료','improvement':'재현 기록 첨부','client_id':'feedback-test-001'}


def test_only_public_sources_are_quotable_including_legacy_and_retries(world):
    tid,body=rated(world)
    path=f'/api/tasks/{tid}/feedback'
    client=world[1][0]
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE tasks SET body=body||'PRIVATE-CONTEXT' WHERE id=?",(tid,))
    before=client.get(path)
    assert 'PRIVATE-CONTEXT' not in before.text
    request=before.json()['request']
    for value in ('PRIVATE-CONTEXT',request+'\n공개 결과'):
        assert client.post(path,json=body|{'evidence':value}).status_code==422
    assert client.post(path,json=body|{'rating':True}).status_code==422
    assert client.post(path,json=body|{'subject_id':'other'}).status_code==422
    fid=client.post(path,json=body).json()['id']
    with world[0].state.store.db(True) as c:
        c.execute("UPDATE peer_feedback SET evidence='PRIVATE-CONTEXT' WHERE id=?",(fid,))
    assert client.post(path,json=body|{'evidence':'PRIVATE-CONTEXT'}).json()['id']==fid
    assert client.post(path,json=body).status_code==409
    assert 'PRIVATE-CONTEXT' not in client.get(path).text
    assert 'PRIVATE-CONTEXT' not in str(room(world)['scoreboard']['feedback'])
    assert client.post(path,json=body|{'client_id':'other-request-001','evidence':request}).status_code==200
    raw=task(world).json()['id']
    assert client.get(f'/api/tasks/{raw}/feedback').json()['request']==''
    assert client.post(f'/api/tasks/{raw}/feedback',json=body|{'client_id':'other-request-008','evidence':'review me'}).status_code==422


def test_task_pagination_and_scoped_dispute_receipts(world):
    tid,body=rated(world)
    path=f'/api/tasks/{tid}/feedback'
    client=world[1][0]
    fid=client.post(path,json=body).json()['id']
    with world[0].state.store.db(True) as c:
        row=dict(c.execute('SELECT * FROM peer_feedback WHERE id=?',(fid,)).fetchone())
        for i in range(100):
            copy=row|{'client_id':str(i),'id':str(i)}
            c.execute('INSERT INTO peer_feedback VALUES('+','.join('?' for _ in copy)+')',list(copy.values()))
    ids=[]
    cursor=''
    for _ in range(7):
        page=client.get(path,params={'before':cursor}).json()
        assert page['total']==101
        ids.extend(item['id'] for item in page['items'])
        cursor=page['next_cursor']
        if not cursor:
            break
    assert len(ids)==len(set(ids))==101
    assert world[1][3].get(path).status_code==404
    assert client.get(path+'?before=missing').status_code==400
    assert len(room(world)['scoreboard']['feedback'])==100
    dispute=f'/api/feedback/{fid}/disputes'
    data={'text':'다른 근거','client_id':'dispute-0001'}
    assert world[1][3].post(dispute,json=data).status_code==404
    posted=world[1][1].post(dispute,json=data)
    assert posted.status_code==200
    assert posted.json()==world[1][1].post(dispute,json=data).json()
    assert world[1][1].post(dispute,json=data|{'text':'다른 문장'}).status_code==409
    assert world[1][1].post('/api/feedback/1/disputes',json=data).status_code==409
    with world[0].state.store.db() as c:
        assert c.execute('SELECT COUNT(*) FROM feedback_disputes').fetchone()[0]==1


def test_agent_review_validates_each_quote_and_preserves_source(world):
    reviewer=owned(world,'Reviewer')
    f=start(world,reviewer=reviewer).json()
    finish(world,f['task_id'],'작업 결과')
    advance(world)
    t=room(world)['collaborations'][0]['review_task_id']
    peer={'subject_kind':'human','subject_id':world[2][0],'dimension':'delegation','rating':3,
          'evidence':'요청 범위를 지켜','improvement':'범위를 명시'}
    finish(world,t,json.dumps({'peer_feedback':[peer,peer|{'evidence':'숨겨진 문장'}]}))
    advance(world)
    advance(world)
    rows=room(world)['scoreboard']['feedback']
    assert len(rows)==1 and rows[0]['source_task_id']==t and rows[0]['author_id']==reviewer
    assert rows[0]['source']=='request'
