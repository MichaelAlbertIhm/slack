import type {Workspace} from './workspace.ts';
import type {Collaboration,Room,Step} from './api.ts';
import {heldStage,holdLabel} from './attention.ts';

export function intervention(flow:Collaboration,room:Room){
  const checks=flow.checks??[];
  const last=checks.at(-1);
  const stop=flow.state==='stopped',blocked=flow.state==='blocked';
  const checked=(!blocked&&last&&['hold','error'].includes(last.action)&&
    [flow.worker_task_id,flow.review_task_id].includes(last.source_task_id))?last:undefined;
  const source=checked?.source_task_id||heldStage(flow);
  const step=(id:string):Step|undefined=>{
    const saved=flow.steps?.find(s=>s.id===id);
    const current=room.tasks.find(t=>t.id===id&&(!t.room_id||t.room_id===room.room.id));
    // A late poll must not regress a verified stop.
    if(!saved||!current)return saved||current;
    if(['queued','running','stop_requested'].includes(current.state)&&!['queued','running'].includes(saved.state))return saved;
    return current;
  };
  const task=step(source);
  const worker=step(flow.worker_task_id);
  const reviewed=flow.review_task_id?step(flow.review_task_id):undefined;
  const observed=checked?.observed||'';
  const hold=checked?.action==='hold';
  const quote=hold&&checked?.quote&&observed.includes(checked.quote)?checked.quote:'';
  const correction=hold?checked.correction?.trim()??'':'';
  const name=(id?:string)=>room.members.find(m=>m.kind==='agent'&&m.participant_id===id)?.profile.name;
  const reason=checked?.reason||flow.note||flow.reason||(blocked?'앞 단계를 확인하세요.':stop?'후속 인계가 종료됐습니다.':'협업 진행 상태를 확인하세요.');
  return {title:stop?'후속 인계 종료':holdLabel(flow),worker,reviewed,task,observed,quote,correction,reason,
    moderator:name(flow.moderator_id),target:name(task?.agent_id),role:source===flow.review_task_id?'검토':'담당',stop,blocked,
    canClose:!!flow.can_stop&&['held','blocked'].includes(flow.state)};
}

export const stepStatus=(state?:string)=>({
  queued:'대기 중',running:'실행 중',completed:'실행 완료',failed:'실행 실패',stopped:'중지됨',stop_requested:'중지 확인 중',
  interrupted:'중단됨',detached:'수신 중지'
} as Record<string,string>)[state??'']||'상태 미확인';

export async function readFlow(w:Workspace,id:string){
  const room=w.selected;
  const result=await w.api.request<Collaboration>('GET','/api/collaborations/'+encodeURIComponent(id));
  if(!room||result.room_id!==room||w.selected!==room||w.room?.room.id!==room||result.id!==id)
    throw new Error('현재 작업실의 협업 기록을 확인할 수 없습니다.');
  if(result.state==='stopped'||w.closingFlows.get(id)==='unknown')w.closingFlows.delete(id);
  const draft=w.corrections?.get(id);
  if(result.correction_task_id&&draft&&(
     result.correction_task_id===draft.sent||result.correction_client_id&&result.correction_client_id===draft.request.pending?.body.client_id
  ))w.corrections.delete(id);
  return result;
}

export async function endHandoff(w:Workspace,flow:Collaboration){
  const {id,room_id:room}=flow;
  const current=w.room?.collaborations.find(f=>f.id===id);
  if(!room||!current?.can_stop||!flow.can_stop||current.state!==flow.state||!['held','blocked'].includes(flow.state)
      ||room!==w.selected||room!==w.room?.room.id||w.closingFlows.has(id))
    throw new Error('협업 상태와 권한을 다시 확인하세요.');
  w.closingFlows.set(id,'pending');w.notify();
  try{
    await w.api.request('POST','/api/collaborations/'+encodeURIComponent(id)+'/stop?expected_state='+flow.state);
    w.closingFlows.set(id,'accepted');
  }catch{
    w.closingFlows.set(id,'unknown');
  }
  try{
    const result=await readFlow(w,id);
    if(result.state!=='stopped')throw new Error('후속 인계가 종료되지 않았습니다. 협업 상태를 확인하세요.');
    await w.refreshAfterWrite().catch(()=>{});
    return result;
  }finally{w.notify();}
}
