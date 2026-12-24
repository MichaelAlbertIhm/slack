// Which clip a worker plays. Mirrors apps/cowork-desktop/src/worker_status.rs, and reads
// room approvals and holds as well because the web snapshot reports them separately.
import type {Room,Task} from '../../api.ts';
import {heldStage} from '../../attention.ts';
import type {ClipName} from './contract.ts';

export type Zone='development'|'research'|'review'|'meeting'|'lounge'|'operations';
export type WorkerStatus={label:string;color:string;clip:ClipName;zone:Zone};
const make=(label:string,color:string,clip:ClipName,zone:Zone):WorkerStatus=>({label,color,clip,zone});

function workplace(role:string):Zone{
  if(/검토|리뷰/.test(role))return 'review';
  return /검색|조사|리서치|분석/.test(role)?'research':'development';
}
function runningStatus(task:Task,role:string):WorkerStatus{
  if(task.state==='stop_requested')return make('중지 요청 중','#b87b3e','blocked','operations');
  const phase=task.result?.phase,activity=task.result?.activity;
  if(phase==='sending')return make('전달 중','#a383d8','deliver','operations');
  if(phase==='approval_required')return make('승인 대기','#d58a5b','blocked','review');
  if(activity==='searching')return make('검색 중','#62b9dc','inspect','research');
  if(activity==='speaking')return make('말하는 중','#92c788','talk','meeting');
  if(activity==='delivering')return make('전달 중','#a383d8','deliver','operations');
  return make('작업 중','#6dc9ab','work',workplace(role));
}
export function workerStatus(room:Pick<Room,'tasks'|'approvals'|'collaborations'>,agent:string,role:string,online=true):WorkerStatus{
  if(!online)return make('연결 끊김','#88929e','offline','lounge');
  const tasks=room.tasks.filter(t=>t.agent_id===agent);
  if(room.approvals.some(a=>tasks.some(t=>t.id===a.task_id)))return make('승인 대기','#d58a5b','blocked','review');
  const running=tasks.find(t=>t.state==='running'||t.state==='stop_requested');
  if(running)return runningStatus(running,role);
  if(tasks.some(t=>t.state==='queued'))return make('요청 대기','#d9b36e','wait','operations');
  if(room.collaborations.some(c=>c.state==='held'&&tasks.some(t=>t.id===heldStage(c))))return make('확인 필요','#e09794','blocked','review');
  switch(tasks[0]?.state){
    case 'failed':case 'interrupted':return make('확인 필요','#e09794','blocked','review');
    case 'completed':return make('완료','#7cafdf','success','lounge');
    case 'detached':case 'stopped':return make('중지됨','#939ead','offline','lounge');
    default:return make('대기 중','#9eafbb','idle','lounge');
  }
}
