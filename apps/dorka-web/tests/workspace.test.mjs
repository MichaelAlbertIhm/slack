import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Workspace,selectionFromInput,restoreSelection} from '../src/workspace.ts';
import {emptyDraft} from '../src/draft.ts';
import {ApiError} from '../src/api.ts';
function fixture(){
 const records=new Map();const calls=[];
 const state={me:{id:'alice'},rooms:[{id:'a',name:'A'},{id:'b',name:'B'}],agents:[]};
 const room=id=>({room:{id,name:id},members:[],tasks:[],messages:[],approvals:[],collaborations:[],objects:[]});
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
 await assert.rejects(w.submit());w.draft.edit({text:'later'});await w.submit();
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
