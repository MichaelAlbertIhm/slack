import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LocalSetup,host,matchesProbe,uniqueModels} from '../src/local-model.ts';
import {Workspace} from '../src/workspace.ts';

function fixture(demo=false){
 const calls=[];
 const api={request:async(m,path,body)=>{calls.push({m,path,body});return {id:path.endsWith('/test')?'probe':'c'};}};
 const workspace=new Workspace(api,'owner');
 const c={id:'c',name:'Local',has_key:1,base_url:'http://localhost:1000/v1',models:['code','small'],revision:2,check:null};
 workspace.state={agents:[],local_connections:[c]};
 workspace.room={room:{owner_id:'owner',id:'r'},members:[]};workspace.selected='r';
 workspace.refreshAfterWrite=async()=>{};
 const setup=new LocalSetup(workspace,demo);setup.select('c');return {setup,c,calls,workspace};
}
test('reject credentials in URLs and keep model IDs distinct and in input order',()=>{
 assert.equal(host('http://localhost:8000/v1'),'localhost:8000');
 for(const value of ['file:///a','https://user:pass@example.org','http://local?key=a','http://local/#a','http://bad host'])assert.equal(host(value),'');
 assert.deepEqual(uniqueModels(' small  \r\ncode\nsmall\n\n'),['small','code']);
});
test('saved key does not follow changed endpoint and never enters editor state',async()=>{
 const {setup,calls}=fixture();setup.edit();setup.editing.base_url='http://localhost:2000/v1';
 await assert.rejects(setup.save(''),/키를 다시/);assert.equal(calls.length,0);
 await setup.save('test-only');assert.equal(calls[0].body.api_key,'test-only');
 assert.equal(setup.editing,null);
 setup.edit();assert.ok(!JSON.stringify(setup.editing).includes('test-only'));
 setup.editing.clear=true;await setup.save('');assert.equal(calls[1].body.clear_key,true);
});
test('demo rejects supplied credentials, and stale API or worker selections cannot be applied',async()=>{
 const {setup,c,calls,workspace}=fixture(true);setup.edit();await assert.rejects(setup.save('test-only'),/체험판/);
 c.revision++;await assert.rejects(setup.save(''),/변경/);await assert.rejects(setup.probe('models'),/변경/);
 await assert.rejects(setup.place(),/변경/);
 setup.select(c.id);setup.chooseModel('code');
 const agent={id:'a',name:'owner',revision:1,owner_id:'owner',binding:{}};
 workspace.state.agents.push(agent);setup.chooseWorker(agent);agent.revision++;
 await assert.rejects(setup.place(),/작업자 설정/);assert.equal(calls.length,0);
});
test('only the requested revision, probe, kind and model can show verified',async()=>{
 const {setup,c}=fixture();setup.chooseModel('small');
 const result={id:'probe',connection_id:c.id,kind:'test',model:'small',revision:2,current:true,status:'completed',result:{ok:true}};
 c.check=result;await setup.probe('test');assert.equal(setup.verified,true);
 for(const patch of [{current:false},{revision:3},{id:'later'},{kind:'models'},{connection_id:'another'},{model:'code'}]){
  c.check={...result,...patch};assert.ok(!matchesProbe(c.check,c,result));assert.ok(!setup.verified);
 }
 c.check={...result,status:'failed'};assert.equal(setup.verified,false);
 c.check=result;setup.chooseModel('code');assert.equal(setup.verified,false);
});
test('lookup is not a saved model and does not authorize a deployment',async()=>{
 const {setup,c,calls}=fixture();
 c.check={connection_id:'c',model:'',kind:'models',id:'list',current:true,revision:2,status:'completed',result:{models:['other']}};
 setup.chooseModel('other');assert.equal(setup.verified,false);
 await assert.rejects(setup.place(),/저장된/);assert.equal(calls.length,0);
});
test('connection editor cannot remove an in-use model',async()=>{
 const {setup,calls,workspace}=fixture();
 workspace.state.agents.push({id:'a',name:'worker',owner_id:'owner',binding:{provider:'local_api',connection_id:'c',model:'code'}});
 setup.edit();setup.editing.models=['small'];await assert.rejects(setup.save(''),/사용하는 모델/);
 assert.equal(calls.length,0);
});
test('hosted provider forms isolate endpoints and secrets, preserving compatible settings',async()=>{
 const {workspace,calls}=fixture();
 const api=new LocalSetup(workspace,false,()=>{},'anthropic');
 assert.deepEqual(api.list,[]);api.edit();
 assert.equal(api.editing.base_url,'https://api.anthropic.com/v1');
 await assert.rejects(api.save(''),/키/);
 api.editing.base_url='https://example.invalid/v1';
 await assert.rejects(api.save('synthetic'),/주소/);
 assert.equal(calls.length,0);api.edit();
 await api.save('synthetic');
 assert.equal(calls[0].body.api_kind,'anthropic');
 assert.equal(calls[0].body.base_url,'https://api.anthropic.com/v1');
 assert.equal(api.editing,null);
});
test('selecting another model keeps a named new profile instead of rebinding an existing one',()=>{
 const {setup,workspace}=fixture();
 const agent={id:'existing',name:'A',owner_id:'owner',revision:3,binding:{provider:'local_api',connection_id:'c',model:'small'}};
 workspace.state.agents.push(agent);
 setup.chooseModel('code');
 setup.nameWorker('나만의 작업자');
 setup.chooseModel('small');
 assert.equal(setup.worker,'new');assert.equal(setup.workerName,'나만의 작업자');
 setup.chooseWorker(agent);setup.chooseModel('code');
 assert.equal(setup.worker,'existing');assert.ok(setup.rebindKey);
 setup.chooseWorker();assert.equal(setup.workerName,'나만의 작업자');
 setup.select('c');setup.chooseModel('small');assert.equal(setup.worker,'existing');
});
test('global worker rebinding requires a current, matching review and does not send on cancel',async()=>{
 const {setup,workspace,calls}=fixture();
 const a={id:'old',name:'first',owner_id:'owner',revision:1,binding:{provider:'codex',target_id:'one'}};
 workspace.state.agents.push(a);
 setup.chooseModel('code');setup.chooseWorker(a);
 const consent=setup.rebindKey;
 await assert.rejects(setup.place(),/모든 방/);
 setup.chooseModel('small');await assert.rejects(setup.place(consent),/모든 방/);
 assert.equal(calls.length,0);
});
