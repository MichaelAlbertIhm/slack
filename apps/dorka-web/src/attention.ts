import type {Approval,Collaboration,Room,Task} from './api.ts';

export type AttentionItem={task:Task;approvals:Approval[];holds:Collaboration[];problem:boolean};

export const heldStage=(f:Collaboration)=>f.review_task_id||f.worker_task_id;
export const holdLabel=(f:Collaboration)=>f.state==='blocked'?'후속 인계 차단':
  f.checks?.some(c=>c.action==='hold')?'모더레이터 개입':f.checks?.some(c=>c.action==='error')?'관찰 오류':'협업 보류';

export function attentionItems(room:Room):AttentionItem[]{
  const items:AttentionItem[]=[];
  const deadline=(a:Approval)=>a.expires??Number.MAX_SAFE_INTEGER;
  for(const task of room.tasks){
    const approvals=room.approvals.filter(a=>a.task_id===task.id).sort((a,b)=>deadline(a)-deadline(b));
    const holds=room.collaborations.filter(c=>['held','blocked'].includes(c.state)&&
      heldStage(c)===task.id);
    const problem=['failed','interrupted','detached'].includes(task.state);
    if(approvals.length||holds.length||problem)items.push({task,approvals,holds,problem});
  }
  return items.sort((a,b)=>{
    const rank=(x:AttentionItem)=>x.approvals.length?0:x.holds.length?1:2;
    return rank(a)-rank(b)||(a.approvals.length&&b.approvals.length?deadline(a.approvals[0])-deadline(b.approvals[0]):0);
  });
}

export function approvalLabel(kind:string){
  if(kind==='item/commandExecution/requestApproval'||kind==='명령 실행 승인')return '명령 실행';
  if(kind==='item/fileChange/requestApproval')return '파일 변경';
  return kind||'실행 요청';
}

export function approvalFields(details:Record<string,unknown>){
  const labels=new Map([
    ['reason','요청 사유'],['command','실행할 명령'],['cwd','작업 폴더'],['grantRoot','변경 허용 경로'],
    ['additionalPermissions','추가 권한'],['networkApprovalContext','네트워크 요청'],
    ['proposedExecpolicyAmendment','실행 정책 변경 제안'],['proposedNetworkPolicyAmendments','네트워크 정책 변경 제안'],
    ['commandActions','명령 세부 정보'],['availableDecisions','가능한 결정']
  ]);
  const traceKeys=new Set(['threadId','turnId','itemId','approvalId']);
  const fields=Object.entries(details).map(([key,value])=>({
    key,label:labels.get(key)??key,
    text:typeof value==='string'&&value.trim()?value:(JSON.stringify(value,null,2)??'값 없음'),
  }));
  const weight=(key:string)=>['additionalPermissions','networkApprovalContext','grantRoot'].includes(key)?0:key==='cwd'?1:key==='command'?2:key==='reason'?3:4;
  const visible=fields.filter(f=>!traceKeys.has(f.key)).sort((a,b)=>weight(a.key)-weight(b.key));
  return {visible,trace:fields.filter(f=>traceKeys.has(f.key))};
}

// Estimate only for presentation. The server rechecks the deadline at decision time.
export function remainingSeconds(expires?:number,serverTime?:number,elapsedMs=0){
  if(!Number.isFinite(expires)||!Number.isFinite(serverTime))return null;
  return Math.max(0,Math.ceil(expires!-serverTime!-Math.max(0,elapsedMs)/1000));
}
export function timeLeft(seconds:number){
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

export function approvalRoute(room:Room,id:string){
  const request=room.approvals.find(a=>a.id===id);
  if(!request)return null;
  const multiple=room.approvals.some(a=>a.task_id===request.task_id&&a.id!==id);
  return multiple?{pick:request.task_id,id:''}:{pick:'',id};
}

export function approvalSummary(details:Record<string,unknown>){
  const asText=(value:unknown)=>typeof value==='string'?value:JSON.stringify(value);
  const command=typeof details.command==='string'?details.command.trim().split(/\r?\n/)[0]:'';
  const path=asText(details.grantRoot)||asText(details.cwd)||'';
  const compact=(s:string)=>{
    const chars=Array.from(s.replace(/\s+/g,' '));
    return chars.length<=40?chars.join(''):chars.slice(0,18).join('')+'…'+chars.slice(-17).join('');
  };
  const permissions=details.additionalPermissions;
  const rights:string[]=[];
  if(permissions&&typeof permissions==='object'){
    for(const [name,scope] of Object.entries(permissions)){
      if(name==='fileSystem'&&scope&&typeof scope==='object'){
        for(const [mode,targets] of Object.entries(scope)){
          const label=mode==='read'?'파일 읽기':mode==='write'?'파일 쓰기':mode;
          rights.push(label+' · '+(Array.isArray(targets)?targets.join(', '):asText(targets)));
        }
      }else rights.push((name==='network'?'네트워크':name)+' · '+asText(scope));
    }
  }else if(permissions)rights.push(asText(permissions));
  if(details.networkApprovalContext)rights.push('네트워크 · '+asText(details.networkApprovalContext));
  return [command,path,rights.join(' · ')].filter(Boolean).map(compact);
}

/** Only simplify the exact path-list shape we can represent losslessly. */
export function permissionPaths(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1||!('fileSystem' in value))return null;
  const fs=value.fileSystem;
  if(!fs||typeof fs!=='object'||Array.isArray(fs))return null;
  const rows:{label:string;path:string}[]=[];
  for(const [mode,paths] of Object.entries(fs)){
    if(!['read','write'].includes(mode)||!Array.isArray(paths)||!paths.length)return null;
    for(const path of paths){
      if(typeof path!=='string'||!path.trim())return null;
      rows.push({label:mode==='read'?'파일 읽기':'파일 쓰기',path});
    }
  }
  return rows.length?rows:null;
}
