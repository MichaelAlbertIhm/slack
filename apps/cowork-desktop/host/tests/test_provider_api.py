"""Exercise official endpoint routing without contacting a real provider."""
import json
import time

import pytest
from fastapi import HTTPException

from test_backend import backend,world,task,task_row
from test_local_api import checked
from provider_api import ROOTS,NativeStream,request


def packets(kind):
    if kind=='anthropic':
        return [
            {'type':'message_start','message':{'usage':{'input_tokens':10,'cache_read_input_tokens':5}}},
            {'type':'content_block_delta','delta':{'type':'thinking_delta','thinking':'not-shown'}},
            {'type':'content_block_delta','delta':{'type':'text_delta','text':'확인 완료'}},
            {'type':'message_delta','usage':{'output_tokens':4},'delta':{'stop_reason':'end_turn'}},
            {'type':'message_stop'}]
    return [
        {'candidates':[{'content':{'parts':[{'thought':True,'text':'not-shown'},{'text':'확인 완료'}]}}]},
        {'candidates':[{'finishReason':'STOP'}],
         'usageMetadata':{'promptTokenCount':10,'candidatesTokenCount':4,'thoughtsTokenCount':5,'totalTokenCount':19}}]


@pytest.mark.parametrize('kind',ROOTS)
def test_native_catalog_check_dispatch_and_scope(world,kind,monkeypatch):
    app,clients,users,aid,rid,*_=world
    client=clients[1]
    url=ROOTS[kind]
    body={'api_kind':kind,'name':'Team','base_url':url,'models':['sample'],'api_key':'not-a-real-key'}
    for change in [{'base_url':'https://wrong.invalid/v1'},{'api_key':''},{'models':['../unexpected']}]:
        res=client.post('/api/local-api',json={**body,**change})
        assert res.status_code==422 and 'not-a-real-key' not in res.text
    cid=client.post('/api/local-api',json=body).json()['id']
    path='/api/local-api/'+cid
    older={k:v for k,v in body.items() if k!='api_kind'}
    assert client.put(path,json={**older,'revision':1,'api_key':''}).status_code==409
    assert client.put(path,json={**body,'revision':1,'api_key':''}).status_code==200
    saved=client.get('/api/local-api')
    assert 'not-a-real-key' not in saved.text and saved.json()['connections'][0]['api_kind']==kind
    calls=[]
    class Response:
        status_code=200
        def __init__(self,value):self.value=value
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def iter_content(self,chunk_size):
            raw=self.value
            for i in range(0,len(raw),7):
                yield raw[i:i+7]
    def fake(session,method,where,**kwargs):
        assert not kwargs['allow_redirects'] and not session.trust_env
        assert 'not-a-real-key' not in where
        assert kwargs['headers']['x-api-key' if kind=='anthropic' else 'x-goog-api-key']=='not-a-real-key'
        calls.append((method,where))
        if method=='GET':
            assert where==url+'/models'
            models={'data':[{'id':'sample'}]} if kind=='anthropic' else {'models':[
                {'name':'models/embed','supportedGenerationMethods':['embedContent']},
                {'name':'models/sample','supportedGenerationMethods':['generateContent']}]}
            return Response(json.dumps(models).encode())
        if len(calls)==2:
            assert where==url+('/messages' if kind=='anthropic' else '/models/sample:generateContent')
            data={'stop_reason':'end_turn','content':[{'type':'text','text':'OK'}]} if kind=='anthropic' else {'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'OK'}]}}]}
            return Response(json.dumps(data).encode())
        assert where==url+('/messages' if kind=='anthropic' else '/models/sample:streamGenerateContent?alt=sse')
        assert 'send only this' in json.dumps(kwargs['json'])
        return Response(b''.join(('data: '+json.dumps(item,ensure_ascii=False)+'\n\n').encode() for item in packets(kind)))
    monkeypatch.setattr('requests.Session.request',fake)
    assert checked(client,cid,'models')['result']['models']==['sample']
    assert checked(client,cid,'test',{'model':'sample'})['result']['ok']
    binding=dict(provider='local_api',model='sample',connection_id=cid,revision=1)
    assert client.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    assert task(world,client=0,key='other-client').status_code==403
    assert clients[0].post(f'/api/rooms/{rid}/collaborations',json={
        'text':'ignored','agent_id':aid,'client_id':'attempt-remote'}).status_code==403
    assert task(world,client=1,key='unapproved').status_code==409
    job={'text':'send only this','client_id':'cloud-original','agent_id':aid}
    for extra in [{},{'external_revisions':{aid:1}}]:
        assert client.post(f'/api/rooms/{rid}/collaborations',json={**job,**extra}).status_code==409
    assert len(calls)==2
    job['external_revisions']={aid:2}
    sent=client.post(f'/api/rooms/{rid}/collaborations',json=job)
    assert sent.status_code==200,sent.text
    tid=sent.json()['task_id']
    app.state.store.tick()
    for _ in range(200):
        row=task_row(world,tid)
        if row['state'] not in ('queued','running'):break
        time.sleep(.01)
    assert row['state']=='completed',row
    assert row['result']['text']=='확인 완료'
    assert row['result']['usage']['totalTokens']==19
    assert 'not-a-real-key' not in json.dumps(row)
    assert len(calls)==3


@pytest.mark.parametrize('kind',ROOTS)
def test_native_image_and_nonterminal_data(kind):
    path,body=request(kind,'sample','read',['data:image/png;base64,AA=='])
    raw=json.dumps(body)
    assert 'image/png' in raw and 'AA==' in raw and 'data:image' not in raw
    state=NativeStream(kind)
    result={'text':''}
    for event in packets(kind)[:-1]:
        assert not state.update(event,result)
    assert result['text']=='확인 완료'
    with pytest.raises(HTTPException):
        state.update({'error':{'message':'private'}},result)
    with pytest.raises(HTTPException):
        state.update({'type':'message_delta','delta':{'stop_reason':'max_tokens'},
                      'candidates':[{'finishReason':'MAX_TOKENS'}]},result)

def test_pre_provider_sqlite_preserves_url_models_revision_and_encrypted_secret(tmp_path):
    import sqlite3
    from local_api import protect
    before=backend.create_app(tmp_path,worker=False)
    path=before.state.store.path
    assert path.is_relative_to(tmp_path)
    cipher=protect('test-legacy')
    with sqlite3.connect(path) as c:
        c.execute("INSERT INTO users VALUES('legacy','test','test','','')")
        c.execute("ALTER TABLE local_api_connections DROP COLUMN api_kind")
        c.execute("INSERT INTO local_api_connections VALUES(?,?,?,?,?,?,?,?)",
                  ('test','legacy','local','http://localhost:8080/v1',cipher,'["keep"]',7,123))
    for _ in range(2):
        current=backend.create_app(tmp_path,worker=False)
        row=current.state.store.local_api.get('test','legacy')
        assert row['base_url']=='http://localhost:8080/v1'
        assert row['api_kind']=='openai_compatible' and row['models']=='["keep"]' and row['revision']==7
        assert row['secret']==cipher and protect(row['secret'],True)=='test-legacy'

@pytest.mark.parametrize('kind',ROOTS)
def test_reject_truncated_probe_and_keep_failure_usage(kind):
    from provider_api import answer
    with pytest.raises(ValueError):
        answer(kind,{'content':[{'type':'text','text':'short'}],'stop_reason':'max_tokens',
                     'candidates':[{'finishReason':'MAX_TOKENS','content':{'parts':[{'text':'short'}]}}]})
    stream=NativeStream(kind)
    result={'text':''}
    for item in packets(kind)[:-2]:
        stream.update(item,result)
    with pytest.raises(HTTPException):
        stream.update({'type':'message_delta','delta':{'stop_reason':'max_tokens'},'usage':{'output_tokens':4},
            'candidates':[{'finishReason':'MAX_TOKENS'}],
            'usageMetadata':{'promptTokenCount':10,'candidatesTokenCount':4,'totalTokenCount':19}},result)
    assert not stream.done and result['usage']['totalTokens']==19
