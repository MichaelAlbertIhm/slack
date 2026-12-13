import {test} from 'node:test';import assert from 'node:assert/strict';
import {roomCrew,crewGroups} from '../src/crew.ts';
const room=()=>({members:[{kind:'agent',profile:{id:'a',name:'소라',role:'구현',binding:{provider:'codex'},character_id:'sora'}}],tasks:[],approvals:[],collaborations:[]});
test('idle, queued, working and approval wait use observed states',()=>{
 const r=room();assert.equal(roomCrew(r)[0].state,'idle');r.tasks=[{id:'t',agent_id:'a',title:'테스트',state:'queued'}];assert.equal(roomCrew(r)[0].state,'queued');r.tasks[0].state='running';assert.equal(roomCrew(r)[0].state,'working');r.approvals=[{id:'p',task_id:'t'}];assert.equal(roomCrew(r)[0].state,'waiting');assert.equal(roomCrew(r)[0].attention,1);
});
test('completed task is rest; latest failure needs attention; older failures do not mask running work',()=>{
 const r=room();r.tasks=[{id:'t',agent_id:'a',title:'done',state:'completed'}];assert.equal(roomCrew(r)[0].state,'idle');r.tasks[0].state='failed';assert.equal(roomCrew(r)[0].state,'attention');r.tasks.unshift({id:'live',agent_id:'a',title:'active',state:'running'});assert.equal(roomCrew(r)[0].state,'working');assert.equal(roomCrew(r)[0].attention,1);
});
test('moderator-held flow is response wait and invalid token values are unknown',()=>{
 const r=room();r.tasks=[{id:'t',agent_id:'a',state:'completed',result:{usage:{totalTokens:-4}}}];r.collaborations=[{state:'held',worker_task_id:'t'}];const a=roomCrew(r)[0];assert.equal(a.state,'waiting');assert.equal(a.tokens,null);assert.match(a.attentionLabel,/개입/);r.tasks[0].result.usage.totalTokens=1234;assert.equal(roomCrew(r)[0].tokens,1234);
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
