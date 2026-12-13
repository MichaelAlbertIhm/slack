import {useEffect,useRef,useState} from 'react';
import {Button,Modal} from '@mantine/core';
import {IconChevronRight,IconRefresh} from '@tabler/icons-react';
import type {Collaboration,Room,Task} from './api';
import type {Workspace} from './workspace';
import {endHandoff,intervention,readFlow,stepStatus} from './moderation';
import './moderation.css';

type Props={id:string;model:Workspace;room:Room;onClose:()=>void;onTask:(task:Task)=>void};

export function ModerationPanel({id,model,room,onClose,onTask}:Props){
  const live=room.collaborations.find(f=>f.id===id);
  const [saved,setSaved]=useState<Collaboration|null>(null);
  const [confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const ticket=useRef(0);
  const flow=error&&!saved?null:saved?.state==='stopped'||!live?saved:saved?.state===live.state?saved:live;
  const view=flow&&intervention(flow,room);
  const attempt=model.closingFlows.get(id);
  const load=async(close?:Collaboration)=>{
    const n=++ticket.current;
    setBusy(true);setError('');setConfirm('');
    try{
      const result=await (close?endHandoff(model,close):readFlow(model,id));
      if(ticket.current===n)setSaved(result);
    }catch(e){
      if(ticket.current===n){
        setSaved(null);
        setError(e instanceof Error?e.message:'협업 기록을 확인하지 못했습니다.');
      }
    }finally{if(ticket.current===n)setBusy(false);}
  };
  useEffect(()=>{
    if(attempt!=='pending')void load();
    return ()=>{++ticket.current;};
  },[id,model,live?.state,attempt==='pending']);
  const selected=view?.task;
  const subject=view?.role==='검토'?selected?.title.replace(/^검토\s*·\s*/,''):selected?.title;
  const closing=busy||attempt==='pending';
  const allowed=!!(view?.canClose&&live?.can_stop&&saved&&live.state===saved.state&&!attempt);
  const checks=flow?.checks??[];
  return <Modal zIndex={350} opened centered onClose={onClose} size={540} classNames={{content:'decision-sheet flow-panel',body:'flow-content'}}
    closeButtonProps={{'aria-label':'협업 확인 닫기'}} title={<div className="flow-title">
      {view?.title??'협업 기록'}<button disabled={closing} aria-label="협업 상태 새로고침" onClick={()=>void load()}><IconRefresh size={15}/></button>
    </div>}>
    <section className="flow-scroll">
      {error&&<p role="alert">{error}</p>}
      {closing&&<p role="status">진행 상태를 확인하고 있습니다.</p>}
      {!closing&&attempt&&<p role="status">종료 여부를 다시 확인하세요. 작업을 자동으로 재요청하지 않습니다.</p>}
      {view&&flow&&<>
        {selected&&<button className="flow-target" aria-label={view.role+' 작업 상세 · '+subject} onClick={()=>onTask({...selected,room_id:room.room.id,can_stop:false,result:null})}>
          <span>{view.role} · {view.target||'에이전트'}</span><strong title={subject}>{subject}</strong><small>{view.reviewed?'작업 상세':stepStatus(selected.state)}</small><IconChevronRight size={14}/>
        </button>}
        {view.stop&&<p className="flow-ended" role="status">후속 인계를 끝냈습니다.{selected?.state==='stop_requested'&&' 실행 중지는 아직 확인되지 않았습니다.'}</p>}
        <p className="flow-reason">{view.reason}</p>
        {view.quote&&<blockquote><span>근거 발화</span>{view.quote}</blockquote>}
        {view.correction&&<div className="flow-correction"><span>{view.moderator||'모더레이터'}의 수정 제안</span><p>{view.correction}</p></div>}
        {flow.request_text&&<details><summary>원래 요청</summary><p>{flow.request_text}</p></details>}
        {checks.length>0&&<details className="flow-checks"><summary>공개 발화와 관찰 기록 · {checks.length}회</summary>
          {checks.map((c,i)=><section key={i}>
            <strong>{i+1} · {c.source_task_id===flow.review_task_id?'검토':'담당'} · {({hold:'개입',error:'관찰 오류',continue:'계속',pending:'진행 중'} as Record<string,string>)[c.action]||'상태 미확인'}</strong>
            {c.observed&&<p>{c.observed}</p>}{c.reason&&<small>{c.reason}</small>}
          </section>)}
        </details>}
        {view.reviewed&&<div className="flow-progress">
          <span>담당 · {stepStatus(view.worker?.state)}</span>→
          <span>검토 · {stepStatus(view.reviewed.state)}</span>
        </div>}
      </>}
    </section>
    {view&&flow&&allowed&&<footer>
      {confirm===flow.state?<div className="flow-confirm">
        <p>후속 인계를 종료할까요? 대기 작업은 취소하고 실행 중인 작업에는 중지를 요청합니다. 기록은 남습니다.</p>
        <div><Button variant="default" onClick={()=>setConfirm('')}>취소</Button>
          <Button color="red" disabled={closing} onClick={()=>void load(flow)}>종료 확인</Button></div>
      </div>:<button disabled={closing} onClick={()=>setConfirm(flow.state)}>후속 인계 종료</button>}
    </footer>}
  </Modal>;
}
