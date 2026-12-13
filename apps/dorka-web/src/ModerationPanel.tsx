import {useEffect,useRef,useState} from 'react';
import {Button,Modal} from '@mantine/core';
import {IconChevronRight,IconRefresh} from '@tabler/icons-react';
import type {Collaboration,Room,Task} from './api';
import type {Workspace} from './workspace';
import {endHandoff,intervention,readFlow,stepStatus} from './moderation';
import {Correction} from './correction';
import {CorrectionEditor} from './CorrectionEditor';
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
  const draft=model.corrections.get(id);
  const [editing,setEditing]=useState(!!draft?.request.pending);
  const correctionId=saved?.correction_task_id||draft?.sent;
  const editor=editing&&draft&&!correctionId&&!!flow&&['held','blocked'].includes(flow.state);
  const stepStates=room.tasks.filter(t=>live&&(t.id===live.worker_task_id||t.id===live.review_task_id)).map(t=>t.state).join('/');
  const edit=()=>{
    if(!saved)return;
    if(!draft)model.corrections.set(id,new Correction(saved,room,model.owner));
    setEditing(true);
  };
  const load=async(close?:Collaboration)=>{
    const n=++ticket.current;
    setBusy(true);setError('');setConfirm('');
    try{
      const result=await (close?endHandoff(model,close):readFlow(model,id));
      if(ticket.current===n){
        setSaved(result);
        if(result.correction_task_id){
          setEditing(false);
        }
      }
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
  },[id,model,live?.state,stepStates,attempt==='pending']);
  const send=async()=>{
    if(!draft||!saved||draft.sending||draft.owner!==model.owner||room.room.id!==model.selected)return;
    await draft.send(model.api,saved,room,()=>model.notify());
    if(draft.sent||draft.request.pending){
      if(draft.sent)model.corrections.delete(id);
      await model.refreshAfterWrite().catch(()=>{});
      if(model.selected===room.room.id)await load();
    }
  };
  const selected=view?.task;
  const subject=view?.role==='검토'?selected?.title.replace(/^검토\s*·\s*/,''):selected?.title;
  const closing=busy||!!draft?.sending||attempt==='pending';
  const allowed=!!(!correctionId&&view?.canClose&&live?.can_stop&&saved&&live.state===saved.state&&!attempt);
  const checks=flow?.checks??[];
  return <Modal zIndex={350} opened centered onClose={onClose} size={540} classNames={{content:'decision-sheet flow-panel',body:'flow-content'}}
    closeButtonProps={{'aria-label':'협업 확인 닫기'}} title={<div className="flow-title">
      {editor?'수정 요청 작성':correctionId?'수정 요청 접수':view?.title??'협업 기록'}<button disabled={closing} aria-label="협업 상태 새로고침" onClick={()=>void load()}><IconRefresh size={15}/></button>
    </div>}>
    {editor&&saved&&view?<CorrectionEditor draft={draft} flow={saved} room={room} suggestion={view.correction} busy={closing}
      close={()=>setEditing(false)} send={()=>void send()} notify={()=>model.notify()}/>:<>
    <section className="flow-scroll">
      {error&&<p role="alert">{error}</p>}
      {closing&&<p role="status">진행 상태를 확인하고 있습니다.</p>}
      {!closing&&attempt&&<p role="status">종료 여부를 다시 확인하세요. 작업을 자동으로 재요청하지 않습니다.</p>}
      {view&&flow&&<>
        {selected&&<button className="flow-target" aria-label={view.role+' 작업 상세 · '+subject} onClick={()=>onTask({...selected,room_id:room.room.id,can_stop:false,result:null})}>
          <span>{view.role} · {view.target||'에이전트'}</span><strong title={subject}>{subject}</strong><small>{view.reviewed?'작업 상세':stepStatus(selected.state)}</small><IconChevronRight size={14}/>
        </button>}
        {correctionId&&<button className="flow-target" onClick={()=>onTask({id:correctionId,state:'',title:'수정 요청',room_id:room.room.id,agent_id:'',can_stop:false,result:null})}>
          <strong>새 작업으로 연결됨</strong>수정 작업 보기<IconChevronRight size={14}/></button>}
        {view.stop&&!correctionId&&<p className="flow-ended" role="status">후속 인계를 끝냈습니다.{selected?.state==='stop_requested'&&' 실행 중지는 아직 확인되지 않았습니다.'}</p>}
        {view.stop&&draft&&!draft.sent&&draft.changed&&<details className="correction-copy">
          <summary>이 창에 남은 수정안</summary>
          <textarea readOnly aria-label="이 창에 남은 수정안" value={draft.text}/>
          <button onClick={()=>{model.corrections.delete(id);model.notify();}}>이 창의 수정안 지우기</button>
        </details>}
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
      </div>:<>
        <button disabled={closing||!!draft?.request.pending} onClick={()=>setConfirm(flow.state)}>후속 인계 종료</button>
        {saved?.settled!=null&&<Button disabled={closing} onClick={edit}>{draft?.changed?'수정 요청 계속':'수정 요청 작성'}</Button>}
      </>}
    </footer>}
    </>}
  </Modal>;
}
