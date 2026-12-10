import {test} from 'node:test';import assert from 'node:assert/strict';
import {CodexSetup} from '../src/codex-setup.ts';import {ApiError} from '../src/api.ts';
function fixture(request){return {api:{request},owner:'owner',selected:'room-a',state:{connections:[{id:'c',status:'connected',cwd:'C:/project'}],agents:[]},refresh:async()=>{}};}
test('uncertain deploy retry retains room, agent config and client ID',async()=>{
 const calls=[];let first=true;const model=fixture(async(m,p,b)=>{calls.push({p,b:structuredClone(b)});if(first){first=false;throw new ApiError(0,'network');}return {id:'worker'};});
 const setup=new CodexSetup(model);setup.selected='c';setup.target='t';
 await assert.rejects(setup.deploy());model.selected='room-b';setup.workerName='edited';await setup.deploy();
 assert.deepEqual(calls[0],calls[1]);assert.equal(setup.deployedRoom,'room-a');
});
test('uncertain connection create preserves original path and request ID',async()=>{
 const calls=[];let first=true;const model=fixture(async(m,p,b)=>{if(p==='/api/connections'){calls.push(structuredClone(b));if(first){first=false;throw new ApiError(0,'network');}return {id:'c'};}return {status:'connected'};});
 const setup=new CodexSetup(model);setup.cwd='C:/first';await assert.rejects(setup.create());setup.cwd='C:/second';await setup.create();assert.deepEqual(calls[0],calls[1]);assert.equal(setup.checked,true);
});
test('choosing an already bound target selects its owned worker',()=>{
 const model=fixture(async()=>({}));model.state.agents=[{id:'worker',owner_id:'owner',binding:{target_id:'t'}}];
 const setup=new CodexSetup(model);setup.chooseTarget('t');assert.equal(setup.worker,'worker');
});
test('new external conversation is not silently repeated after a lost receipt',async()=>{
 let calls=0;const setup=new CodexSetup(fixture(async()=>{calls++;throw new ApiError(0,'network');}));setup.selected='c';await assert.rejects(setup.newTarget());await assert.rejects(setup.newTarget());assert.equal(calls,1);
});
test('first-request preparation preserves text and review configuration',async()=>{
 const content={text:'existing draft',reviewer:'r',moderator:'m'};let flushed=false;
 const model=fixture(async()=>({}));model.selectRoom=async()=>true;model.draft={edit:change=>Object.assign(content,change),flush:async()=>{flushed=true;return true;}};
 model.state.agents=[{id:'worker',binding:{connection_id:'c',target_id:'t'}}];
 const setup=new CodexSetup(model);setup.selected='c';setup.target='t';setup.deployed='worker';setup.deployedRoom='room-a';await setup.prepareRequest();assert.equal(content.text,'existing draft');assert.equal(content.reviewer,'r');assert.equal(content.recipient,'worker');assert.equal(flushed,true);
});
test('first request does not silently follow a binding changed in another window',async()=>{
 const model=fixture(async()=>({}));model.state.agents=[{id:'worker',binding:{connection_id:'c',target_id:'other'}}];
 const setup=new CodexSetup(model);setup.selected='c';setup.target='t';setup.deployed='worker';await assert.rejects(setup.prepareRequest(),/연결이 변경/);
});
