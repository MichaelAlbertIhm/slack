import {test} from 'node:test';import assert from 'node:assert/strict';
import {approvalContext,taskCard,chatCard,taskHint,archiveLabel} from '../src/cards.ts';
const task={id:'t',title:'구현',state:'running',agent_id:'a',result:null};
const room={approvals:[],collaborations:[]};
test('approval action belongs to this task and takes priority over running',()=>{
 const r={...room,approvals:[{id:'approval',task_id:'t'}]};
 assert.equal(taskCard(task,r).action,'요청 검토');assert.equal(taskCard(task,r).approvalId,'approval');
 assert.equal(taskCard({...task,id:'other'},r).approvalId,'');
});
test('moderation opens the matched flow and an approval takes precedence',()=>{
 const held={id:'flow-42',worker_task_id:'other',review_task_id:'t',state:'blocked',reason:'검토 범위 확인'};
 const r={...room,collaborations:[{...held,id:'unrelated',review_task_id:'x'},held]};
 assert.equal(taskCard(task,r).flowId,'flow-42');
 const approval=taskCard(task,{...r,approvals:[{id:'a',task_id:'t'}]});
 assert.equal(approval.approvalId,'a');
 assert.equal(approval.flowId,'');
 assert.equal(taskCard({...task,id:'unrelated-task'},r).flowId,'');
});
test('worker completion is not user acceptance or reviewer completion',()=>{
 const done={...task,state:'completed',result:{text:'구현했습니다'}};
 assert.equal(taskCard(done,room).label,'실행 완료');
 assert.equal(taskCard(done,{...room,collaborations:[{worker_task_id:'t',state:'reviewing'}]}).label,'검토 중');
 const held=taskCard(done,{...room,collaborations:[{worker_task_id:'t',state:'held',note:'범위 확인'}]});
 assert.equal(held.label,'협업 보류');assert.equal(held.summary,'범위 확인');assert.equal(held.action,'문제 확인');
});
test('uncertain and stopped executions cannot look completed or resumable',()=>{
 assert.equal(taskCard({...task,state:'detached'},room).label,'결과 미확인');
 assert.equal(taskCard({...task,state:'stop_requested'},room).label,'중지 확인 중');
 assert.equal(taskCard({...task,state:'queued',queue_position:3},room).summary,'실행 순번 3');
});
test('chat summary favors attention and never invents progress or a goal',()=>{
 const r={name:'Dorka',activity:{attention:1,running:2,queued:1,latest_title:'실제 작업'}};
 assert.equal(chatCard(r).label,'확인 필요');assert.equal(chatCard(r).counts,'진행 2 · 대기 1 · 확인 1');
 assert.equal(chatCard(r).summary,'실제 작업');
 assert.equal(chatCard({name:'Empty'}).summary,'에이전트를 배치해 시작하세요');
});
test('multiple decisions on the same task are counted and distinguished',()=>{
 const approvals=['item/fileChange/requestApproval','item/commandExecution/requestApproval','item/commandExecution/requestApproval']
   .map((kind,i)=>({id:String(i),task_id:'t',kind}));
 const card=taskCard(task,{...room,approvals});
 assert.equal(card.action,'3건 검토');assert.equal(card.summary,'파일 변경 1건 · 명령 실행 2건');
});
test('the one-line task hint omits boilerplate but retains action-specific information',()=>{
 const hint=(patch,r=room)=>taskHint({...task,...patch},taskCard({...task,...patch},r));
 assert.equal(hint({}),'');
 assert.equal(hint({state:'queued'}),'');
 assert.equal(hint({state:'queued',queue_position:7}),'순번 7');
 assert.equal(hint({state:'failed',result:{reason:'권한이 없습니다.'}}),'권한이 없습니다.');
 assert.equal(hint({state:'running',result:{text:'범위 확인\n계속 진행'}}),'범위 확인 계속 진행');
 assert.equal(hint({},{...room,approvals:[{task_id:'t',kind:'item/commandExecution/requestApproval',id:'request'}]}),'명령 실행');
});
test('only a public completed answer offers result navigation and never masks review',()=>{
 const done={...task,state:'completed',result:{text:'저장됨'}};
 const label=(patch,r=room)=>archiveLabel({...done,...patch},taskCard({...done,...patch},r));
 assert.equal(label({}),'결과 보기');
 assert.equal(label({result:{text:' '}}),'실행 완료');
 assert.equal(label({state:'failed'}),'실행 실패');
 assert.equal(label({},{...room,collaborations:[{worker_task_id:'t',state:'reviewing'}]}),'검토 중');
 assert.equal(label({},{...room,approvals:[{task_id:'t',kind:'item/commandExecution/requestApproval',id:'request'}]}),'승인 대기');
});
test('only a single recognized permission has a compact action context',()=>{
 const context=(...kinds)=>approvalContext(taskCard({id:'t',state:'running'},
   {collaborations:[],approvals:kinds.map((kind,i)=>({task_id:'t',id:'q'+i,kind}))}));
 assert.equal(context('명령 실행 승인'),'명령 실행');
 assert.equal(context('item/fileChange/requestApproval'),'파일 변경');
 assert.equal(context('unknown-provider'),'');
 assert.equal(context('명령 실행 승인','item/fileChange/requestApproval'),'');
 assert.equal(context('명령 실행 승인','명령 실행 승인'),'');
});
