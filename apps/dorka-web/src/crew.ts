import type {Room,Task} from './api.ts';
export type CrewState='waiting'|'attention'|'working'|'queued'|'idle';
export const crewStates:Record<CrewState,{label:string;color:string}>={waiting:{label:'응답 대기',color:'orange'},attention:{label:'확인 필요',color:'red'},working:{label:'일하는 중',color:'teal'},queued:{label:'시작 대기',color:'blue'},idle:{label:'쉬는 중',color:'gray'}};
export type CrewCardData={id:string;name:string;role:string;provider:string;character:string;state:CrewState;task:string;attention:number;attentionLabel:string;attentionAction:string;tokens:number|null;detail:string};
const active=(t:Task)=>['running','stop_requested'].includes(t.state);
export function roomCrew(room:Room):CrewCardData[]{
 return room.members.filter(m=>m.kind==='agent').map(({profile:a})=>{
  const tasks=room.tasks.filter(t=>t.agent_id===a.id);
  const approvals=room.approvals.filter(p=>tasks.some(t=>t.id===p.task_id));
  const held=room.collaborations.filter(c=>c.state==='held'&&tasks.some(t=>t.id===c.worker_task_id||t.id===c.review_task_id));
  const blocked=room.collaborations.filter(c=>c.state==='blocked'&&tasks.some(t=>t.id===c.worker_task_id||t.id===c.review_task_id));
  const errors=tasks.filter(t=>![...held,...blocked].some(flow=>flow.worker_task_id===t.id||flow.review_task_id===t.id)&&['failed','interrupted','detached'].includes(t.state));
  const current=tasks.find(t=>approvals.some(p=>p.task_id===t.id))??tasks.find(active)??tasks.find(t=>t.state==='queued')??tasks[0];
  const state:CrewState=approvals.length||held.length?'waiting':current&&active(current)?'working':current?.state==='queued'?'queued':blocked.length||current&&errors.includes(current)?'attention':'idle';
  const usage=current?.result?.usage as {totalTokens?:unknown}|undefined;
  const tokens=typeof usage?.totalTokens==='number'&&Number.isSafeInteger(usage.totalTokens)&&usage.totalTokens>=0?usage.totalTokens:null;
  const attention=approvals.length+held.length+blocked.length+errors.length;
  const attentionAction=approvals.length?'검토':held.length||blocked.length?'보류':'오류';
  const attentionLabel=[approvals.length&&`승인 ${approvals.length}`,held.length&&`개입 ${held.length}`,blocked.length&&`보류 ${blocked.length}`,errors.length&&`오류 ${errors.length}`].filter(Boolean).join(' · ');
  return {id:a.id,name:a.name,role:a.role,provider:a.binding.provider||'문서 검사',character:a.character_id,state,
   task:state==='idle'?`${a.role} · ${a.binding.provider||'문서 검사'}`:current?.title||'작업 확인 필요',
   attention,attentionLabel,attentionAction,tokens,detail:current?.state==='stop_requested'?'중지 요청됨 · 실제 종료 확인 중':current?.title||'배정된 작업 없음'};
 });
}
export function crewGroups(agents:CrewCardData[],by:'state'|'role'){
 const groups=new Map<string,CrewCardData[]>();
 for(const a of agents){const key=by==='state'?a.state:a.role||'역할 없음';groups.set(key,[...(groups.get(key)??[]),a]);}
 return by==='state'?Object.keys(crewStates).filter(k=>groups.has(k)).map(k=>({key:k,label:crewStates[k as CrewState].label,agents:groups.get(k)!})):[...groups].map(([key,agents])=>({key,label:key,agents}));
}
