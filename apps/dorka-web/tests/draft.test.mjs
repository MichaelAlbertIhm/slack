import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DraftSession,Submission,emptyDraft} from '../src/draft.ts';
import {ApiError} from '../src/api.ts';
const record=()=>({content:emptyDraft(),revision:0,updated:null});
test('an edit during an outstanding save is saved at the next revision',async()=>{
  let release;const calls=[];
  const api={request:async(method,path,body)=>{
    if(method==='GET')return record();calls.push(structuredClone(body));
    if(calls.length===1)await new Promise(r=>release=r);
    return {revision:calls.length};
  }};
  const draft=new DraftSession(api,'alice','room');await draft.load();draft.edit({text:'first'});
  const pending=draft.flush();draft.edit({text:'first\nsecond  '});release();
  assert.equal(await pending,true);assert.equal(calls.length,2);
  assert.equal(calls[1].revision,1);assert.equal(calls[1].content.text,'first\nsecond  ');
  assert.equal(calls[1].owner_id,'alice');assert.equal(draft.dirty,false);
});
test('conflicts preserve local text and require an explicit resolution',async()=>{
  let current=record();let reject=true;
  const api={request:async(method,path,body)=>{
    if(method==='GET')return structuredClone(current);
    if(reject)throw new ApiError(409,'Changed in another tab');
    assert.equal(body.revision,3);return {revision:4};
  }};
  const draft=new DraftSession(api,'alice','room');await draft.load();draft.edit({text:'local'});
  assert.equal(await draft.flush(),false);assert.equal(draft.content.text,'local');
  current={...record(),revision:3,content:{...emptyDraft(),text:'remote'}};
  await draft.inspectConflict();assert.equal(draft.content.text,'local');
  reject=false;assert.equal(await draft.keepLocal(),true);assert.equal(draft.revision,4);
});
test('account change is not offered as an overwritable draft conflict',async()=>{
  const api={request:async(method)=>{if(method==='GET')return record();throw new ApiError(409,'Account changed','account_changed');}};
  const draft=new DraftSession(api,'alice','room');await draft.load();draft.edit({text:'private'});
  assert.equal(await draft.flush(),false);assert.equal(draft.conflict,false);
  assert.equal(draft.content.text,'private');assert.equal(draft.dirty,true);
});
test('an uncertain send reuses its id and original payload',async()=>{
  const submission=new Submission();const calls=[];
  const api={request:async(method,path,body)=>{calls.push(body);if(calls.length===1)throw new ApiError(0,'network');return {id:'receipt'};}};
  submission.begin('POST','/api/rooms/r/messages',{body:'original'},'same-client-id');
  await assert.rejects(submission.send(api));
  assert.throws(()=>submission.begin('POST','/other',{body:'different'},'new-id'));
  assert.deepEqual(await submission.send(api),{id:'receipt'});assert.deepEqual(calls[0],calls[1]);
  assert.equal(submission.pending,null);
});
test('mention and assignee are independent within one room and reset on remote replacement',async()=>{
  const api={request:async()=>record()};
  const draft=new DraftSession(api,'alice','room');await draft.load();
  draft.edit({recipient:'worker'});draft.edit({mode:false});assert.equal(draft.content.recipient,'');
  draft.edit({recipient:'mentioned'});draft.edit({mode:true});assert.equal(draft.content.recipient,'worker');
  draft.edit({mode:false});assert.equal(draft.content.recipient,'mentioned');
  draft.edit({mode:true,recipient:'chosen'});assert.equal(draft.content.recipient,'chosen');
  await draft.inspectConflict();draft.useRemote();draft.edit({mode:false});assert.equal(draft.content.recipient,'');
});
test('one-shot model follows its worker, survives chat, clears on acceptance or reassignment',async()=>{
  const calls=[];
  const draft=new DraftSession({request:async(method,path,body)=>{
    if(method==='GET')return {...record(),request_options:true,consume_on_send:true};
    calls.push(body.content);return {revision:calls.length};
  }},'alice','room');
  await draft.load();
  const run_model={agent_id:'a',agent_revision:2,connection_id:'c',connection_revision:1,model:'plus'};
  draft.edit({mode:true,text:'draft',recipient:'a',run_model});
  draft.edit({mode:false});draft.edit({recipient:'b'});draft.edit({mode:true});
  await draft.flush();assert.deepEqual(calls[0].run_model,run_model);
  const sent=draft.content,at=draft.generation;
  draft.edit({text:'next'});draft.consumed(1,sent,at);
  assert.equal(draft.content.text,'next');assert.equal(draft.content.run_model,undefined);
  draft.edit({run_model});draft.edit({recipient:'c'});await draft.flush();
  assert.equal(calls.at(-1).run_model,null);
  draft.edit({recipient:'a',run_model});const second=draft.content,gen=draft.generation;
  draft.edit({run_model});draft.consumed(undefined,second,gen);
  assert.deepEqual(draft.content.run_model,run_model);
});
test('a late receipt removes only claimed file IDs even if a concurrent save conflicted',async()=>{
 const draft=new DraftSession({request:async()=>record()},'alice','a');
 await draft.load();
 draft.edit({mode:true,files:[{id:'sent'}],text:'original'});
 const sent=draft.content,when=draft.generation;
 draft.edit({text:'later',files:[{id:'sent'},{id:'next'}]});draft.conflict=true;
 draft.consumed(1,sent,when);
 assert.deepEqual(draft.content.files,[{id:'next'}]);
 assert.equal(draft.content.text,'later');assert.equal(draft.conflict,true);
});
test('reopening a public draft restores the private worker and preserves the original file recipient on reassignment',async()=>{
 let state={...record(),mode_recipients:true,request_options:true,task_files:true};
 const api={request:async(method,path,body)=>{
   if(method==='GET')return structuredClone(state);
   state={...state,revision:state.revision+1,content:structuredClone(body.content)};
   return {revision:state.revision};
 }};
 const file={id:'doc',kind:'text',size:45,name:'private.txt'};
 const run_model={agent_id:'worker',agent_revision:1,connection_id:'local',connection_revision:2,model:'big'};
 const a=new DraftSession(api,'me','room');
 await a.load();a.edit({mode:true,recipient:'worker',run_model,files:[file]});
 a.edit({mode:false,recipient:'mentioned',text:'chat'});
 await a.flush();
 assert.equal(state.content.inactive_recipient,'worker');
 const b=new DraftSession(api,'me','room');await b.load();
 b.consumed(b.revision,b.content,b.generation);
 b.edit({mode:true});
 assert.equal(b.content.recipient,'worker');assert.deepEqual(b.content.run_model,run_model);
 assert.equal(b.content.inactive_recipient,'mentioned');assert.deepEqual(b.content.files,[file]);
 b.edit({recipient:'reassigned'});
 assert.equal(b.content.files_for,'worker');assert.equal(b.content.run_model,undefined);
 await b.inspectConflict();b.useRemote();b.edit({mode:true});
 assert.equal(b.content.recipient,'worker');assert.deepEqual(b.content.run_model,run_model);
 b.edit({files:[]});assert.equal(b.content.files_for,undefined);
});
test('older servers receive only supported fields and a pinned worker survives reload',async()=>{
 let sent;
 const run_model={agent_id:'pinned',agent_revision:1,connection_id:'x',connection_revision:1,model:'m'};
 const draft=new DraftSession({request:async(method,path,body)=>{
   if(method==='GET')return {...record(),request_options:true,content:{mode:false,recipient:'mention',run_model}};
   sent=body.content;return {revision:2};
 }},'me','room');
 await draft.load();draft.edit({mode:true});await draft.flush();
 assert.equal(sent.recipient,'pinned');assert.deepEqual(sent.run_model,run_model);
 assert.ok(!('inactive_recipient' in sent)&&!('files_for' in sent));
});
