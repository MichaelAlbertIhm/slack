import {CrewName} from './Roster';
import {roomTags} from './identity';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Alert,Button,Drawer,Modal} from '@mantine/core';
import {IconAlertCircle,IconChevronRight,IconClock,IconFile,IconPlayerPause,IconTerminal2} from '@tabler/icons-react';
import type {Approval,Room,Task} from './api';
import {holdLabel,approvalFields,approvalLabel,approvalSummary,permissionPaths,remainingSeconds,timeLeft} from './attention';
import type {AttentionItem} from './attention';
import {characterImage} from './characters';
import type {Workspace} from './workspace';
import {useOverlayGuard} from './useOverlayGuard';
import './attention.css';

type AttentionProps={
  room:Room;pick:string;items:AttentionItem[];extra:number;opened:boolean;reviewing:boolean;
  onClose:()=>void;onTask:(task:Task)=>void;onFlow:(id:string)=>void;
  onApproval:(id:string)=>void;onArchive:()=>void;
};

function TaskIdentity({room,task}:{room:Room;task:Task}){
  const agent=room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
  return <div className="attention-identity">
    {agent&&<span className="task-portrait"><img src={characterImage(agent.character_id)} alt=""/></span>}
    <strong><CrewName agent={{name:task.agent_name||agent?.name||'에이전트',tag:roomTags(room).get(task.agent_id)}}/></strong>
  </div>;
}

function useElapsed(serverTime:number|undefined,enabled:boolean){
  const from=useMemo(()=>performance.now(),[serverTime]);
  const [now,setNow]=useState(from);
  useEffect(()=>{
    if(!enabled||serverTime==null)return;
    const timer=setInterval(()=>setNow(performance.now()),1000);
    return ()=>clearInterval(timer);
  },[enabled,serverTime]);
  return Math.max(0,now-from);
}

function Countdown({seconds}:{seconds:number|null}){
  return seconds===null?null:<span className="decision-clock" data-urgent={seconds<=60} aria-label={seconds?'남은 시간 '+seconds+'초':'만료'}>
    <IconClock size={14}/>{seconds?timeLeft(seconds):'만료'}
  </span>;
}

export function AttentionPanel({room,pick,items,opened,reviewing,extra,onClose,onTask,onFlow,onApproval,onArchive}:AttentionProps){
  const elapsed=useElapsed(room.server_time,opened);
  const suspended=useOverlayGuard(reviewing);
  const prior=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{
    if(!opened){prior.current=null;return;}
    if(suspended||!prior.current)return;
    const frame=requestAnimationFrame(()=>{
      const target=prior.current;
      if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true});
      prior.current=null;
    });
    return ()=>cancelAnimationFrame(frame);
  },[opened,suspended]);
  return <Drawer opened={opened} onClose={onClose} position="right" size={480} zIndex={300} title={pick?'검토할 요청 선택':'확인이 필요한 작업'}
    closeButtonProps={{'aria-label':'확인 목록 닫기'}} closeOnEscape={!suspended} trapFocus={!suspended} closeOnClickOutside={!suspended}
    classNames={{content:'attention-sheet',body:'attention-items'}}>
    {(pick?!items.some(i=>i.task.id===pick&&i.approvals.length):items.length+extra===0)&&<div className="attention-empty" role="status">
      <strong>확인할 작업이 없습니다</strong><Button onClick={onClose}>대화로 돌아가기</Button>
    </div>}
    {items.filter(i=>!pick||(i.task.id===pick&&i.approvals.length)).map(({task,approvals,holds,problem})=><article key={task.id} className="attention-item" data-single={approvals.length+Number(problem)+holds.length===1&&!approvals[0]?.expires}>
      <header><TaskIdentity task={task} room={room}/><h3 title={task.title}>{task.title||'제목 없는 작업'}</h3></header>
      {approvals.map((approval,index)=>{
        const left=remainingSeconds(approval.expires,room.server_time,elapsed);
        const label=approvalLabel(approval.kind);
        const scope=approvalSummary(approval.details);
        const Icon=label==='파일 변경'?IconFile:IconTerminal2;
        return <button className="issue-row" key={approval.id} disabled={left===0}
          aria-label={task.title+' · '+label+' 요청 검토'+(approvals.length>1?' '+(index+1)+' · '+scope.join(' · '):'')} onClick={e=>{prior.current=e.currentTarget;onApproval(approval.id);}}>
          <Icon size={16}/><span>{label} 검토</span><Countdown seconds={left}/><IconChevronRight size={16}/>
          {approvals.length>1&&<small className="issue-scope" dir="auto">
            {scope.map((value,i)=><span key={i}>{value}</span>)}
          </small>}
        </button>;
      })}
      {!pick&&holds.map(flow=><button className="issue-row" aria-label={task.title+' · '+holdLabel(flow)} key={flow.id} onClick={e=>{prior.current=e.currentTarget;onFlow(flow.id);}}>
        <IconPlayerPause size={16}/><span>{holdLabel(flow)}</span><IconChevronRight size={16}/></button>)}
      {!pick&&problem&&<button className="issue-row failed" aria-label={task.title+' · '+(task.state==='failed'?'실행 실패':'결과 미확인')+' · '+(task.can_recover?'복구 확인':'기록 확인')} onClick={()=>onTask(task)}>
        <IconAlertCircle size={16}/><span>{task.state==='failed'?'실행 실패':'결과 미확인'} · {task.can_recover?'복구 확인':'기록 확인'}</span><IconChevronRight size={16}/>
      </button>}
    </article>)}
    {!pick&&extra>0&&<Button variant="default" onClick={onArchive}>이전 작업 {extra}건 더 확인</Button>}
  </Drawer>;
}

function ApprovalDetails({details}:{details:Record<string,unknown>}){
  const {visible,trace}=approvalFields(details);
  const paths=permissionPaths(details.additionalPermissions);
  const show=({key,label,text}:{key:string;label:string;text:string})=>
    <div className="decision-field" key={key}>
      <dt>{label}</dt>
      <dd>{key==='additionalPermissions'&&paths?
        <div className="decision-paths">{paths.map(({label,path},i)=>
          <div key={i}><strong>{label}</strong><pre dir="auto">{path}</pre></div>)}</div>:
        <pre dir="auto">{text}</pre>}</dd>
    </div>;
  return <>
    <dl className="decision-fields">{visible.map(show)}</dl>
    {!visible.length&&<p>요청에 세부 정보가 없습니다.</p>}
    {!!trace.length&&<details className="decision-identifiers">
      <summary>실행 식별자 {trace.length}개</summary><dl className="decision-fields">{trace.map(show)}</dl>
    </details>}
  </>;
}

type ReviewProps={model:Workspace;room:Room;id:string;approval?:Approval;onClose:()=>void;onTask:(task:Task)=>void;mobile:boolean;demo:boolean};
export function ApprovalReview({model,room,id,approval,onClose,onTask,mobile,demo}:ReviewProps){
  const elapsed=useElapsed(room.server_time,!!approval);
  const remaining=remainingSeconds(approval?.expires,room.server_time,elapsed);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [unresolved,setUnresolved]=useState(false);
  const [next,setNext]=useState('');
  const inFlight=useRef(false);
  const reviewed=useRef(approval);
  const taskId=useRef(approval?.task_id);
  const task=room.tasks.find(t=>t.id===taskId.current);
  const closed=!approval||approval.task_id!==taskId.current||remaining===0||!task||task.state!=='running';
  const attempt=model.approvalAttempts.get(id);
  const [body,setBody]=useState<HTMLDivElement|null>(null);
  const upcoming=()=>{
    const area=body;
    if(!area)return;
    const bottom=area.getBoundingClientRect().bottom;
    return Array.from(area.querySelectorAll<HTMLElement>('.decision-field')).find(el=>
      !el.closest('details:not([open])')&&el.getBoundingClientRect().bottom>bottom+2);
  };
  const measure=()=>setNext(upcoming()?.querySelector('dt')?.textContent??'');
  useEffect(()=>{
    const area=body;
    if(!area)return;
    const observer=new ResizeObserver(measure);
    observer.observe(area);
    return ()=>observer.disconnect();
  },[closed,body]);
  const reveal=()=>{
    const area=body,field=upcoming();
    if(!area||!field)return;
    const offset=field.getBoundingClientRect().top-area.getBoundingClientRect().top;
    area.scrollTop+=Math.min(Math.max(40,area.clientHeight-32),offset>24?offset-8:Math.max(40,area.clientHeight-32));
    area.focus({preventScroll:true});
  };
  const decide=async(decision:'approve'|'deny')=>{
    if(closed||inFlight.current||attempt||!approval)return;
    inFlight.current=true;setBusy(true);setError('');
    try{
      await model.decideApproval(id,decision);
      if(!model.approvalAttempts.has(id))onClose();
    }catch{
      if(!model.approvalAttempts.has(id))setError('현재 검토할 수 없는 요청입니다.');
    }finally{inFlight.current=false;setBusy(false);}
  };
  const recheck=async()=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');
    try{
      const status=await model.inspectApproval(id);
      if(!status.pending){
        if(status.accepted)onClose();
        else setUnresolved(true);
      }
    }catch{setError('작업 상태를 읽지 못했습니다. 연결을 확인하고 다시 시도하세요.');}
    finally{inFlight.current=false;setBusy(false);}
  };
  return <Modal zIndex={350} opened onClose={()=>{if(!busy)onClose();}} title="실행 요청 검토" centered
    fullScreen={mobile} size={536} closeOnEscape={!busy} closeOnClickOutside={!busy}
    closeButtonProps={{'aria-label':'검토 닫기',disabled:busy}} classNames={{content:'decision-sheet',body:'approval-review'}}>
    <div className="decision-scroll" ref={setBody} role="region" aria-label="요청 정보" tabIndex={0} onScroll={measure}>
      {(closed||unresolved)&&!busy?<div className="decision-ended" role="status">
        <IconClock/><strong>{unresolved?'대기 목록에서 사라진 요청입니다':remaining===0?'요청 기한이 지났습니다':'현재 검토할 수 없는 요청입니다'}</strong>
        {task&&<div className="decision-context">
          <TaskIdentity room={room} task={task}/><h3>{task.title}</h3>
          {reviewed.current&&<><strong>{approvalLabel(reviewed.current.kind)}</strong>
            {approvalSummary(reviewed.current.details).map((value,i)=><span key={i}>{value}</span>)}</>}
        </div>}
        <p>{unresolved?'결정이 실행 도구에 전달됐는지 확인되지 않았습니다.':'작업이 종료됐거나 다른 화면에서 이미 처리됐을 수 있습니다.'}</p>
        {task&&<Button variant="default" onClick={()=>onTask(task)}>작업 상태 보기</Button>}
      </div>:task&&approval&&<>
        <header className="decision-title"><TaskIdentity room={room} task={task}/>
          <h3>{task.title||'제목 없는 작업'}</h3></header>
        <div className="decision-kind"><strong>{approvalLabel(approval.kind)}</strong><Countdown seconds={remaining}/></div>
        <ApprovalDetails details={approval.details}/>
      </>}
    </div>
    <footer className="decision-controls">
      {error&&<Alert color="orange" role="alert">{error}</Alert>}
      {attempt&&attempt!=='sending'?<div className="decision-check">
        <p role="alert">{attempt==='accepted'?'결정은 전달됐지만 작업 상태를 읽지 못했습니다.':'처리 결과가 불확실합니다. 같은 결정을 다시 보내지 않았습니다.'}</p>
        <Button loading={busy} onClick={()=>void recheck()}>처리 상태 확인</Button></div>:
        (closed||unresolved)&&!busy?<Button onClick={onClose}>닫기</Button>:<>
          {next?<button type="button" className="decision-next" onClick={reveal}>{next} 더 보기 ↓</button>:
            <p>{demo?'체험판에서는 실제로 실행되지 않습니다.':'이 작업의 이번 요청에만 적용됩니다.'}</p>}
          <div className="decision-actions" aria-busy={busy}>
            <Button variant="default" disabled={busy} onClick={()=>void decide('deny')}>거절</Button>
            <Button disabled={busy} onClick={()=>void decide('approve')}>{busy?'처리 중…':'이번 요청 승인'}</Button>
          </div>
        </>}
    </footer>
  </Modal>;
}
