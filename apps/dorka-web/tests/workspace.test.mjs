import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Workspace,selectionFromInput,restoreSelection} from '../src/workspace.ts';
import {emptyDraft} from '../src/draft.ts';
import {TabRoom} from '../src/tab-room.ts';
import {ApiError} from '../src/api.ts';
function fixture(){
 const records=new Map();const calls=[];
 const state={me:{id:'alice'},rooms:[{id:'a',name:'A'},{id:'b',name:'B'}],agents:[]};
 const room=id=>({room:{id,name:id},members:['agent','review','mod'].map(id=>({kind:'agent',profile:{id,capability_status:'codex'}})),tasks:[],messages:[],approvals:[],collaborations:[],objects:[]});
 const api={request:async(method,path,body)=>{calls.push({method,path,body:structuredClone(body)});
  if(path==='/api/state')return state;
  const id=path.split('/')[3];
  if(path.endsWith('/draft')){
   if(method==='GET')return structuredClone(records.get(id)??{content:emptyDraft(),revision:0,updated:null});
   const old=records.get(id);if((old?.revision??0)!==body.revision)throw new ApiError(409,'conflict');
   records.set(id,{content:structuredClone(body.content),revision:body.revision+1,updated:1});return {revision:body.revision+1};
  }
  if(method==='GET')return room(id);
  return {id:'receipt'};
 }};
 return {api,records,calls,state,room};
}
test('room switch flushes the original draft and restores per-room text and roles',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.refresh();await w.selectRoom('a');
 w.draft.edit({text:'첫 줄\n둘째 줄  ',recipient:'agent',reviewer:'reviewer',moderator:'moderator'});
 await w.selectRoom('b');assert.equal(f.records.get('a').content.text,'첫 줄\n둘째 줄  ');
 assert.equal(w.draft.content.text,'');await w.selectRoom('a');assert.equal(w.draft.content.moderator,'moderator');
});
test('a draft conflict prevents navigation instead of abandoning unsaved work',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');w.draft.edit({text:'mine'});
 f.records.set('a',{content:{...emptyDraft(),text:'theirs'},revision:1});
 assert.equal(await w.selectRoom('b'),false);assert.equal(w.selected,'a');assert.equal(w.draft.content.text,'mine');
});
test('late send receipt does not clear edits or another room',async()=>{
 const f=fixture();let release;const api={request:async(m,p,b)=>m==='POST'?await new Promise(r=>release=r):f.api.request(m,p,b)};
 const w=new Workspace(api,'alice');await w.selectRoom('a');w.draft.edit({text:'original',mode:false});
 const pending=w.submit();while(!release)await new Promise(r=>setImmediate(r));
 w.draft.edit({text:'new edit'});await w.selectRoom('b');w.draft.edit({text:'other room'});
 release({id:'receipt'});await pending;
 assert.equal(w.drafts.get('a').content.text,'new edit');assert.equal(w.draft.content.text,'other room');
});
test('uncertain retry keeps the first collaboration payload and all orchestration roles',async()=>{
 const f=fixture();let attempts=0;const sent=[];
 const api={request:async(m,p,b)=>{if(m!=='POST')return f.api.request(m,p,b);sent.push(structuredClone(b));if(!attempts++)throw new ApiError(0,'network');return {id:'ok'};}};
 const w=new Workspace(api,'alice');await w.selectRoom('a');w.draft.edit({mode:true,text:'work',recipient:'agent',reviewer:'review',moderator:'mod',source_task:'source'});
 await assert.rejects(w.submit());w.draft.edit({text:'later'});await assert.rejects(w.submit(),/이전 전송/);await assert.rejects(w.submit('old'),/이전 전송/);
 assert.equal(sent.length,1);await w.submit(sent[0].client_id);await assert.rejects(w.submit(sent[0].client_id));assert.equal(sent.length,2);
 assert.deepEqual(sent[0],sent[1]);assert.equal(sent[0].moderator_id,'mod');assert.equal(sent[0].source_task_id,'source');assert.equal(w.draft.content.text,'later');
});
test('an in-flight room refresh cannot replace a newly selected room',async()=>{
 const f=fixture();let release,hold=false;
 const api={request:async(m,p,b)=>hold&&p==='/api/rooms/a'?new Promise(r=>release=r):f.api.request(m,p,b)};
 const w=new Workspace(api,'alice');await w.selectRoom('a');hold=true;
 const pending=w.refresh();while(!release)await new Promise(r=>setImmediate(r));await w.selectRoom('b');release(f.room('a'));await pending;
 assert.equal(w.room.room.id,'b');
});
test('identity mismatch cannot replace workspace state',async()=>{
 const f=fixture();f.state.me.id='bob';const w=new Workspace(f.api,'alice');await assert.rejects(w.refresh(),e=>e.code==='account_changed');assert.equal(w.state,null);
});
test('textarea offsets round-trip Korean, emoji and backwards selection as UTF-8',()=>{
 const value='한글🙂\nnext';const selected=selectionFromInput({value,selectionStart:1,selectionEnd:4,selectionDirection:'backward',scrollTop:24});
 assert.equal(selected.selection_start,3);assert.equal(selected.selection_end,10);
 let restored;const input={setSelectionRange:(...args)=>restored=args,scrollTop:0};restoreSelection(input,{...emptyDraft(),...selected});
 assert.deepEqual(restored,[1,4,'backward']);assert.equal(input.scrollTop,24);
});
test('cached draft notifies the current subscriber after view remount',async()=>{
 const f=fixture();const w=new Workspace(f.api,'alice');await w.selectRoom('a');let updates=0;w.notify=()=>updates++;w.draft.edit({text:'resumed'});assert.equal(updates,1);
});
test('double-clicking room creation does not create a second room',async()=>{
 const f=fixture();let release,calls=0;
 const api={request:async(m,p,b)=>{if(m==='POST'&&p==='/api/rooms'){calls++;return new Promise(r=>release=r);}return f.api.request(m,p,b);}};
 const w=new Workspace(api,'alice');const creating=w.createRoom('one');assert.equal(await w.createRoom('two'),false);release({id:'a'});await creating;assert.equal(calls,1);
});
test('a change while saving cannot silently retarget a send',async()=>{
 for(const change of [{recipient:'mod'},{text:'new text'},{mode:false},{history_chat_id:'other'}]){
  const f=fixture();let release;
  const api={request:async(m,p,b)=>{if(m==='PUT'&&!release)await new Promise(r=>release=r);return f.api.request(m,p,b);}};
  const w=new Workspace(api,'alice');await w.selectRoom('a');w.draft.edit({text:'first',recipient:'agent'});
  const pending=w.submit();w.draft.edit(change);release();
  await assert.rejects(pending,/초안이 바뀌어/);assert.ok(!f.calls.some(c=>c.method==='POST'));
  assert.deepEqual(w.draft.content,f.records.get('a').content);
 }
});
test('room messages retain private task references without forwarding them',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 const refs={history_chat_id:'private',history_version:'pinned',source_message:'original',source_task:'link'};
 w.draft.edit({...refs,text:'ordinary',mode:false,recipient:'agent'});
 await w.submit();const post=f.calls.find(c=>c.method==='POST');
 assert.deepEqual(post.body,{body:'ordinary',target_kind:'agent',target_id:'agent',client_id:post.body.client_id});
 assert.deepEqual(w.draft.content,{...emptyDraft(),...refs,mode:false,recipient:'agent'});
 w.draft.edit({mode:true,text:'task',recipient:'agent'});await w.submit();
 assert.deepEqual(w.draft.content,{...emptyDraft(),recipient:'agent'});
});
test('duplicate roles and departed recipients never reach the send endpoint',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 w.draft.edit({text:'test',recipient:'agent',moderator:'agent'});await assert.rejects(w.submit(),/역할마다/);
 w.draft.edit({mode:false,recipient:'gone'});await assert.rejects(w.submit(),/참여가 끝난/);
 assert.ok(!f.calls.some(c=>c.method==='POST'));
});
test('a draining member may be mentioned but may not receive a task or review',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 w.room.members[1].draining=1;w.draft.edit({text:'work',recipient:'agent',reviewer:'review'});
 await assert.rejects(w.submit(),/수신 중지/);assert.ok(!f.calls.some(c=>c.method==='POST'));
 w.draft.edit({mode:false,recipient:'review'});await w.submit();assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
test('creating a room waits out an older poll and always reads the new room list',async()=>{
 const f=fixture();let release,reads=0;
 const api={request:async(m,p,b)=>{
  if(p==='/api/state'&&++reads===1)return new Promise(r=>release=r);
  if(p==='/api/rooms'&&m==='POST')return {id:'b'};
  return f.api.request(m,p,b);
 }};
 const w=new Workspace(api,'alice'),poll=w.refresh();
 const creating=w.createRoom('two');
 release({...f.state,rooms:[]});await poll;
 assert.ok(await creating);assert.equal(w.selected,'b');assert.equal(reads,2);assert.equal(w.creating,null);
});
test('room creation retries the same intent on lost receipt and only rereads after acceptance',async()=>{
 const f=fixture(),writes=[];let failed=false;
 const api={request:async(m,p,b)=>{
  if(p==='/api/rooms'&&m==='POST'){
   writes.push({...b});if(writes.length===1)throw new ApiError(0,'lost');return {id:'b'};
  }
  if(p==='/api/state'&&!failed){failed=true;throw new ApiError(503,'read failed');}
  return f.api.request(m,p,b);
 }};
 const w=new Workspace(api,'alice');
 await assert.rejects(w.createRoom(' B '),/lost/);
 await assert.rejects(w.createRoom('C'),/생성 결과/);
 await assert.rejects(w.createRoom('B'),/read failed/);
 assert.equal(w.creating.id,'b');assert.equal(writes[0].name,'B');assert.ok(writes[0].client_id);
 assert.ok(await w.createRoom('B'));assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
 assert.equal(w.selected,'b');assert.equal(w.creating,null);
});
test('forbidden room after creation does not open an unrelated room or reuse the intent',async()=>{
 const f=fixture();const w=new Workspace({request:async(m,p,b)=>{
  if(p==='/api/rooms'&&m==='POST')return {id:'b'};
  if(p==='/api/rooms/b')throw new ApiError(403,'access denied');
  return f.api.request(m,p,b);
 }},'alice');
 await w.selectRoom('a');await assert.rejects(w.createRoom('B'),/access denied/);
 assert.equal(w.selected,'a');assert.equal(w.creating,null);assert.equal(w.busy,false);
});
test('role validation after a capability change protects drafts and preserves the second same-name id',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 const [a,b,m]=w.room.members;
 a.profile.name=b.profile.name='한별';m.profile.name='문서 전담';
 w.draft.edit({mode:true,recipient:'review',moderator:'mod',text:'작업'});
 m.profile.capability_status='configured_only';
 await assert.rejects(w.submit(),/모델 연결/);
 const sent=()=>f.calls.filter(t=>t.method==='POST');
 assert.equal(sent().length,0);assert.equal(w.draft.content.text,'작업');
 m.profile.capability_status='local_api';b.draining=true;
 await assert.rejects(w.submit(),/작업 수신 중지/);assert.equal(sent().length,0);
 b.draining=false;await w.submit();
 assert.equal(sent().length,1);assert.equal(sent()[0].body.agent_id,'review');assert.equal(sent()[0].body.moderator_id,'mod');
});
test('concurrent room choices commit only the first and a draft conflict blocks the next',async()=>{
 const f=fixture();
 const w=new Workspace(f.api,'alice');
 await w.selectRoom('a');
 const [first,second]=await Promise.all([w.selectRoom('b'),w.selectRoom('a')]);
 assert.deepEqual([first,second,w.selected],[true,false,'b']);
 w.draft.edit({text:'작업실 B의 초안'});
 f.records.set('b',{revision:1,content:{...emptyDraft(),text:'다른 장치'}});
 assert.equal(await w.selectRoom('a'),false);
 assert.equal(w.selected,'b');
 assert.equal(w.draft.content.text,'작업실 B의 초안');
 assert.ok(w.draft.conflict);
});
function tabFixture(){
 const values=new Map();
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const tab=(owner='alice')=>new TabRoom(owner,()=>storage);
 return {values,tab};
}
const inTab=(f,tab)=>new Workspace(f.api,'alice',()=>{},tab);
test('reload restores the tab room, saved selection and draft without a write',async()=>{
 const f=fixture(),a=tabFixture(),b=tabFixture();
 const first=inTab(f,a.tab());await first.refresh();await first.openInitial();
 const second=inTab(f,b.tab());await second.refresh();await second.selectRoom('b');
 second.draft.edit({text:'개인 초안',selection_start:1,selection_end:3});await second.flushAll();
 assert.deepEqual([...b.values.values()],['b']);assert.equal(b.tab('bob').read(),'');
 f.state.rooms.reverse();f.calls.length=0;
 for(const [session,id] of [[a,'a'],[b,'b']]){
  const w=inTab(f,session.tab());await w.refresh();await w.openInitial();
  assert.equal(w.selected,id);
  if(id==='b'){assert.equal(w.draft.content.text,'개인 초안');assert.equal(w.draft.content.selection_end,3);}
 }
 assert.ok(f.calls.every(c=>c.method==='GET'));
});
test('missing or forbidden membership prompts for a room without jumping on polls',async()=>{
 for(const status of [0,403,404]){
  const f=fixture(),t=tabFixture();t.tab().save('b');
  if(!status)f.state.rooms.pop();
  const orig=f.api.request;
  f.api.request=async(m,p,b)=>{if(status&&p==='/api/rooms/b')throw new ApiError(status,'access denied');return orig(m,p,b);};
  const w=inTab(f,t.tab());
  for(let i=0;i<3;i++){await w.refresh();await w.openInitial();}
  assert.equal(t.tab().read(),'');assert.equal(w.selected,'');assert.equal(w.chooseRoom,true);
  assert.deepEqual(f.calls.filter(c=>c.path==='/api/rooms/a'||!status&&c.path.startsWith('/api/rooms/b')),[]);
  await w.selectRoom('a');assert.equal(w.chooseRoom,false);assert.equal(t.tab().read(),'a');
  f.state.rooms.splice(0,1);await w.refresh();await w.openInitial();
  assert.equal(w.selected,'');assert.equal(t.tab().read(),'');
 }
});
test('failed draft load waits for an explicit retry, preserving the intended room',async()=>{
 const f=fixture(),t=tabFixture();t.tab().save('b');
 let attempts=0;const orig=f.api.request;
 f.api.request=async(m,p,b)=>{if(p==='/api/rooms/b/draft'&&++attempts===1)throw new Error('offline');return orig(m,p,b);};
 const w=inTab(f,t.tab());await w.refresh();await assert.rejects(w.openInitial(),/offline/);
 await w.refresh();await w.openInitial();assert.equal(attempts,1);assert.equal(t.tab().read(),'b');
 assert.equal(w.selected,'');assert.equal(w.restoreError,'offline');
 await w.openInitial(true);assert.equal(w.selected,'b');assert.equal(w.restoreError,'');
});
test('an explicit choice during refresh takes precedence and a conflict keeps the previous room',async()=>{
 const f=fixture(),t=tabFixture();t.tab().save('b');let finish;
 const orig=f.api.request;
 f.api.request=async(m,p,b)=>p==='/api/state'?await new Promise(resolve=>finish=resolve):orig(m,p,b);
 const w=inTab(f,t.tab());const loading=w.refresh();await w.selectRoom('a');finish(f.state);await loading;await w.openInitial();
 assert.equal(w.selected,'a');w.draft.edit({text:'unsaved'});
 f.records.set('a',{content:emptyDraft(),revision:9});
 assert.equal(await w.selectRoom('b'),false);assert.equal(t.tab().read(),'a');
 await assert.rejects(w.logout(),/초안/);assert.equal(t.tab().read(),'a');
 assert.equal(f.calls.some(c=>c.path==='/api/auth/logout'),false);
});
test('logout clears only the successful session and prevents delayed updates',async()=>{
 const f=fixture(),t=tabFixture();const tab=t.tab();t.tab('bob').save('b');const w=inTab(f,tab);
 await w.selectRoom('a');const orig=f.api.request;
 f.api.request=async()=>{throw new Error('offline');};
 await assert.rejects(w.logout(),/offline/);assert.equal(t.tab().read(),'a');
 f.api.request=orig;await w.logout();tab.save('b');assert.equal(t.tab().read(),'');assert.equal(t.tab('bob').read(),'b');
});
test('blocked storage is optional, mismatched identity never selects a remembered room',async()=>{
 const f=fixture();const w=inTab(f,new TabRoom('alice',()=>{throw new Error('blocked');}));
 await w.refresh();await w.openInitial();assert.equal(w.selected,'a');await w.logout();
 const t=tabFixture();t.tab().save('b');const other=inTab(f,t.tab());f.state.me.id='bob';
 await assert.rejects(other.refresh(),e=>e.code==='account_changed');await other.openInitial();assert.equal(other.selected,'');
});
test('retry stays on the initial target even without storage when room order changes',async()=>{
 const f=fixture();let fail=true;const orig=f.api.request;
 f.api.request=async(m,p,b)=>{if(fail&&p==='/api/rooms/a')throw new Error('offline');return orig(m,p,b);};
 const w=inTab(f);await w.refresh();await assert.rejects(w.openInitial(),/offline/);
 fail=false;f.state.rooms.reverse();await w.refresh();await w.openInitial(true);assert.equal(w.selected,'a');
});
test('pre-version history drafts require confirmation before posting',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 w.draft.edit({mode:true,text:'확인 전',recipient:'agent',history_chat_id:'legacy'});
 await assert.rejects(w.submit(),e=>e.code==='history_changed');
 assert.ok(!f.calls.some(c=>c.method==='POST'));assert.equal(w.draft.content.text,'확인 전');
 w.draft.edit({history_version:'checked'});await w.submit();
 assert.equal(f.calls.find(c=>c.method==='POST').body.history_version,'checked');
 assert.ok(!w.draft.content.history_version);
});
test('auto-confirmation only reads a receipt and protects edits made during the read',async()=>{
 for(const mode of [true,false]){
  const f=fixture();let resolve,posted,posts=0;
  const api={request:async(m,p,b)=>{
   if(m==='POST'){posts++;posted=b.client_id;throw new ApiError(503,'lost');}
   if(p.includes('/receipts?'))return new Promise(r=>resolve=r);
   return f.api.request(m,p,b);
  }};
  const w=new Workspace(api,'alice');await w.selectRoom('a');
  w.draft.edit({mode,text:'same',recipient:'agent'});
  const submit=w.submit();while(!resolve)await new Promise(r=>setImmediate(r));
  assert.ok(w.submissions.get('a').request.checking);
  w.draft.edit({text:'later'});await w.selectRoom('b');w.draft.edit({text:'mine'});
  resolve({client_id:posted,owner_id:'alice',room_id:'a',kind:mode?'collaborations':'messages',
    receipt:mode?{id:'flow',task_id:'task',message_id:'msg'}:{id:'msg',seq:1}});
  await submit;
  assert.equal(posts,1);assert.equal(w.submissions.size,0);
  assert.equal(w.drafts.get('a').content.text,'later');assert.equal(w.draft.content.text,'mine');
 }
});
test('manual receipt check never resubmits or clears a draft on a mismatched or missing receipt',async()=>{
 const f=fixture();let posted,posts=0,record;
 const api={request:async(m,p,b)=>{
  if(m==='POST'){posts++;posted=b.client_id;throw new ApiError(0,'lost');}
  if(p.includes('/receipts?'))return record;
  return f.api.request(m,p,b);
 }};
 const w=new Workspace(api,'alice');await w.selectRoom('a');w.draft.edit({mode:false,text:'same'});
 await assert.rejects(w.submit(),/lost/);
 const valid={owner_id:'alice',room_id:'a',client_id:posted,kind:'messages',receipt:{id:'m',seq:2}};
 for(const patch of [{owner_id:'bob'},{room_id:'b'},{kind:'collaborations'},{client_id:'different'},{receipt:null},{receipt:{id:'x',seq:0}}]){
  record={...valid,...patch};
  await assert.rejects(w.submit(posted,true),/접수/);assert.equal(w.draft.content.text,'same');
 }
 record=valid;await w.submit(posted,true);
 assert.equal(w.draft.content.text,'');assert.equal(w.submissions.size,0);assert.equal(posts,1);
});
test('atomic delivery serializes saves and preserves edits but ignores cursor-only changes',async()=>{
 for(const edit of [false,true]){
  const f=fixture();let accept;const puts=[];
  const api={request:async(m,p,b)=>{
   if(p.endsWith('/draft')&&m==='GET')return {...await f.api.request(m,p,b),consume_on_send:true};
   if(m==='PUT')puts.push(b.revision);
   if(m==='POST'){
    assert.equal(b.draft_revision,1);
    f.records.set('a',{content:{...emptyDraft(),recipient:'agent'},revision:2});
    return new Promise(r=>accept=r);
   }
   return f.api.request(m,p,b);
  }};
  const w=new Workspace(api,'alice');await w.selectRoom('a');
  w.draft.edit({text:'first',recipient:'agent'});
  const send=w.submit();while(!accept)await new Promise(r=>setImmediate(r));
  w.draft.edit(edit?{text:'second'}:{selection_start:1,selection_end:1});
  const save=w.draft.flush();await Promise.resolve();assert.deepEqual(puts,[0]);
  accept({id:'accepted'});await Promise.all([save,send]);
  assert.deepEqual(puts,edit?[0,2]:[0]);
  assert.equal(w.draft.content.text,edit?'second':'');
  assert.equal(w.draft.revision,edit?3:2);
  assert.equal(f.records.get('a').content.text,w.draft.content.text);
  assert.ok(!w.draft.dirty&&!w.draft.conflict);
 }
});
test('a stale send cannot overwrite a draft from another tab',async()=>{
 const f=fixture();
 const api={request:async(m,p,b)=>{
   if(m==='GET'&&p.endsWith('/draft'))return {...await f.api.request(m,p,b),consume_on_send:true};
   if(m==='POST'){
    f.records.set('a',{content:{...emptyDraft(),text:'different tab'},revision:2});
    throw new ApiError(409,'충돌','draft_changed');
   }
   return f.api.request(m,p,b);
 }};
 const w=new Workspace(api,'alice');await w.selectRoom('a');
 w.draft.edit({text:'first',recipient:'agent'});
 await assert.rejects(w.submit(),/충돌/);
 assert.equal(w.draft.content.text,'first');assert.ok(w.draft.conflict);
 assert.equal(w.submissions.size,0);assert.equal(await w.draft.flush(),false);
 await w.draft.inspectConflict();assert.equal(w.draft.remote.content.text,'different tab');
});
test('later typing cannot copy an accepted private attachment into the next request',async()=>{
 for(const atomic of [true,false])for(const lost of [true,false]){
  const f=fixture();let accept,client;const posts=[];
  const api={request:async(m,p,b)=>{
   if(p.endsWith('/draft')&&m==='GET')return {...await f.api.request(m,p,b),consume_on_send:atomic};
   if(m==='POST'){
    posts.push(b);
    if(posts.length===1){
     client=b.client_id;
     await new Promise(r=>accept=r);
     if(atomic)f.records.set('a',{content:{...emptyDraft(),recipient:'agent'},revision:2});
     if(lost)throw new ApiError(503,'lost');
    }
    return {id:'accepted'};
   }
   if(p.includes('/receipts?'))return {owner_id:'alice',room_id:'a',kind:'collaborations',client_id:client,
    receipt:{id:'flow',task_id:'task',message_id:'message'}};
   return f.api.request(m,p,b);
  }};
  const w=new Workspace(api,'alice');await w.selectRoom('a');
  w.draft.edit({text:'first',recipient:'agent',history_chat_id:'personal',history_version:'seen'});
  const submitted=w.submit();while(!accept)await new Promise(r=>setImmediate(r));
  w.draft.edit({text:'second',selection_start:4,selection_end:5,recipient:'review'});
  accept();await submitted;
  const restored=new Workspace(api,'alice');await restored.selectRoom('a');
  assert.deepEqual(restored.draft.content,{...emptyDraft(),text:'second',selection_start:4,selection_end:5,recipient:'review'});
  await restored.submit();assert.equal(posts.length,2);
  assert.equal(posts[1].history_chat_id,'');assert.ok(!('history_version' in posts[1]));
 }
});
test('a deliberate new attachment survives consumption even at the same fingerprint',async()=>{
 for(const next of [{history_chat_id:'personal',history_version:'seen'},{history_version:'changed'},{source_task:'other',history_chat_id:''}]){
  const f=fixture();let accept;
  const api={request:async(m,p,b)=>{
    if(m==='POST')return new Promise(r=>accept=r);
    return f.api.request(m,p,b);
  }};
  const w=new Workspace(api,'alice');await w.selectRoom('a');
  const original={text:'first',recipient:'agent',history_chat_id:'personal',history_version:'seen'};
  w.draft.edit(original);
  const submitted=w.submit();while(!accept)await new Promise(r=>setImmediate(r));
  if(next.history_version==='seen')w.draft.edit({history_chat_id:''});
  w.draft.edit(next);
  const expected=structuredClone(w.draft.content);
  accept({id:'ok'});await submitted;
  assert.deepEqual(f.records.get('a').content,expected);
 }
});
const legacy='[가져온 과거 대화 · 실행 재개 아님 · codex]\n[user] sample\n[assistant] answer\n다음 요청: next';
test('older embedded transcripts require a one-time review of the room and exact draft',async()=>{
 for(const mode of [true,false]){
  const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
  w.draft.edit({mode,text:legacy,recipient:'agent'});
  await assert.rejects(w.submit(),/공개 범위/);
  const old=w.reviewPublic();
  assert.equal(old.content.text,legacy);assert.equal(old.room,'a');
  w.draft.edit({recipient:'review'});
  await assert.rejects(w.submit(undefined,false,old),/공개 범위/);
  const other=w.reviewPublic();
  await w.selectRoom('b');w.draft.edit({mode,text:legacy,recipient:'review'});
  await assert.rejects(w.submit(undefined,false,other),/공개 범위/);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
  const accepted=w.reviewPublic();
  await w.submit(undefined,false,accepted);
  const sent=f.calls.filter(c=>c.method==='POST');
  assert.equal(sent.length,1);assert.equal(sent[0].body.client_id,accepted.client);
  assert.equal(sent[0].body[mode?'text':'body'],legacy);
  w.draft.edit({text:legacy});
  await assert.rejects(w.submit(undefined,false,accepted),/공개 범위/);
 }
});
test('retry reviews the outgoing transcript, never a newer draft, lookup is read only',async()=>{
 const f=fixture();let posts=0;
 const api={request:async(m,p,b)=>{
  if(m==='POST'){
   posts++;if(posts===1)throw new ApiError(503,'lost');
   assert.equal(b.text,legacy);return {id:'accepted'};
  }
  if(p.includes('/receipts?'))return {receipt:null};
  return f.api.request(m,p,b);
 }};
 const w=new Workspace(api,'alice');await w.selectRoom('a');
 w.draft.edit({text:legacy,recipient:'agent'});
 const first=w.reviewPublic();
 await assert.rejects(w.submit(undefined,false,first),/lost/);
 w.draft.edit({text:'not part of the retry'});
 await assert.rejects(w.submit(first.client),/공개 범위/);
 await assert.rejects(w.submit(first.client,true),/접수 확인/);assert.equal(posts,1);
 const retry=w.reviewPublic(first.client);
 assert.equal(retry.content.text,legacy);
 await w.submit(first.client,false,retry);
 assert.equal(posts,2);assert.equal(w.draft.content.text,'not part of the retry');
});
test('avoid warning on ordinary role labels, detect legacy footers without a heading',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 w.draft.edit({text:'[user] sample\n[assistant] reply',recipient:'agent'});
 assert.equal(w.reviewPublic(),undefined);
 w.draft.edit({text:legacy.slice(legacy.indexOf('[user]'))});
 assert.ok(w.reviewPublic());
});

test('file delivery requires exact recipient revision and keeps chat messages public-text only',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 const files=[{id:'file',name:'notes.txt',kind:'text',size:40}];
 const agent=w.room.members[0].profile;agent.revision=2;
 w.draft.edit({mode:true,recipient:'agent',files,text:'summarize'});
 await assert.rejects(w.submit(),/공개 범위/);
 const review=w.reviewPublic();agent.revision=3;
 await assert.rejects(w.submit(undefined,false,review),/담당자 연결/);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 w.draft.edit({mode:false,text:'chat'});
 await w.submit();
 assert.deepEqual(w.draft.content.files,files);
 assert.equal(w.reviewPublic(),undefined);
 assert.ok(!JSON.stringify(f.calls.find(c=>c.method==='POST').body).includes('file'));
 w.draft.edit({mode:true,text:'summarize'});
 w.room.members[0].profile.revision=3;
 await w.submit(undefined,false,w.reviewPublic());
 const submitted=f.calls.filter(c=>c.method==='POST').at(-1).body;
 assert.equal(submitted.file_agent_revision,3);
 assert.deepEqual(submitted.file_ids,['file']);assert.ok(!JSON.stringify(submitted).includes('notes.txt'));
 assert.deepEqual(w.draft.content.files,[]);
});

test('a changed worker does not trap an unacknowledged request in a client retry loop',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 const files=[{id:'private',name:'notes.txt',kind:'text',size:40}];
 w.room.members[0].profile.revision=5;
 w.draft.edit({mode:true,recipient:'agent',files,text:'summarize'});
 const send=f.api.request,attempts=[];
 f.api.request=async(method,path,body)=>{
   if(method==='POST'){
     attempts.push(body);
     if(attempts.length===1)throw new ApiError(503,'offline');
     throw new ApiError(409,'changed');
   }
   return send(method,path,body);
 };
 const first=w.reviewPublic();
 await assert.rejects(w.submit(undefined,false,first),/offline/);
 w.room.members[0].profile.revision=6;
 await assert.rejects(w.submit(first.client,false,w.reviewPublic(first.client)),/changed/);
 assert.deepEqual(attempts[0],attempts[1]);assert.equal(w.submissions.size,0);
 assert.deepEqual(w.draft.content.files,files);
});
test('a Codex thread change is confirmed once for the exact draft and never added to normal requests',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.selectRoom('a');
 const run_model={agent_id:'agent',agent_revision:5,connection_id:'c',target_id:'t',model:'test',effort:'high'};
 w.draft.edit({mode:true,recipient:'agent',run_model,text:'go'});
 await assert.rejects(w.submit(),/공개 범위/);
 const old=w.reviewPublic();w.draft.edit({text:'go now'});
 await assert.rejects(w.submit(undefined,false,old),/공개 범위/);
 const reviewed=w.reviewPublic();await w.submit(undefined,false,reviewed);
 assert.equal(w.draft.content.run_model,undefined);
 w.draft.edit({text:'next'});await w.submit();
 const [one,two]=f.calls.filter(c=>c.method==='POST');
 assert.equal(one.body.confirm_thread_change,true);assert.deepEqual(one.body.run_model,run_model);
 assert.ok(!('run_model' in two.body)&&!('confirm_thread_change' in two.body));
});
test('paid reviewer and moderator routes require explicit approval including revisions',async()=>{
 const f=fixture(),w=new Workspace(f.api,'alice');await w.refresh();await w.selectRoom('a');
 w.draft.edit({recipient:'agent',reviewer:'review',moderator:'mod',text:'draft',mode:true});
 const roles=w.room.members.slice(1);
 roles.forEach(({profile},i)=>Object.assign(profile,{owner_id:'alice',revision:i+2,capability_status:'local_api',
    binding:{provider:'local_api',connection_id:'c'+i,model:'m'+i,api_kind:i?'gemini':'anthropic'}}));
 await assert.rejects(w.submit(),/공개 범위/);
 const review=w.reviewPublic();
 assert.deepEqual(review.external.map(r=>r.account),['Claude API','Gemini API']);
 roles[0].profile.revision++;
 await assert.rejects(w.submit(undefined,false,review),/외부 연결/);
 await w.submit(undefined,false,w.reviewPublic());
 const req=f.calls.find(c=>c.method==='POST');
 assert.deepEqual(req.body.external_revisions,{review:3,mod:3});
});
