import test from 'node:test';
import assert from 'node:assert/strict';
import {ApiError} from '../src/api.ts';
import {CreditDraft,sharesOf,creditPoints,creditRoles} from '../src/credit.ts';

function setup(){
  const goal={id:'k',name:'남은 작업',baseline:10,target:0,value:10,revision:2};
  const flow={id:'f',participants:['a','b'],state:'completed'};
  const scoreboard={metrics:[goal],evaluations:[],flows:[flow],assessments:[]};
  const members=['a','b','c','d'].map(id=>({kind:'agent',profile:{id,owner_id:'user',capability_status:'codex'}}));
  const room={room:{id:'r',owner_id:'user'},members,scoreboard};
  const draft=new CreditDraft('user','r',flow);
  draft.goal=structuredClone(goal);draft.measured='6';draft.evidence='증거 문서';
  const sent=[];
  const model={owner:'user',room,api:{request:async(m,p,b)=>{sent.push([p,structuredClone(b)]);return {id:'ok'};}},refreshAfterWrite:async()=>{}};
  return {room,scoreboard,draft,goal,flow,model,sent};
}
test('exclude duplicate participants, reject percentages above 100 or invalid precision',()=>{
  assert.deepEqual(sharesOf(['a','b','a'],{a:'33.33',b:'66.67'}),{remaining:0,values:{a:.3333,b:.6667}});
  assert.equal(sharesOf(['a','b'],{a:'99.99',b:''}).remaining,.01);
  for(const a of ['100.01','-1','1.234','1e2','NaN'])assert.equal(sharesOf(['a'],{a}),null);
  assert.equal(creditPoints({baseline:10,target:0,value:10},6),40);
});
test('independent auditor, owner, current metric and real eligible participants required',async()=>{
  const {draft,model,scoreboard,room,goal,sent}=setup();
  draft.grader='a';draft.auditor='a';assert.equal(await draft.send(model),false);
  draft.auditor='b';assert.equal(await draft.send(model),false);
  draft.auditor='c';assert.equal(draft.check(room,scoreboard),'');
  room.members[2].draining=true;assert.equal(creditRoles(room,'user').length,3);
  assert.equal(await draft.send(model),false);room.members[2].draining=false;
  goal.revision++;assert.equal(await draft.send(model),false);goal.revision--;
  model.owner='other';assert.equal(await draft.send(model),false);model.owner='user';
  scoreboard.assessments=[{collaboration_id:'f',state:'ready'}];assert.equal(await draft.send(model),false);
  scoreboard.assessments=[];assert.equal(await draft.send(model),true);
  assert.equal(sent.length,1);assert.equal(sent[0][0],'/api/rooms/r/assessments');assert.equal(sent[0][1].auditor_id,'c');
  assert.equal(sent[0][1].shares,undefined);
});
test('direct credit retries one immutable request even after the receipt changes the live board',async()=>{
  const {draft,model,scoreboard,sent}=setup();
  draft.mode='direct';draft.split={a:'75',b:'24'};assert.equal(await draft.send(model),false);
  draft.split.b='25';
  const real=model.api.request;model.api.request=async(...args)=>{
    const result=await real(...args);if(sent.length===1)throw new ApiError(0,'lost');return result;
  };
  const sending=draft.send(model);assert.equal(await draft.send(model),false);assert.equal(await sending,false);
  scoreboard.evaluations.push({metric_id:'k',collaboration_id:'f'});draft.measured='2';
  assert.equal(await draft.send(model),true);assert.equal(sent.length,2);assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[1][0],'/api/metrics/k/evaluate');assert.equal(sent[1][1].value,6);
  assert.deepEqual(sent[1][1].shares,{a:.75,b:.25});
  assert.equal(await draft.send(model),true);assert.equal(sent.length,2);
});
