import {test} from 'node:test';import assert from 'node:assert/strict';
import {taskCard,chatCard} from '../src/cards.ts';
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
