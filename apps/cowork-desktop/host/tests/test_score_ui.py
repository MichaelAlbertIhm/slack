from concurrent.futures import ThreadPoolExecutor
import json
from test_backend import world, task


def test_goal_owner_retry_body_and_room_boundaries(world):
    app, clients, _, aid, rid, *_=world
    endpoint=f'/api/rooms/{rid}/metrics'
    other=clients[0].post('/api/rooms',json={'name':'Other','agents':[aid]}).json()['id']
    body={'name':'결함 수','criterion':'재현 가능한 결함','unit':'건','target':0,'baseline':45,'client_id':'metric-0001'}
    assert clients[1].post(endpoint,json=body).status_code==403
    assert clients[0].post(endpoint,json=body|{'baseline':0}).status_code==422
    def send(_):
        return clients[0].post(endpoint,json=body).json()['id']
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert len(set(pool.map(send,range(2))))==1
    assert clients[0].post(endpoint,json=body|{'name':'다른 이름'}).status_code==409
    assert clients[0].post(f'/api/rooms/{other}/metrics',json=body).status_code==409
    room=clients[2].get(f'/api/rooms/{rid}').json()
    assert len(room['scoreboard']['metrics'])==1 and 'metric-0001' not in str(room['scoreboard'])
    with app.state.store.db() as c:
        assert '재현 가능한 결함' in app.state.store.scoreboard.brief(c,rid)


def test_measured_zero_is_separate_from_missing_usage(world):
    app, clients, _, aid, rid, *_=world
    for i,usage in enumerate([{'totalTokens':0},None,{'totalTokens':-1},{'totalTokens':True}]):
        tid=task(world,key=f'token-case-{i}').json()['id']
        with app.state.store.db(True) as c:
            c.execute("UPDATE tasks SET state='completed',result=? WHERE id=?",(json.dumps({'engine':'codex','usage':usage}),tid))
    with app.state.store.db() as c:
        row=app.state.store.scoreboard.board(c,rid)['agents'][0]
    assert row['known_tokens']==0 and row['known_usage_tasks']==1 and row['unknown_usage_tasks']==3
