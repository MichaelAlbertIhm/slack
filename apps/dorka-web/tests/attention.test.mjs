import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Workspace} from '../src/workspace.ts';
import {attentionItems,approvalFields,approvalRoute,approvalSummary,permissionPaths,remainingSeconds,timeLeft} from '../src/attention.ts';

const room=()=>({room:{id:'alpha'},server_time:1200,
  tasks:[{id:'t1',state:'running'},{id:'t2',state:'failed'},{id:'t3',state:'completed'}],
  approvals:[{id:'a',task_id:'t1',expires:1340},{id:'b',task_id:'t1',expires:1210}],
  collaborations:[{worker_task_id:'t1',state:'held'}]});
function setup(post){
  const data=room(),log=[];
  const w=new Workspace({request:async(method,path,body)=>{
    if(method==='POST'){log.push({path,...body});return post(data);}
    if(path==='/api/state')return {me:{id:'me'}};
    assert.equal(path,'/api/rooms/alpha');return structuredClone(data);
  }},'me');
  w.selected='alpha';w.room=structuredClone(data);
  return {data,log,w};
}
test('one task with two approvals and a hold appears once, deadline first',()=>{
  const r=room();const items=attentionItems(r);
  assert.deepEqual(items.map(i=>i.task.id),['t1','t2']);
  assert.deepEqual(items[0].approvals.map(a=>a.id),['b','a']);
  assert.equal(items[0].holds.length,1);
  assert.deepEqual(approvalRoute(r,'a'),{pick:'t1',id:''});
  r.approvals.shift();
  assert.equal(approvalRoute(r,'a'),null);
  assert.deepEqual(approvalRoute(r,'b'),{pick:'',id:'b'});
});
test('permissions and unknown fields stay visible, identifiers stay accessible',()=>{
  const details={turnId:'t',command:'test',other:{write:true},additionalPermissions:{fileSystem:{read:['reports']}},cwd:'desktop',reason:'why'};
  const fields=approvalFields(details);
  assert.deepEqual(fields.visible.map(f=>f.key),['additionalPermissions','cwd','command','reason','other']);
  assert.equal(fields.trace[0].text,'t');
  assert.deepEqual(approvalSummary(details),['test','desktop','파일 읽기 · reports']);
  assert.ok(approvalSummary({command:'x'.repeat(90)+'end'})[0].endsWith('end'));
  assert.equal(timeLeft(remainingSeconds(1230,1200,2500)),'0:28');
  assert.equal(remainingSeconds(1230,1200,35000),0);
  assert.equal(remainingSeconds(undefined,1200),null);
});
test('a lost response locks that ID across reopen until explicit inspection',async()=>{
  const {w,log}=setup(()=>{throw Error('network');});
  await assert.rejects(w.decideApproval('a','approve'));
  await w.refresh();
  await assert.rejects(w.decideApproval('a','approve'));
  assert.equal(w.approvalAttempts.get('a'),'unknown');
  assert.deepEqual(log,[{path:'/api/approvals/a',decision:'approve'}]);
  assert.deepEqual(await w.inspectApproval('a'),{accepted:false,pending:true});
  assert.equal(w.approvalAttempts.has('a'),false);
});
test('missing decision after lost response is not evidence of delivery',async()=>{
  const {w,log}=setup(data=>{data.approvals.shift();throw Error('lost');});
  await assert.rejects(w.decideApproval('a','deny'));
  assert.deepEqual(await w.inspectApproval('a'),{pending:false,accepted:false});
  await assert.rejects(w.decideApproval('a','deny'));
  assert.equal(w.room.approvals[0].id,'b');
  assert.equal(log.length,1);
});
test('a double tap cannot decide another request, and expired IDs never post',async()=>{
  let finish;
  const {w,log,data}=setup(()=>new Promise(r=>{finish=r;}));
  const pending=w.decideApproval('b','deny');
  await assert.rejects(w.decideApproval('b','approve'));
  data.approvals.pop();finish({ok:true});await pending;
  assert.equal(w.room.approvals[0].id,'a');
  w.room.server_time=1340;
  await assert.rejects(w.decideApproval('a','approve'));
  assert.deepEqual(log,[{path:'/api/approvals/b',decision:'deny'}]);
});
test('decisions wait for a fresh state read after any old poll',async()=>{
  let resolveOld,reads=0;
  const w=new Workspace({request:async(method,path)=>{
    if(method==='POST')return {ok:true};
    if(path==='/api/state')return {me:{id:'me'}};
    if(++reads===1)return new Promise(resolve=>{resolveOld=resolve;});
    return {...room(),approvals:[]};
  }},'me');
  w.selected='alpha';w.room=room();
  const old=w.refresh();await Promise.resolve();
  const decision=w.decideApproval('a','approve');
  resolveOld(room());await old;await decision;
  assert.equal(reads,2);assert.equal(w.room.approvals.length,0);assert.equal(w.approvalAttempts.size,0);
});
test('path displays never drop a permission or turn a complex condition into a simple grant',()=>{
  assert.deepEqual(permissionPaths({fileSystem:{read:['a','b'],write:['c']}}),[
    {label:'파일 읽기',path:'a'},{label:'파일 읽기',path:'b'},{label:'파일 쓰기',path:'c'}]);
  for(const val of [{fileSystem:{read:['a']},network:true},{fileSystem:{other:['x']}},{fileSystem:{read:[null]}}]){
    assert.equal(permissionPaths(val),null);
  }
});
