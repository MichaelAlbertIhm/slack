from concurrent.futures import ThreadPoolExecutor
from test_backend import world, task
from orca_bridge import task_prompt


def skill_profile(client, aid):
    return next(a for a in client.get('/api/state').json()['agents'] if a['id']==aid)


def test_instruction_edits_preserve_omitted_denials_and_hide_custom_config(world):
    app, clients, _, aid, rid, *_ = world
    owner, other = clients[1], clients[0]
    path = f'/api/agents/{aid}/skills'
    custom = [{'id':'review_facts','name':'개별 지침','instructions':'검증용 문구 9c31'}]
    assert owner.put(path,json={'revision':1,'custom':custom,'deny_tools':['shell']}).status_code==200
    assert other.put(path,json={'revision':2,'disabled':['review']}).status_code==403
    assert owner.put(path,json={'revision':2,'custom':custom,'disabled':['shell']}).status_code==200
    config = skill_profile(owner,aid)['skill_config']
    assert config['deny_tools']==['shell'] and config['disabled']==['shell']
    assert 'skill_config' not in skill_profile(other,aid)
    room = other.get(f'/api/rooms/{rid}').json()
    assert 'skill_config' not in next(m['profile'] for m in room['members'] if m['participant_id']==aid)
    assert task(world).status_code==409
    assert owner.put(path,json={'revision':3,'custom':custom,'deny_tools':[]}).status_code==200
    queued = task(world).json()['id']
    assert skill_profile(owner,aid)['skill_config']['deny_tools']==[]
    for endpoint in (f'/api/rooms/{rid}', f'/api/tasks/{queued}', f'/api/rooms/{rid}/tasks'):
        response = clients[2].get(endpoint)
        assert response.status_code==200
        assert 'snapshot' not in response.text and '9c31' not in response.text


def test_racing_edits_apply_to_new_requests_only(world):
    app, clients, _, aid, rid, *_ = world
    path = f'/api/agents/{aid}/skills'
    first = task(world).json()['id']
    def update(name):
        return clients[1].put(path,json={'revision':1,'custom':[
            {'id':'facts','name':name,'instructions':'도표 근거 표시'},
            {'id':'omit','name':'비활성화','instructions':'사용하지 않는 지침','enabled':False}
        ],'disabled':['file_write']}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(update,['첫째','둘째']))==[200,409]
    second = task(world,key='task-0002').json()['id']
    with app.state.store.db() as c:
        def prompt(tid):
            return task_prompt(c.execute('SELECT * FROM tasks WHERE id=?',(tid,)).fetchone())
        old,new = prompt(first),prompt(second)
    assert '도표 근거 표시' not in old and '파일 쓰기·수정' in old
    assert '도표 근거 표시' in new and '파일 쓰기·수정' not in new and '사용하지 않는 지침' not in new
