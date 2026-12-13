import {readFlow} from '../src/moderation.ts';
import {spawn} from 'node:child_process';import {createInterface} from 'node:readline';import assert from 'node:assert/strict';import path from 'node:path';
import {Workspace} from '../src/workspace.ts';import {ApiError} from '../src/api.ts';
import {newProfile,presets} from '../src/placement.ts';
import {attachResult} from '../src/results.ts';
import {LocalSetup} from '../src/local-model.ts';
import {CodexSetup} from '../src/codex-setup.ts';
import {HistoryBrowser} from '../src/history.ts';
import {TaskArchive} from '../src/tasks.ts';
const bridge=path.resolve(import.meta.dirname,'../../cowork-desktop/host/tests/web_controller_bridge.py');
const child=spawn(process.argv[2],[bridge,process.argv[3]],{stdio:['pipe','pipe','inherit']});
const pending=new Map();let sequence=0;
createInterface({input:child.stdout}).on('line',line=>{const r=JSON.parse(line),p=pending.get(r.id);pending.delete(r.id);if(r.status>=400)p.reject(new ApiError(r.status,r.body.detail,r.body.code));else p.resolve(r.body);});
child.on('exit',()=>{for(const p of pending.values())p.reject(new Error('Bridge exited'));});
const api=owner=>({request:(method,url,body)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({id,owner,method,path:url,...(body===undefined?{}:{body})})+'\n');})});
try{
 const auth=api('');await auth.request('GET','/api/auth/status');await auth.request('POST','/api/auth/google/start');
 const {me}=await auth.request('GET','/api/auth/status');const client=api(me.id),w=new Workspace(client,me.id);
 await w.createRoom('Controller A');const first=w.selected;
 w.draft.edit({text:'한글🙂\n둘째 줄  ',mode:false,selection_start:3,selection_end:10,reversed:true});await w.draft.flush();
 await w.createRoom('Controller B');await w.selectRoom(first);assert.equal(w.draft.content.text,'한글🙂\n둘째 줄  ');
 await w.submit();assert.equal(w.room.messages.length,1);assert.equal(w.draft.content.text,'');
 assert.equal(w.room.room.owner_id,me.id);
 const placements=[];
 w.api={request:async(m,url,b)=>{
  const response=await client.request(m,url,b);
  if(m==='POST'&&url.endsWith('/placements')){
   placements.push(structuredClone(b));if(placements.length===1)throw new ApiError(0,'placement lost');
  }
  return response;
 }};
 const profile=newProfile({...presets[1],name:'계약 검증',face:'pip',blocks:['steps','risk','evidence']});
 await assert.rejects(w.placement.send({profile}),/placement lost/);
 const agent=await w.placement.send();assert.ok(agent);assert.equal(placements.length,2);
 assert.deepEqual(placements[0],placements[1]);
 assert.equal(w.state.agents.filter(a=>a.name===profile.name).length,1);
 const assigned=w.room.members.filter(m=>m.kind==='agent'&&m.participant_id===agent);
 assert.equal(assigned.length,1);assert.equal(assigned[0].profile.character_id,'pip');
 assert.deepEqual(assigned[0].profile.spec.skills,profile.spec.skills);
 assert.equal(w.room.tasks.length,0);w.api=client;
 const sent=[];
 w.api={request:async(m,url,b)=>{
  const result=await client.request(m,url,b);
  if(m==='POST'&&url.endsWith('/collaborations')){
   sent.push(structuredClone(b));if(sent.length===1)throw new ApiError(0,'receipt lost');
  }
  return result;
 }};
 w.draft.edit({text:'TODO 확인',mode:true,recipient:agent,selection_start:0,selection_end:0});
 await assert.rejects(w.submit(),/receipt lost/);
 w.draft.edit({text:'newer draft'});await assert.rejects(w.submit(),/이전 전송/);
 await w.submit(sent[0].client_id);assert.deepEqual(sent[1],sent[0]);assert.equal(sent.length,2);
 assert.equal(w.draft.content.text,'newer draft');assert.equal(w.room.messages.length,2);w.api=client;
 assert.equal(w.room.tasks.length,1);assert.equal(w.room.tasks[0].state,'queued');assert.equal(w.room.collaborations.length,1);
 const archive=new TaskArchive(client,me.id,first);await archive.load('TODO','queued');
 assert.equal(archive.page.tasks.length,1);await archive.select(archive.page.tasks[0].id);
 assert.equal(archive.selected.can_stop,true);await archive.act('stop');assert.equal(archive.selected.state,'stopped');
 const activity=await readFlow(w,w.room.collaborations[0].id);
 assert.equal(activity.steps[0].state,'stopped');assert.equal(activity.request_text,'TODO 확인');assert.equal(activity.can_stop,true);
 assert.ok(!('payload' in activity));assert.ok(!('context_text' in activity));
 await archive.load('TODO','stopped');assert.equal(archive.page.tasks.length,1);
 w.draft.edit({text:'다시 이어갈 초안',selection_start:0,selection_end:0});await w.flushAll();
 await client.request('POST','/api/auth/logout');await assert.rejects(w.refresh(),e=>e.status===401);
 await auth.request('POST','/api/auth/google/start');const secondAuth=await auth.request('GET','/api/auth/status');assert.equal(secondAuth.me.id,me.id);
 const next=new Workspace(api(me.id),me.id);await next.selectRoom(first);assert.equal(next.draft.content.text,'다시 이어갈 초안');
 const setup=new CodexSetup(next);setup.cwd=process.argv[3];setup.mode='isolated';await setup.create();assert.equal(setup.checked,true);
 await setup.newTarget();await setup.deploy();
 const beforeAssignment=structuredClone(next.draft.content);
 await assert.rejects(setup.prepareRequest(),/담당자 변경/);
 assert.deepEqual(next.draft.content,beforeAssignment);
 await setup.prepareRequest(true);
 assert.equal(next.draft.content.text,'다시 이어갈 초안');assert.equal(next.draft.content.recipient,setup.deployed);
 await next.submit();assert.equal(next.room.tasks.length,2);
 assert.equal(next.room.members.find(m=>m.participant_id===setup.deployed).profile.capability_status,'codex');
 const finishApproved=async()=>{
  let approval;
  for(let n=0;n<200;n++){
   await client.request('$TICK','');await next.refresh();
   approval=next.room.approvals[0];
   // The provider collector commits approval and public phase separately.
   if(approval&&next.room.tasks.find(t=>t.id===approval.task_id)?.result?.phase==='approval_required')break;
   await new Promise(r=>setTimeout(r,10));
  }
  assert.ok(approval,'Provider approval must reach the current chat through the HTTP domain');
  const task=next.room.tasks.find(t=>t.id===approval.task_id);
  assert.equal(task.state,'running');assert.equal(task.result.phase,'approval_required');
  await client.request('POST',`/api/approvals/${approval.id}`,{decision:'approve'});
  await assert.rejects(client.request('POST',`/api/approvals/${approval.id}`,{decision:'approve'}),e=>e.status===409);
  for(let n=0;n<200;n++){
   await client.request('$TICK','');await next.refresh();
   if(next.room.collaborations.find(c=>c.worker_task_id===task.id)?.state==='completed')break;
   await new Promise(r=>setTimeout(r,10));
  }
  assert.equal(next.room.tasks.find(t=>t.id===task.id).state,'completed');
  assert.equal(next.room.collaborations.find(c=>c.worker_task_id===task.id).state,'completed');
  assert.equal(next.room.approvals.length,0);
  const results=new TaskArchive(client,me.id,next.selected);await results.load('','completed');
  assert.ok(results.page.tasks.some(t=>t.id===task.id));await results.select(task.id);
  assert.equal(results.selected.result.text,'Approved fixture response');
  return results.selected.id;
 };
 await finishApproved();
 const history=new HistoryBrowser(next);await history.start('scan');
 const settle=async()=>{for(let n=0;n<200&&history.job.status==='running';n++){await new Promise(r=>setTimeout(r,10));await history.poll();}assert.equal(history.job.status,'completed');};
 await settle();assert.equal(history.candidates.length,1);history.choose(history.candidates[0].id,true);
 await history.start('import');await settle();await history.projectsPage('sample');assert.equal(history.projects.length,1);
 await history.project(history.projects[0].id);await history.read(history.chats[0].id);
 assert.ok(history.chat.reference.includes('검토 결과입니다.'));
 const ref=await client.request('GET','/api/history/chats/'+history.chat.id+'?summary_only=true');
 assert.deepEqual(Object.keys(ref).sort(),['id','provider','title']);
 await next.selectRoom(history.chat.room_id);next.draft.edit({text:'새 요청만 작성',recipient:setup.deployed});
 await client.request('POST',`/api/rooms/${next.selected}/members`,{kind:'agent',participant_id:setup.deployed});
 await history.prepare();assert.equal(next.draft.content.text,'새 요청만 작성');assert.equal(next.draft.content.history_chat_id,history.chat.id);
 assert.equal(next.draft.content.recipient,'');await assert.rejects(next.submit(),/담당자/);
 next.draft.edit({recipient:setup.deployed});
 await next.submit();assert.equal(next.room.collaborations[0].history_chat_id,history.chat.id);
 assert.equal(next.draft.content.history_chat_id,'');
 const completed=await finishApproved();
 const evidence=await client.request('$TICK','');
 assert.equal(evidence.providers.length,1);
 assert.equal(evidence.providers[0].turns,2);assert.equal(evidence.providers[0].decisions.length,2);
 const context=JSON.stringify(evidence.providers[0].inputs[1]);
 assert.ok(context.includes('검토 결과입니다.'));assert.ok(context.includes('새 요청만 작성'));
 assert.ok(context.includes(JSON.stringify(history.chat.reference).slice(1,-1)),'Provider input must contain the preview verbatim');
 assert.ok(!context.includes('SECRET'),'Private/system/tool transcript content must not enter the provider request');
 await client.request('POST','/api/auth/logout');await auth.request('POST','/api/auth/google/start');
 const saved=new TaskArchive(client,me.id,next.selected);await saved.select(completed);
 assert.equal(saved.selected.result.text,'Approved fixture response');
 const localRoom=new Workspace(client,me.id);
 await localRoom.createRoom('Local API contract');
 const local=new LocalSetup(localRoom);local.edit();local.editing.base_url='http://127.0.0.1:1/v1';
 await local.save('');
 async function probe(kind){
  await local.probe(kind);
  for(let i=0;i<100&&local.check?.status==='running';i++)await localRoom.refresh();
  assert.equal(local.check?.status,'completed');
 }
 await probe('models');assert.deepEqual(local.check.result.models,['bridge-small','bridge-large']);
 assert.equal(local.current.models.length,0);assert.equal(local.verified,false);
 local.edit();local.editing.models=['bridge-small'];await local.save('');
 assert.equal(local.selectedModel,'bridge-small');assert.equal(local.verified,false);
 await probe('test');assert.equal(local.verified,true);
 const connected=await local.place();assert.ok(connected);
 assert.equal(localRoom.room.members.find(m=>m.participant_id===connected).profile.binding.model,'bridge-small');
 localRoom.draft.edit({text:'Verify local stream',mode:true,recipient:connected});
 await localRoom.submit();await client.request('$TICK','');
 for(let i=0;i<150&&localRoom.room.tasks[0].state!=='completed';i++)await localRoom.refresh();
 const sample=localRoom.room.tasks[0];assert.equal(sample.state,'completed');
 assert.equal(sample.result.text,'로컬 응답');assert.equal(sample.result.usage.totalTokens,18);
 localRoom.draft.edit({text:'검토를 계속하세요',mode:true,recipient:connected});
 assert.ok(await attachResult(localRoom,sample));
 const restored=await client.request('GET','/api/rooms/'+localRoom.selected+'/draft');
 assert.equal(restored.content.text,'검토를 계속하세요');assert.equal(restored.content.source_task,sample.id);
 assert.equal(restored.content.recipient,connected);
 assert.equal(localRoom.room.tasks.length,1);
 await localRoom.submit();assert.equal(localRoom.room.tasks.length,2);
 assert.ok(localRoom.room.collaborations.some(c=>c.source_task_id===sample.id));
 console.log('REAL_DOMAIN_CONTROLLER_OK: result follow-up, local model settings, probes, placement, streaming, account, room, draft, placement replay, connection, deployment, history context, dispatch, approval, result archive and relogin; Google/provider are doubles');
}finally{child.stdin.end();}
