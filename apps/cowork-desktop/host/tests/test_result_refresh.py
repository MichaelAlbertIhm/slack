"""Result validation on room polling is never a substitute for authorization."""
import json
from test_backend import world,task
from test_collaboration import finish
from test_feedback import rated


def test_unchanged_results_keep_other_metadata_live_and_legacy_readers_complete(world):
    app,clients,users,agent,rid,_,_=world
    tid,rating=rated(world)
    owner=clients[0]
    path=f'/api/rooms/{rid}'
    full=owner.get(path).json()
    digest=full['result_digest']
    assert not full['results_unchanged'] and len(digest)==64
    params={'known_results':digest,'include_messages':'false'}
    assert owner.post('/api/tasks/'+tid+'/feedback',json=rating).is_success
    with app.state.store.db(True) as c:
        c.execute('UPDATE tasks SET title=? WHERE id=?',('제목 바뀜',tid))
    delta=owner.get(path,params=params).json()
    assert delta['results_unchanged'] and delta['result_digest']==digest
    assert delta['tasks'][0]['title']=='제목 바뀜' and delta['tasks'][0]['peer_count']==1
    assert 'result' not in delta['tasks'][0]
    assert delta['scoreboard']['feedback'][0]['evidence']=='재현 완료'
    for fresh in (owner.get(path,params={'include_messages':False}),
                  owner.get(path,params={'known_results':digest}),
                  clients[1].get(path,params=params)):
        assert fresh.is_success
        data=fresh.json()
        assert not data['results_unchanged']
        assert data['tasks'][0]['result']==full['tasks'][0]['result']
    assert clients[3].get(path,params=params).status_code==404
    with app.state.store.db(True) as c:
        c.execute("UPDATE members SET active=0 WHERE participant_id=? AND room_id=?",(users[0],rid))
    assert owner.get(path,params=params).status_code==404


def test_equal_length_swapped_values_and_same_timestamp_invalidate_the_entire_set(world):
    a=task(world,key='result-a-0001').json()['id']
    b=task(world,key='result-b-0001').json()['id']
    finish(world,a,'하나')
    finish(world,b,'둘째')
    get=lambda **params:world[1][0].get(f'/api/rooms/{world[4]}',params={'include_messages':False,**params}).json()
    first=get()
    with world[0].state.store.db(True) as c:
        original={tid:raw for tid,raw in c.execute('SELECT id,result FROM tasks WHERE room_id=?',(world[4],))}
        for i,j in ((a,b),(b,a)):
            c.execute('UPDATE tasks SET result=? WHERE id=?',(original[i],j))
    second=get(known_results=first['result_digest'])
    assert not second['results_unchanged']
    assert {t['id']:t['result']['text'] for t in second['tasks']}=={a:'둘째',b:'하나'}
    assert get(known_results=second['result_digest'])['results_unchanged']
    with world[0].state.store.db(True) as c:
        c.execute('UPDATE tasks SET result=? WHERE id=?',(json.dumps({'engine':'codex','text':'셋째'}),a))
    latest=get(known_results=second['result_digest'])
    assert not latest['results_unchanged']
    assert {t['id']:t['result']['text'] for t in latest['tasks']}[a]=='셋째'

def test_recent_window_includes_older_active_and_blocked_tasks_and_revalidates_on_eviction(world):
    app,clients,_,_,rid,_,_=world
    tid,_=rated(world)
    with app.state.store.db(True) as c:
        c.execute("UPDATE collaborations SET state='blocked' WHERE worker_task_id=?",(tid,))
        template=dict(c.execute('SELECT * FROM tasks WHERE id=?',(tid,)).fetchone())
        for n in range(103):
            key=f'older-window-{n}'
            values=template | {'id':key,'client_id':key,'updated':template['updated']+n+1,
                               'state':'running' if n==0 else 'completed'}
            c.execute('INSERT INTO tasks VALUES ('+','.join('?' for _ in values)+')',list(values.values()))
    get=lambda **params:clients[0].get(f'/api/rooms/{rid}',params={'include_messages':False,**params}).json()
    first=get()
    ids={t['id'] for t in first['tasks']}
    assert len(ids)==102 and {tid,'older-window-0'}<=ids and 'older-window-1' not in ids
    assert get(known_results=first['result_digest'])['results_unchanged']
    with app.state.store.db(True) as c:
        c.execute("UPDATE tasks SET updated=? WHERE id='older-window-1'",(template['updated']+500,))
    second=get(known_results=first['result_digest'])
    assert not second['results_unchanged']
    ids={t['id'] for t in second['tasks']}
    assert {tid,'older-window-0','older-window-1'}<=ids and 'older-window-3' not in ids
