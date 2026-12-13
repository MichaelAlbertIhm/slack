import {test} from 'node:test';import assert from 'node:assert/strict';
import {emptyDraft} from '../src/draft.ts';
import {roomCrew,crewGroups,agentActivity,assignmentPlan} from '../src/crew.ts';
const room=()=>({members:[{kind:'agent',profile:{id:'a',name:'소라',role:'구현',binding:{provider:'codex'},character_id:'sora'}}],tasks:[],approvals:[],collaborations:[]});
test('idle, queued, working and approval wait use observed states',()=>{
 const r=room();assert.equal(roomCrew(r)[0].state,'idle');r.tasks=[{id:'t',agent_id:'a',title:'테스트',state:'queued'}];assert.equal(roomCrew(r)[0].state,'queued');r.tasks[0].state='running';assert.equal(roomCrew(r)[0].state,'working');r.approvals=[{id:'p',task_id:'t'}];assert.equal(roomCrew(r)[0].state,'waiting');assert.equal(roomCrew(r)[0].attention,1);
});
test('completed task is rest; latest failure needs attention; older failures do not mask running work',()=>{
 const r=room();r.tasks=[{id:'t',agent_id:'a',title:'done',state:'completed'}];assert.equal(roomCrew(r)[0].state,'idle');r.tasks[0].state='failed';assert.equal(roomCrew(r)[0].state,'attention');r.tasks.unshift({id:'live',agent_id:'a',title:'active',state:'running'});assert.equal(roomCrew(r)[0].state,'working');assert.equal(roomCrew(r)[0].attention,1);
});
test('moderator-held flow is response wait and invalid token values are unknown',()=>{
 const r=room();r.tasks=[{id:'t',agent_id:'a',state:'completed',result:{usage:{totalTokens:-4}}}];r.collaborations=[{state:'held',worker_task_id:'t',checks:[{action:'hold'}]}];const a=roomCrew(r)[0];assert.equal(a.state,'waiting');assert.equal(a.tokens,null);assert.match(a.attentionLabel,/개입/);r.tasks[0].result.usage.totalTokens=1234;assert.equal(roomCrew(r)[0].tokens,1234);
});
test('grouping prioritizes waits and preserves roles without changing cards',()=>{
 const base=roomCrew(room())[0],agents=[base,{...base,id:'b',role:'검토',state:'waiting'}];assert.deepEqual(crewGroups(agents,'state').map(g=>g.key),['waiting','idle']);assert.deepEqual(crewGroups(agents,'role').map(g=>g.label),['구현','검토']);assert.equal(agents[0],base);
});
test('a held task gets one review target, with a visible action and task title',()=>{
 const r=room();
 r.tasks=[{id:'t',agent_id:'a',title:'검토 과제',state:'failed'}];
 r.collaborations=[{id:'f',state:'held',worker_task_id:'t'}];
 const a=roomCrew(r)[0];
 assert.equal(a.attention,1);assert.equal(a.attentionAction,'보류');assert.equal(a.task,'검토 과제');
 r.approvals=[{id:'p',task_id:'t'}];assert.equal(roomCrew(r)[0].attentionAction,'검토');
});
test('the active label, activity, title and action identify the same task',()=>{
 const r=room();
 r.tasks=[{id:'running',agent_id:'a',state:'running',title:'실행'},
  {id:'hold',agent_id:'a',state:'completed',title:'보류'},
  {id:'old',agent_id:'a',state:'failed',title:'오류'}];
 r.collaborations=[{id:'f',worker_task_id:'hold',state:'held'}];
 let a=roomCrew(r)[0];assert.equal(a.task,'보류');assert.equal(a.taskId,'hold');assert.equal(a.reviewTaskId,'hold');
 assert.deepEqual(agentActivity(r,'a').open.map(t=>t.id),['hold','running']);
 assert.equal(agentActivity(r,'a').problems,1);
 r.approvals=[{id:'p',task_id:'running'}];
 a=roomCrew(r)[0];assert.equal(a.task,'실행');assert.equal(a.reviewTaskId,'running');
 r.approvals=[];r.collaborations=[];a=roomCrew(r)[0];assert.equal(a.taskId,'running');assert.equal(a.reviewTaskId,undefined);
});
test('hidden provider binding, member permissions and draining never imply an available worker',()=>{
 const r=room(),m=r.members[0];
 Object.assign(m.profile,{owner_id:'other',shared:1,capability_status:'codex',binding:{connected:false}});
 let a=roomCrew(r,'me')[0];assert.equal(a.provider,'Codex');assert.match(a.unavailable,/소유자/);
 m.profile.shared=0;assert.match(roomCrew(r,'me')[0].unavailable,/공유/);
 m.draining=1;assert.match(roomCrew(r,'other')[0].unavailable,/수신/);
 m.draining=0;assert.equal(roomCrew(r,'other')[0].unavailable,'');
});
test('assignment plans flag changing a draft destination and block unresolved drafts and explicitly release conflicting roles',()=>{
 const crew=roomCrew(room()),draft={...emptyDraft(),mode:false,text:'hello',recipient:'a'};
 const plan=(c,pending=false,conflict=false)=>assignmentPlan('a',crew,c,pending,conflict);
 assert.equal(plan(draft).change,'일반 대화 · 소라 언급');assert.equal(plan({...draft,mode:true}).change,'');
 assert.equal(plan({...draft,reviewer:'a'}).release,'reviewer');assert.equal(plan({...draft,moderator:'a'}).release,'moderator');assert.match(plan(draft,true).reason,/전송/);
 assert.match(plan(draft,false,true).reason,/초안/);assert.equal(plan({...emptyDraft(),recipient:'b',history_chat_id:'x'}).change,'이전 담당자');
});
test('a stop request has a distinct state until the task finishes',()=>{
 const r=room();r.tasks=[{id:'t',agent_id:'a',state:'stop_requested',title:'작업'}];
 const a=roomCrew(r)[0];assert.equal(a.state,'stopping');assert.equal(a.taskId,'t');
 r.tasks[0].state='stopped';assert.equal(roomCrew(r)[0].state,'idle');
});
