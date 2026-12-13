"""Real decoder and DB, fake Codex RPC and real loopback HTTP test double."""
import base64
import io
import json
import time
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

from test_backend import world, task_row
from test_local_api import endpoint, create
from test_connections import FreshRPC


def pdf(pages=1,text=True,password=''):
    doc=PdfWriter()
    for _ in range(pages):
        page=doc.add_blank_page(200,200)
        if text:
            font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),
                                   NameObject('/BaseFont'):NameObject('/Helvetica')})
            page['/Resources'][NameObject('/Font')]=DictionaryObject({NameObject('/F'):font})
            stream=DecodedStreamObject()
            stream.set_data(b'BT /F 12 Tf 20 100 Td (confidential-example-371) Tj ET')
            page[NameObject('/Contents')]=stream
    if password:
        doc.encrypt(password)
    out=io.BytesIO()
    doc.write(out)
    return out.getvalue()


def picture():
    out=io.BytesIO()
    Image.new('RGB',(3,4),'blue').save(out,format='PNG')
    return out.getvalue()+b'no-extra-data'


def send(client,room,name,data):
    return client.post(room+'/files',json={'name':name,'data':base64.b64encode(data).decode()})


def test_reject_before_delivery_and_scope(world):
    app,clients,users,aid,rid,*_=world
    client=clients[1]
    room=f'/api/rooms/{rid}'
    for name,data in [('empty.md',b''),('../x.txt',b'a'),('.env',b'abc'),('fake.txt',b'\0a'),
                      ('a.rs',b'a'*12001),('a.png',b'bad'),('a.jpg',picture()),('a.pdf',b'%PDF-fake'),
                      ('a.pdf',pdf(21)),('a.pdf',pdf(text=False)),('a.pdf',pdf(password='test')),
                      ('big.txt',b'a'*(2*1024*1024+1))]:
        res=send(client,room,name,data)
        assert res.status_code==422,(name,res.text[:200])
    f=send(client,room,'private.py',b'# private example').json()
    path=room+'/files/'+f['id']
    other=client.post('/api/rooms',json={'name':'Another'}).json()['id']
    assert client.get('/api/rooms/'+other+'/files/'+f['id']).status_code==404
    assert clients[0].get(path).status_code==404
    assert client.get(path).json()=={'content':'# private example'}
    d={'mode':True,'recipient':aid,'text':'hello','files':[f]}
    def save(who,rev,draft):
        return clients[who].put(room+'/draft',json=dict(owner_id=users[who],revision=rev,content=draft))
    assert save(0,0,d).status_code==404
    assert save(1,0,{**d,'files':[f,f]}).status_code==422
    assert save(1,0,d).status_code==200
    assert save(1,1,{'mode':True}).status_code==409
    assert client.delete(path).status_code==200 and client.get(path).status_code==200
    assert client.post(room+'/collaborations',json={'text':'hello','agent_id':aid,'draft_revision':1,
        'client_id':'refuse-none','file_ids':[f['id']],'file_agent_revision':1}).status_code==403
    assert save(1,1,{**d,'files':[]}).status_code==200
    assert client.get(path).status_code==404


def enqueue(world,refs,run=None):
    app,clients,users,aid,rid,*_=world
    room=f'/api/rooms/{rid}'
    client=clients[1]
    content={'mode':True,'text':'summary','recipient':aid,'files':refs,'run_model':run}
    assert client.put(room+'/draft',json=dict(revision=0,content=content,owner_id=users[1])).status_code==200
    job={'client_id':'send-files','agent_id':aid,'text':'summary','run_model':run,
         'draft_revision':1,'file_ids':[f['id'] for f in refs],'file_agent_revision':2}
    for patch in [{'file_ids':['wrong']},{'file_agent_revision':1},{'file_ids':None},{'draft_revision':None}]:
        res=client.post(room+'/collaborations',json={**job,**patch})
        assert res.status_code==409,res.text
    assert client.get(room+'/draft').json()['content']['files']==refs
    res=client.post(room+'/collaborations',json=job)
    assert res.status_code==200,res.text
    assert client.post(room+'/collaborations',json=job).json()==res.json()
    assert not client.get(room+'/draft').json()['content'].get('files')
    assert client.get(room+'/files/'+refs[0]['id']).status_code==404
    for path in [room,'/api/collaborations/'+res.json()['id']]:
        response=clients[0].get(path)
        assert response.status_code==200
        assert all(x not in response.text for x in ['confidential-example-371',refs[0]['name'],refs[0]['id']])
    tid=res.json()['task_id']
    with app.state.store.db() as c:
        row=c.execute('SELECT body, snapshot FROM tasks WHERE id=?',(tid,)).fetchone()
        assert 'confidential-example-371' not in str(tuple(row))
        assert 'confidential-example-371' not in c.execute('SELECT context_text FROM collaborations').fetchone()[0]
    return tid


def finish(world,tid):
    store=world[0].state.store
    store.tick()
    for _ in range(200):
        row=task_row(world,tid)
        if row['state'] not in ('queued','running'): break
        time.sleep(.02)
    assert row['state']=='completed',row['result']
    with store.db() as c:
        assert not c.execute('SELECT 1 FROM task_files').fetchone()


def test_local_files_and_model(world,endpoint):
    app,clients,users,aid,rid,*_=world
    client=clients[1]
    room=f'/api/rooms/{rid}'
    cid,_=create(world,endpoint,models=['local-small','local-large'])
    binding=dict(provider='local_api',connection_id=cid,revision=1,model='local-small')
    assert client.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    refs=[send(client,room,'review.pdf',pdf()).json(),send(client,room,'image.png',picture()).json()]
    assert 'confidential-example-371' in client.get(room+'/files/'+refs[0]['id']).json()['content']
    run=dict(agent_id=aid,agent_revision=2,connection_id=cid,connection_revision=1,model='local-large')
    tid=enqueue(world,refs,run)
    finish(world,tid)
    own=client.get('/api/tasks/'+tid).json()
    assert own.get('requested_model')=='local-large' and own.get('input_file_count')==2
    assert own['file_kinds']==['pdf','image/png']
    assert own['input_route']=={'service':'openai_compatible','account':'Local'}
    assert 'file_kinds' not in next(t for t in client.get(room).json()['tasks'] if t['id']==tid)
    other=clients[0].get('/api/tasks/'+tid).json()
    assert 'file_kinds' not in other and 'input_route' not in other
    assert 'input_file_count' not in other and 'requested_model' not in other
    payload=endpoint[1][-1][2]
    assert payload['model']=='local-large'
    text,image=payload['messages'][0]['content']
    assert 'confidential-example-371' in text['text']
    assert image['image_url']['url'].startswith('data:image/png;base64,')
    assert b'no-extra-data' not in base64.b64decode(image['image_url']['url'].split(',')[1])


def test_codex_input_and_terminal_cleanup(world,tmp_path):
    class Capture(FreshRPC):
        def request(self,method,params):
            if method=='turn/start': self.sent=params['input']
            return super().request(method,params)
    app,clients,users,aid,rid,*_=world
    store=app.state.store
    store.connections.factory=Capture
    client=clients[1]
    cid=client.post('/api/connections',json={'name':'Fixture','mode':'isolated','cwd':str(tmp_path)}).json()['id']
    target=client.post(f'/api/connections/{cid}/targets').json()['id']
    binding=dict(provider='codex',connection_id=cid,target_id=target,revision=1)
    assert client.put(f'/api/agents/{aid}/binding',json=binding).status_code==200
    room=f'/api/rooms/{rid}'
    refs=[send(client,room,'plan.md',b'confidential-example-371').json(),send(client,room,'photo.png',picture()).json()]
    tid=enqueue(world,refs)
    finish(world,tid)
    info=client.get('/api/tasks/'+tid).json()
    assert info['input_route']==dict(service='codex',thread='Dorka 새 대화',account='Fixture')
    assert info['file_kinds']==['text','image/png']
    assert 'input_route' not in clients[0].get('/api/tasks/'+tid).json()
    text,image=store.connections.runtimes[cid].sent
    assert 'confidential-example-371' in text['text']
    assert image['type']=='image' and image['url'].startswith('data:image/png;base64,')

def test_membership_loss_revokes_file_without_destroying_text(world):
    app,clients,users,aid,rid,*_=world
    room=f'/api/rooms/{rid}'
    owner=users[1]
    f=send(clients[1],room,'notes.md',b'notes').json()
    content={'mode':True,'recipient':aid,'text':'keep this','files':[f]}
    assert clients[1].put(room+'/draft',json=dict(owner_id=owner,revision=0,content=content)).status_code==200
    assert clients[0].delete(room+'/members/human/'+owner).status_code==200
    with app.state.store.db() as c:
        assert not c.execute('SELECT 1 FROM task_files').fetchone()
        saved=app.state.store.drafts.read(c,rid,owner)
        assert saved['revision']==2 and saved['content']['text']=='keep this' and not saved['content'].get('files')

def test_chat_consumes_only_public_text_and_preserves_worker_route(world):
    _,clients,users,aid,rid,*_=world
    client=clients[1]
    room=f'/api/rooms/{rid}'
    path=room+'/draft'
    assert client.get(path).json()['mode_recipients']
    f=send(client,room,'private.md',b'only for the worker').json()
    route={'agent_id':aid,'agent_revision':1,'connection_id':'a','connection_revision':1,'model':'large'}
    d={'mode':False,'recipient':'','text':'hello','inactive_recipient':aid,
       'files_for':aid,'files':[f],'run_model':route}
    def save(version,content):
        return client.put(path,json={'owner_id':users[1],'revision':version,'content':content})
    assert save(0,d).status_code==200
    post={'client_id':'chat-with-files','draft_revision':1,'body':'hello','target_kind':'all','target_id':''}
    assert client.post(room+'/messages',json=post).status_code==200
    saved=client.get(path).json()['content']
    assert not saved['text'] and not saved['recipient'] and saved['inactive_recipient']==aid
    assert saved['files']==[f] and saved['files_for']==aid and saved['run_model']==route
    assert client.get(room+'/files/'+f['id']).json()['content']=='only for the worker'
    assert 'private.md' not in clients[0].get(room).text
    old={k:v for k,v in d.items() if k not in ('inactive_recipient','files_for')}
    assert save(2,{**old,'mode':True}).status_code==409
    assert save(2,old).status_code==200
    assert client.get(path).json()['content']['inactive_recipient']==aid
    assert save(3,{**d,'files':[],'inactive_recipient':'','run_model':None}).status_code==200
    cleared=client.get(path).json()['content']
    assert 'files_for' not in cleared and not cleared.get('inactive_recipient')
