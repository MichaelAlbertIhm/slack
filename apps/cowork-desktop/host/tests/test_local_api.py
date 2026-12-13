"""Real loopback HTTP, isolated SQLite and Windows DPAPI; no user's model server."""
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from test_backend import world, backend
from local_api import protect


@pytest.fixture
def endpoint():
    calls = []
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args): pass
        def do_GET(self):
            calls.append((self.path, self.headers.get('Authorization')))
            if self.path == '/redirect/models':
                self.send_response(302); self.send_header('Location', '/v1/models'); self.end_headers(); return
            self.send_response(200); self.end_headers()
            self.wfile.write(json.dumps({'data':[{'id':'local-small'},{'id':'local-large'}]}).encode())
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            calls.append((self.path, self.headers.get('Authorization'), body))
            if self.headers.get('Authorization') != 'Bearer test-secret':
                self.send_response(401); self.end_headers(); self.wfile.write(b'test-secret'); return
            self.send_response(200); self.end_headers()
            if body.get('stream'):
                packets = [
                    {'choices':[{'delta':{'content':'검토 완료'},'index':0}]},
                    {'choices':[{'delta':{},'finish_reason':'stop','index':0}],
                     'usage':{'prompt_tokens':40,'completion_tokens':5,'total_tokens':45}},
                ]
                for p in packets:
                    self.wfile.write(('data: '+json.dumps(p)+'\n\n').encode()); self.wfile.flush()
                self.wfile.write(b'data: [DONE]\n\n')
            else:
                self.wfile.write(json.dumps({'choices':[{'message':{'content':'OK'}}]}).encode())
    server = ThreadingHTTPServer(('127.0.0.1',0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
    yield f'http://127.0.0.1:{server.server_port}/v1', calls
    server.shutdown(); server.server_close(); thread.join()


def create(world, endpoint, **changes):
    body={'name':'Local','base_url':endpoint[0],'api_key':'test-secret','models':['local-small'],**changes}
    r=world[1][1].post('/api/local-api',json=body)
    assert r.status_code==200,r.text
    return r.json()['id'],body


def checked(client,cid,kind,body=None):
    r=client.post(f'/api/local-api/{cid}/{kind}',json=body)
    assert r.status_code==200,r.text
    for _ in range(200):
        row=next(r for r in client.get('/api/local-api').json()['connections'] if r['id']==cid)
        check=row['check']
        if check and check['id']==r.json()['id'] and check['status']!='running':
            return check
        time.sleep(.01)
    raise AssertionError('check did not settle')


def test_encrypted_owned_persistent_and_discovery(world, endpoint):
    cid,_=create(world,endpoint)
    app,clients,people,*_=world
    for route in ('/api/local-api','/api/state'):
        response=clients[1].get(route)
        assert 'test-secret' not in response.text and '"secret":' not in response.text
    assert clients[0].get('/api/local-api').json()['connections']==[]
    assert clients[0].post(f'/api/local-api/{cid}/models').status_code==403
    assert clients[0].delete(f'/api/local-api/{cid}').status_code==403
    result=checked(clients[1],cid,'models')
    assert result['result']['models']==['local-small','local-large']
    assert endpoint[1][-1][1]=='Bearer test-secret'
    assert clients[1].get('/api/local-api').json()['connections'][0]['models']==['local-small']
    reopened=backend.create_app(app.state.store.path.parent,worker=False)
    row=reopened.state.store.local_api.get(cid,people[1])
    assert row['secret']!='test-secret' and protect(row['secret'],True)=='test-secret'
    assert b'test-secret' not in app.state.store.path.read_bytes()


def test_update_revision_key_preservation_rotation_and_url_boundary(world, endpoint):
    cid,body=create(world,endpoint); client=world[1][1]; path=f'/api/local-api/{cid}'
    update={**body,'api_key':'','revision':1}
    assert client.put(path,json=update).status_code==200
    assert client.put(path,json=update).status_code==409
    assert client.put(path,json={**update,'revision':2,'base_url':endpoint[0]+'/other'}).status_code==409
    assert client.put(path,json={**update,'revision':2,'api_key':'changed'}).status_code==200
    assert protect(world[0].state.store.local_api.get(cid,world[2][1])['secret'],True)=='changed'
    assert client.put(path,json={**update,'revision':3,'clear_key':True}).status_code==200
    assert not world[0].state.store.local_api.get(cid,world[2][1])['secret']


def test_probe_and_actual_task_stream_usage_and_busy_guard(world, endpoint):
    cid,body=create(world,endpoint); app,clients,_,aid,rid,oid,_=world; client=clients[1]
    path=f'/api/local-api/{cid}'
    assert client.post(path+'/test',json={'model':'missing'}).status_code==422
    assert checked(client,cid,'test',{'model':'local-small'})['result']['ok']
    binding={'provider':'local_api','connection_id':cid,'model':'local-small','revision':1}
    assert clients[0].put(f'/api/agents/{aid}/binding',json=binding).status_code==403
    assert client.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    r=client.post(f'/api/rooms/{rid}/tasks',json={'agent_id':aid,'object_id':oid,'title':'Review','text':'Review this text','client_id':'local-stream-test'})
    assert r.status_code==200,r.text
    tid=r.json()['id']
    assert client.put(path,json={**body,'revision':1}).status_code==409
    app.state.store.tick()
    for _ in range(100):
        with app.state.store.db() as c: row=dict(c.execute('SELECT * FROM tasks WHERE id=?',(tid,)).fetchone())
        if row['state']=='completed': break
        time.sleep(.02)
    assert row['state']=='completed',row['result']
    result=json.loads(row['result'])
    assert result['text']=='검토 완료' and result['usage']['totalTokens']==45
    assert 'test-secret' not in row['snapshot']+row['result']
    assert endpoint[1][-1][2]['model']=='local-small'
    assert client.delete(path).status_code==409
    assert client.put(f'/api/agents/{aid}/binding',json={'provider':'','revision':2}).status_code==200
    assert client.delete(path).status_code==200


def test_errors_redirects_and_validation_never_echo_key(world, endpoint):
    cid,body=create(world,endpoint,api_key='wrong')
    client=world[1][1]; path=f'/api/local-api/{cid}'
    r=checked(client,cid,'test',{'model':'local-small'})
    assert r['status']=='failed' and 'test-secret' not in json.dumps(r) and 'wrong' not in json.dumps(r)
    cid,_=create(world,endpoint,base_url=endpoint[0].replace('/v1','/redirect'))
    before=len(endpoint[1]); r=checked(client,cid,'models')
    assert r['status']=='failed' and len(endpoint[1])==before+1
    for url in ('file:///etc/passwd','http://user:secret@localhost/v1','http://localhost/v1?key=test-secret'):
        r=client.post('/api/local-api',json={**body,'base_url':url})
        assert r.status_code==422 and 'test-secret' not in r.text
    r=client.post('/api/local-api',json={**body,'api_key':'test-secret'*1000})
    assert r.status_code==422 and 'test-secret' not in r.text


def test_slow_check_does_not_block_ui_and_fences_config_changes(world,endpoint,monkeypatch):
    cid,body=create(world,endpoint); client=world[1][1]; api=world[0].state.store.local_api
    entered,release=threading.Event(),threading.Event()
    calls=[]
    def slow(*args,**kwargs):
        calls.append(1);entered.set();assert release.wait(5)
        return {'data':[{'id':'old-server-model'}]}
    monkeypatch.setattr(api,'call',slow)
    started=time.monotonic()
    first=client.post(f'/api/local-api/{cid}/models'); assert first.status_code==200
    assert entered.wait(1) and time.monotonic()-started<1
    try:
        again=client.post(f'/api/local-api/{cid}/models')
        assert again.json()['id']==first.json()['id'] and len(calls)==1
        started=time.monotonic();assert client.get('/api/state').status_code==200
        assert time.monotonic()-started<1
        assert client.put(f'/api/local-api/{cid}',json={**body,'revision':1,'api_key':'new-key'}).status_code==200
    finally:
        release.set()
    for _ in range(200):
        row=api.list(world[2][1])[0]
        if row['check']['status']!='running':break
        time.sleep(.01)
    assert row['check']['status']=='obsolete' and not row['check']['current']
    assert row['models']==['local-small'] and 'old-server-model' not in json.dumps(row)


def test_request_model_is_private_one_shot_and_replay_safe(world, endpoint):
    cid,_=create(world,endpoint,models=['local-small','local-large'])
    app,clients,users,aid,rid,*_=world
    client=clients[1]
    binding={'provider':'local_api','connection_id':cid,'model':'local-small','revision':1}
    assert client.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    base=f'/api/rooms/{rid}'
    option=dict(agent_id=aid,agent_revision=2,connection_id=cid,connection_revision=1,model='local-large')
    draft=dict(text='request',mode=True,recipient=aid)
    job=dict(client_id='choose-model',agent_id=aid,text='request')
    rev=0
    for patch,code in [({'agent_revision':1},409),({'connection_revision':2},409),({'model':'unknown'},422),
                       ({'agent_id':'different'},409),({'connection_id':'different'},409),({},200)]:
        selected={**option,**patch}
        res=client.put(base+'/draft',json=dict(owner_id=users[1],revision=rev,content={**draft,'run_model':selected}))
        rev=res.json()['revision']
        assert client.put(base+'/draft',json=dict(owner_id=users[1],revision=rev,content=draft)).status_code==409
        assert client.post(base+'/collaborations',json=job).status_code==409
        payload=dict(**job,draft_revision=rev,run_model=selected)
        res=client.post(base+'/collaborations',json=payload)
        assert res.status_code==code,res.text
    assert 'run_model' not in client.get(base+'/draft').json()['content']
    assert client.post(base+'/collaborations',json=payload).json()==res.json()
    assert client.post(base+'/collaborations',json={**payload,'run_model':{**option,'model':'local-small'}}).status_code==409
    app.state.store.tick()
    for _ in range(100):
        if endpoint[1]: break
        time.sleep(.02)
    assert endpoint[1][-1][2]['model']=='local-large'
    with app.state.store.db() as c:
        assert json.loads(c.execute('SELECT binding FROM agents WHERE id=?',(aid,)).fetchone()[0])['model']=='local-small'
    other=clients[0]
    assert other.put(base+'/draft',json=dict(owner_id=users[0],revision=0,content={**draft,'run_model':option})).status_code==200
    assert other.post(base+'/collaborations',json={**payload,'draft_revision':1}).status_code==403
