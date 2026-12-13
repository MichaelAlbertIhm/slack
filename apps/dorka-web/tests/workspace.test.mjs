import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Workspace,selectionFromInput,restoreSelection} from '../src/workspace.ts';
import {emptyDraft} from '../src/draft.ts';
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
 const refs={history_chat_id:'private',source_message:'original',source_task:'link'};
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
