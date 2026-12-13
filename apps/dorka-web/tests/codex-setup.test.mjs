import {test} from 'node:test';import assert from 'node:assert/strict';
import {CodexSetup} from '../src/codex-setup.ts';import {ApiError} from '../src/api.ts';
const target={id:'t',title:'thread',connection_id:'c',external_id:'external',cwd:'C:/project'};
const binding={provider:'codex',connection_id:'c',target_id:'t'};
const worker={id:'worker',revision:1,owner_id:'owner',name:'소라',role:'구현',binding};
function fixture(request){
 const members=[];
 return {api:{request},owner:'owner',selected:'room-a',state:{connections:[{id:'c',status:'connected',cwd:'C:/project',account:{}}],agents:[]},
   room:{room:{id:'room-a',owner_id:'owner'},members,tasks:[],approvals:[],collaborations:[]},submissions:new Map(),refreshAfterWrite:async()=>{}};
}
async function verified(model){
 const setup=new CodexSetup(model);setup.chooseConnection('c');
 const api=model.api;
 model.api={request:async()=>({status:'connected',account:{}})};
 await setup.checkAccount();model.api=api;
 setup.targets=[target];setup.chooseTarget('t');return setup;
}
test('uncertain deploy retry retains room, agent config and client ID',async()=>{
 const calls=[];let first=true;const model=fixture(async(m,p,b)=>{calls.push({p,b:structuredClone(b)});if(first){first=false;throw new ApiError(0,'network');}return {id:'worker'};});
 const setup=await verified(model);
 await assert.rejects(setup.deploy(),/network/);model.selected='room-b';setup.workerName='edited';await setup.deploy();
 assert.deepEqual(calls[0],calls[1]);assert.equal(setup.deployedRoom,'room-a');
});
test('uncertain connection create preserves original path and request ID',async()=>{
 const calls=[];let first=true;const model=fixture(async(m,p,b)=>{if(p==='/api/connections'){calls.push(structuredClone(b));if(first){first=false;throw new ApiError(0,'network');}return {id:'c'};}return {status:'connected'};});
 const setup=new CodexSetup(model);setup.cwd='C:/first';await assert.rejects(setup.create());setup.cwd='C:/second';await setup.create();assert.deepEqual(calls[0],calls[1]);assert.equal(setup.checked,true);
});
test('choosing an already bound target selects its owned worker',()=>{
 const model=fixture(async()=>({}));model.state.agents=[worker];
 const setup=new CodexSetup(model);setup.chooseConnection('c');setup.chooseTarget('t');assert.equal(setup.worker,'worker');
});
test('new external conversation is not silently repeated after a lost receipt',async()=>{
 let calls=0;const setup=await verified(fixture(async()=>{calls++;throw new ApiError(0,'network');}));await assert.rejects(setup.newTarget());await assert.rejects(setup.newTarget());assert.equal(calls,1);
});
test('first-request preparation preserves text and review configuration',async()=>{
 const content={mode:true,text:'existing draft',reviewer:'r',moderator:'m'};let flushed=false;
 const model=fixture(async()=>({}));model.selectRoom=async()=>true;model.draft={loaded:true,content,edit:change=>Object.assign(content,change),flush:async()=>{flushed=true;return true;}};
 model.state.agents=[worker];model.room.members=[{kind:'agent',participant_id:worker.id,profile:worker}];
 const setup=await verified(model);setup.deployed='worker';setup.deployedRoom='room-a';await setup.prepareRequest();assert.equal(content.text,'existing draft');assert.equal(content.reviewer,'r');assert.equal(content.recipient,'worker');assert.equal(flushed,true);
});
test('first request does not silently follow a binding changed in another window',async()=>{
 const model=fixture(async()=>({}));model.state.agents=[{id:'worker',binding:{connection_id:'c',target_id:'other'}}];
 const setup=new CodexSetup(model);setup.selected='c';setup.target='t';setup.deployed='worker';await assert.rejects(setup.prepareRequest(),/연결이 변경/);
});
test('a stale connected poll cannot turn a failed account check into permission to deploy',async()=>{
 const m=fixture(async()=>({status:'login_required',account:{}}));
 const s=await verified(m);assert.ok(s.checked);await s.checkAccount();
 assert.equal(s.checked,false);assert.equal(s.target,'');assert.equal(s.targets.length,0);
 await assert.rejects(s.newTarget(),/계정/);await assert.rejects(s.loadTargets(),/계정/);
});
test('account change or revised agent cannot be replaced by a stale selection',async()=>{
 let writes=0;
 const m=fixture(async()=>{writes++;});
 m.state.agents=[{...worker,binding:{}}];
 const s=await verified(m);s.chooseWorker('worker');m.state.agents[0].revision++;
 assert.equal(s.changed,true);await assert.rejects(s.deploy(),/다시 선택/);
 s.chooseWorker('worker');m.state.connections[0].account.email='someone-else@example.test';
 assert.equal(s.checked,false);await assert.rejects(s.deploy(),/계정/);assert.equal(writes,0);
});
test('active thread, wrong connection and unowned room cannot be deployed',async()=>{
 const m=fixture(async()=>{throw new Error('unexpected write');});
 const s=await verified(m);s.targets=[{...target,status:{type:'active'}}];await assert.rejects(s.deploy(),/실행 중/);
 s.targets=[{...target,connection_id:'other'}];await assert.rejects(s.deploy(),/대화를 선택/);
 s.targets=[target];m.room.room.owner_id='other';await assert.rejects(s.deploy(),/관리자/);
});
test('same binding only prepares a draft for an active participant after confirming role changes',async()=>{
 const m=fixture(async()=>{throw new Error('unexpected write');});
 const content={mode:true,text:'keep',recipient:'other',reviewer:worker.id};
 m.draft={content,loaded:true,edit:patch=>Object.assign(content,patch),flush:async()=>true};
 m.state.agents=[worker];
 const s=await verified(m);assert.equal(s.readyWorker,undefined);
 m.room.members=[{kind:'agent',participant_id:worker.id,profile:worker,draining:true}];assert.equal(s.readyWorker,undefined);
 m.room.members[0].draining=false;assert.equal(s.readyWorker,'worker');
 await assert.rejects(s.prepareRequest(),/담당자 변경/);
 assert.equal(content.recipient,'other');assert.equal(content.reviewer,worker.id);
 await s.prepareRequest(true);assert.equal(content.recipient,worker.id);assert.equal(content.reviewer,'');assert.equal(content.text,'keep');
});
test('do not apply a confirmed role change to a different assignment during refresh',async()=>{
 const m=fixture(async()=>null);
 m.state.agents=[worker];
 m.room.members=[{kind:'agent',participant_id:'worker',profile:worker}];
 m.draft={loaded:true,content:{text:'retained',mode:true,recipient:'other'}};
 const s=await verified(m);
 m.refreshAfterWrite=async()=>{m.draft.content.recipient='newer';};
 await assert.rejects(s.prepareRequest(true),/참여자가 바뀌었습니다/);
 assert.equal(m.draft.content.recipient,'newer');
});
