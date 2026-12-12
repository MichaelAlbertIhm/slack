import type {Task,Room,RoomSummary} from './api.ts';

export function chatCard(room:RoomSummary){
 const a=room.activity;
 return {label:a?.attention?'확인 필요':a?.running?'진행 중':a?.queued?'대기 중':'대화',
  color:a?.attention?'orange':a?.running?'teal':'gray',
  summary:a?.latest_title||((room.participants?.length??0)>0?'작업을 요청해 보세요':'에이전트를 배치해 시작하세요'),
  counts:a?[a.running&&`진행 ${a.running}`,a.queued&&`대기 ${a.queued}`,a.attention&&`확인 ${a.attention}`].filter(Boolean).join(' · '):''};
}

export function taskCard(task:Task,room:Room){
 const approval=room.approvals.find(a=>a.task_id===task.id);
 const flow=room.collaborations.find(f=>f.worker_task_id===task.id||f.review_task_id===task.id);
 const result=task.result;
 const excerpt=(value:unknown)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,160):'';
 const base={label:'실행 확인',color:'gray',summary:'저장된 실행 상태를 확인하세요',action:'작업 보기',approvalId:''};
 if(approval)return {...base,label:'승인 대기',color:'orange',summary:'실행 요청을 검토해 주세요',action:'요청 검토',approvalId:approval.id};
 if(flow&&['held','blocked'].includes(flow.state))return {...base,label:'협업 보류',color:'orange',summary:excerpt(flow.reason||flow.note)||'모더레이터 확인이 필요합니다',action:'문제 확인'};
 if(task.state==='stop_requested')return {...base,label:'중지 확인 중',summary:'중지 요청됨 · 실제 종료를 기다립니다'};
 if(['failed','interrupted','detached'].includes(task.state))return {...base,label:task.state==='failed'?'실행 실패':'결과 미확인',color:'red',summary:excerpt(result?.reason)||'기존 실행 상태와 복구 가능 여부를 확인하세요',action:'문제 확인'};
 if(task.state==='stopped')return {...base,label:'중지됨',summary:'중지된 실행의 기록을 확인할 수 있습니다',action:'기록 보기'};
 if(task.state==='queued')return {...base,label:'대기 중',summary:task.queue_position?`실행 순번 ${task.queue_position}`:'담당 에이전트의 실행을 기다립니다'};
 if(task.state==='running')return {...base,label:flow?.review_task_id===task.id?'검토 중':'실행 중',color:'teal',summary:excerpt(result?.text)||'공개 진행 상황을 기다리고 있습니다',action:'진행 보기'};
 if(task.state==='completed')return {...base,label:flow?.state==='reviewing'?'검토 중':'실행 완료',color:flow?.state==='reviewing'?'blue':'gray',summary:flow?.state==='reviewing'?'작업 결과를 검토자에게 전달했습니다':excerpt(result?.text)||'결과가 준비됐습니다 · 내용 확인이 필요합니다',action:'결과 보기'};
 return base;
}
