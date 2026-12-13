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
