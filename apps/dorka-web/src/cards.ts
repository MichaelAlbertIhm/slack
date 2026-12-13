import {approvalLabel,heldStage,holdLabel} from './attention.ts';
import type {Task,Room,RoomSummary} from './api.ts';

export function chatCard(room:RoomSummary){
 const a=room.activity;
 return {label:a?.attention?'확인 필요':a?.running?'진행 중':a?.queued?'대기 중':'대화',
  color:a?.attention?'orange':a?.running?'teal':'gray',
  summary:a?.latest_title||((room.participants?.length??0)>0?'작업을 요청해 보세요':'에이전트를 배치해 시작하세요'),
  counts:a?[a.running&&`진행 ${a.running}`,a.queued&&`대기 ${a.queued}`,a.attention&&`확인 ${a.attention}`].filter(Boolean).join(' · '):''};
}

export function taskCard(task:Task,room:Room){
 const approvals=room.approvals.filter(a=>a.task_id===task.id);
 const approval=approvals[0];
 const flow=room.collaborations.find(f=>f.worker_task_id===task.id||f.review_task_id===task.id);
 const result=task.result;
 const excerpt=(value:unknown)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,160):'';
 const base={label:'실행 확인',color:'gray',summary:'저장된 실행 상태를 확인하세요',action:'작업 보기',approvalId:'',flowId:''};
 if(approval){
   const kinds=new Map<string,number>();
   for(const a of approvals){
     const name=approvalLabel(a.kind);
     kinds.set(name,(kinds.get(name)??0)+1);
   }
   const summary=approvals.length===1?approvalLabel(approval.kind)+' 승인 필요':
     [...kinds].map(([name,count])=>name+' '+count+'건').join(' · ');
   return {...base,label:'승인 대기',color:'orange',summary,action:approvals.length>1?approvals.length+'건 검토':'요청 검토',approvalId:approval.id};
 }
 if(flow&&heldStage(flow)===task.id&&['held','blocked'].includes(flow.state))return {...base,flowId:flow.id,label:holdLabel(flow),color:'orange',summary:excerpt(flow.reason||flow.note)||'모더레이터 확인이 필요합니다',action:'문제 확인'};
 if(task.state==='stop_requested')return {...base,label:'중지 확인 중',summary:'종료 대기'};
 if(['failed','interrupted','detached'].includes(task.state))return {...base,label:task.state==='failed'?'실행 실패':'결과 미확인',color:'red',summary:excerpt(result?.reason)||'복구 가능 여부 확인',action:'문제 확인'};
 if(task.state==='stopped')return {...base,label:'중지됨',summary:'실행 기록 있음',action:'기록 보기'};
 if(task.state==='queued')return {...base,label:'대기 중',summary:task.queue_position?`실행 순번 ${task.queue_position}`:'실행 순번 미정'};
 if(task.state==='running')return {...base,label:flow?.review_task_id===task.id?'검토 중':'실행 중',color:'teal',summary:excerpt(result?.text)||'첫 보고 대기',action:'진행 보기'};
 if(task.state==='completed')return {...base,label:flow?.state==='reviewing'?'검토 중':'실행 완료',color:flow?.state==='reviewing'?'blue':'gray',summary:flow?.state==='reviewing'?'작업 결과를 검토자에게 전달했습니다':excerpt(result?.text)||'결과가 준비됐습니다 · 내용 확인이 필요합니다',action:'결과 보기'};
 return base;
}

// Reserve the secondary column for information that cannot be inferred from the state.
export function taskHint(task:Task,view:ReturnType<typeof taskCard>){
 const brief=(v:unknown)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,160):'';
 if(view.approvalId)return view.summary.replace(/ 승인 필요$/,'');
 if(view.flowId)return view.summary;
 if(task.state==='queued'&&task.queue_position)return '순번 '+task.queue_position;
 if(view.color==='red')return brief(task.result?.reason)||brief(task.error);
 return task.state==='running'||task.state==='completed'?brief(task.result?.text):'';
}

export function archiveLabel(task:Task,view:ReturnType<typeof taskCard>){
 if(view.approvalId||view.flowId)return view.label;
 if(task.state==='completed'&&view.label==='실행 완료'&&typeof task.result?.text==='string'&&task.result.text.trim())return '결과 보기';
 if(task.state==='queued'&&task.queue_position)return view.label+' · '+task.queue_position+'번';
 return view.label;
}
// Only recognized singular requests get a compact action label. Unknown provider
// strings and mixed requests belong in the full review screen.
export function approvalContext(view:ReturnType<typeof taskCard>){
 if(!view.approvalId||view.action!=='요청 검토')return '';
 if(view.summary==='명령 실행 승인 필요')return '명령 실행';
 if(view.summary==='파일 변경 승인 필요')return '파일 변경';
 return '';
}
