import {roomTags,fullName} from './identity.ts';
import type {DraftContent} from './draft.ts';
import type {Agent,Room,Task} from './api.ts';
import {attentionItems} from './attention.ts';
export type CrewState='waiting'|'attention'|'stopping'|'working'|'queued'|'idle';
export const crewStates:Record<CrewState,{label:string;color:string}>={waiting:{label:'응답 대기',color:'orange'},attention:{label:'확인 필요',color:'red'},stopping:{label:'중지 확인 중',color:'orange'},working:{label:'일하는 중',color:'teal'},queued:{label:'시작 대기',color:'blue'},idle:{label:'쉬는 중',color:'gray'}};
export type CrewCardData={tag?:string;ownerLabel?:string;moderatorLimit?:string;id:string;name:string;role:string;provider:string;character:string;state:CrewState;task:string;attention:number;attentionLabel:string;attentionAction:string;tokens:number|null;detail:string;taskId?:string;reviewTaskId?:string;unavailable?:string};
const active=(t:Task)=>['running','stop_requested'].includes(t.state);
const problems=['failed','interrupted','detached'];

export function providerName(agent:Agent){
 if(agent.binding?.api_kind==='anthropic')return 'Claude API';
 if(agent.binding?.api_kind==='gemini')return 'Gemini API';
 const provider=agent.binding?.provider||agent.capability_status;
 return ({codex:'Codex',claude_code:'Claude Code',orca:'Orca',local_api:'로컬 API',configured_only:'문서 검사',claude:'Claude',gemini:'Gemini'} as Record<string,string>)[provider]||provider||'문서 검사';
}

export function requestLimit(m:Room['members'][number],owner:string){
 const a=m.profile;
 if(a.chat_paused)return '새 요청 중지';
 if(m.draining)return '작업 수신 중지';
 if(a.owner_id&&owner&&a.owner_id!==owner){
  if(!a.shared)return '공유 중지';
  if(a.private_chat||a.owner_only||a.capability_status==='codex')return '연결 소유자 전용';
 }
 if(['claude','gemini'].includes(a.binding?.provider??''))return '직접 연결 미지원';
 return '';
}

export function moderatorLimit(member:Room['members'][number],owner:string){
 const limit=requestLimit(member,owner);
 if(limit)return limit;
 return ['codex','local_api','orca','claude_code'].includes(member.profile.capability_status)?'':'모델 연결 필요';
}

export function agentActivity(room:Room,id:string,issues=attentionItems(room)){
 const tasks=room.tasks.filter(t=>t.agent_id===id);
 const attention=issues.filter(i=>i.task.agent_id===id);
 const approvals=attention.filter(i=>i.approvals.length);
 const held=attention.filter(i=>i.holds.some(h=>h.state==='held'));
 const blocked=attention.filter(i=>i.holds.some(h=>h.state==='blocked'));
 const current=approvals[0]?.task??held[0]?.task??tasks.find(active)??tasks.find(t=>t.state==='queued')??blocked[0]?.task??tasks[0];
 const issue=attention.find(i=>i.task.id===current?.id);
 const state:CrewState=approvals.length||held.length?'waiting':current?.state==='stop_requested'&&!issue?'stopping':current?.state==='running'&&!issue?'working':
  current?.state==='queued'&&!issue?'queued':issue?'attention':'idle';
 const ids=new Set(attention.filter(i=>i.approvals.length||i.holds.length).map(i=>i.task.id));
 const open=tasks.filter(t=>ids.has(t.id)||active(t)||t.state==='queued'||(t===current&&state==='attention'));
 const openIds=new Set(open.map(t=>t.id));
 const rest=tasks.filter(t=>!openIds.has(t.id));
 return {current,state,issue,attention,open:current&&open.includes(current)?[current,...open.filter(t=>t!==current)]:open,
  rest,problems:rest.filter(t=>problems.includes(t.state)).length};
}

export function roomCrew(room:Room,owner=''):CrewCardData[]{
 const issues=attentionItems(room);
 const tags=roomTags(room);
 return room.members.filter(m=>m.kind==='agent').map(m=>{
  const a=m.profile;
  const {current,state,issue,attention}=agentActivity(room,a.id,issues);
  const usage=current?.result?.usage as {totalTokens?:unknown}|undefined;
  const tokens=typeof usage?.totalTokens==='number'&&Number.isSafeInteger(usage.totalTokens)&&usage.totalTokens>=0?usage.totalTokens:null;
  const held=issue?.holds.some(h=>h.state==='held');
  const intervention=issue?.holds.some(h=>h.state==='held'&&h.checks?.some(c=>c.action==='hold'));
  const interrupted=issue?.holds.some(h=>h.checks?.some(c=>c.action==='error'));
  const attentionAction=issue?.approvals.length?'검토':issue?.holds.length?'보류':'오류';
  const attentionLabel=issue?.approvals.length?'승인 '+issue.approvals.length:interrupted?'관찰 오류':intervention?'개입 확인':held?'보류 확인':issue?.holds.length?'인계 차단':'오류 확인';
  const provider=providerName(a),unavailable=requestLimit(m,owner);
  return {id:a.id,name:a.name,role:a.role,provider,tag:tags.get(a.id),ownerLabel:a.owner_name||(a.owner_id===owner?'나':'공유'),
   moderatorLimit:moderatorLimit(m,owner),character:a.character_id,state,unavailable,
   task:state==='idle'?unavailable||provider:current?.title||'작업 확인 필요',
   taskId:state==='idle'?undefined:current?.id,reviewTaskId:issue?.task.id,
   attention:attention.length,attentionLabel,attentionAction,tokens,
   detail:current?.state==='stop_requested'?'중지 요청됨 · 실제 종료 확인 중':current?.title||'배정된 작업 없음'};
 });
}
export function crewGroups(agents:CrewCardData[],by:'state'|'role'){
 const groups=new Map<string,CrewCardData[]>();
 for(const a of agents){const key=by==='state'?a.state:a.role||'역할 없음';groups.set(key,[...(groups.get(key)??[]),a]);}
 return by==='state'?Object.keys(crewStates).filter(k=>groups.has(k)).map(k=>({key:k,label:crewStates[k as CrewState].label,agents:groups.get(k)!})):[...groups].map(([key,agents])=>({key,label:key,agents}));
}

export type AssignmentPlan={reason:string;change:string;release?:'reviewer'|'moderator'};
export function assignmentPlan(id:string,crew:CrewCardData[],c:DraftContent|undefined,pending:boolean,conflict:boolean):AssignmentPlan{
 const agent=crew.find(a=>a.id===id);
 const reason=!agent||!c?'참여 상태를 다시 확인하세요.':agent.unavailable||
  (pending?'이전 전송 결과를 먼저 확인하세요.':conflict?'다른 화면의 초안을 먼저 확인하세요.':'');
 if(reason||!c)return {reason,change:''};
 const previousAgent=crew.find(a=>a.id===c.recipient);
 const previousName=previousAgent&&fullName(previousAgent);
 const previous=c.mode?(previousName||'이전 담당자'):(previousName?'일반 대화 · '+previousName+' 언급':'일반 대화');
 const switching=!c.mode||c.recipient&&c.recipient!==id;
 const hasContent=c.text.trim()||c.source_message||c.source_task||c.history_chat_id||c.files?.length||c.run_model;
 const release=c.reviewer===id?'reviewer':c.moderator===id?'moderator':undefined;
 return {reason:'',change:switching&&hasContent?previous:'',release};
}
