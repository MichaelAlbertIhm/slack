import {CrewName} from './Roster';
import {useEffect,useRef,useState} from 'react';
import {IconChevronRight} from '@tabler/icons-react';
import type {Room,Task} from './api';
import type {Workspace} from './workspace';
import {CreditDraft,available,creditPoints,creditRoles,ongoing,sharesOf,stages} from './credit';
import {amount,decimal,signed,team,type Scoreboard,type ScoreFlow} from './scores';
import './credit.css';

type Shared={model:Workspace;live:Room;board:Scoreboard};
export type Phase='summary'|'form'|'confirm'|'publish'|'dismiss';
const title=(f:ScoreFlow,live:Room)=>f.title||live.collaborations.find(c=>c.id===f.id)?.request_text?.split('\n')[0]||live.tasks.find(t=>t.id===f.tasks[0]?.task_id)?.title||'완료한 과업';
export function CreditList({model,board,live,open}:Shared&{open:(id:string)=>void}){
  const [size,more]=useState(4);
  const items=board.flows.filter(f=>f.state==='completed').sort((a,b)=>Number(!!ongoing(board,b.id))-Number(!!ongoing(board,a.id)));
  if(!items.length)return null;
  return <section><h3>완료 협업 <span>{items.length}</span><small>최근 협업 100건 · 평가 중 포함</small></h3>
    {items.slice(0,size).map(f=>{
      const waiting=ongoing(board,f.id);
      const n=board.evaluations.filter(a=>a.collaboration_id===f.id).length;
      const status=waiting?stages[waiting.state]:model.credits.get(f.id)?.dirty?'작성 중':n?'평가 '+n+'건':'미평가';
      return <button key={f.id} data-credit={f.id} className="credit-row" onClick={()=>open(f.id)}>
        <strong>{title(f,live)}</strong><span data-active={!!waiting}>{status}</span><IconChevronRight size={14}/>
      </button>;
    })}
    {items.length>size&&<button onClick={()=>more(n=>n+10)}>더 보기 · {items.length-size}건</button>}
  </section>;
}

function Artifact({item,model,name,role}:{
 item:ScoreFlow['tasks'][number];model:Workspace;name:React.ReactNode;role:string;
}){
  const [result,read]=useState('');
  const [error,fail]=useState(false);
  const [open,show]=useState(false);
  const id=item.task_id;
  const cached=model.room?.tasks.find(t=>t.id===id);
  useEffect(()=>{
    if(!open||result)return;
    let active=true;
    fail(false);
    const room=model.selected;
    const get=async()=>{
      const task=cached??await model.api.request<Task>('GET','/api/tasks/'+id);
      if(task.id!==id||task.room_id&&task.room_id!==room)throw Error();
      if(active)read(typeof task.result?.text==='string'&&task.result.text||'공개된 결과 본문이 없습니다.');
    };
    void get().catch(()=>{if(active)fail(true);});
    return ()=>{active=false;};
  },[open,result,id,model]);
  return <details className="credit-artifact" onToggle={e=>show(e.currentTarget.open)}>
    <summary>{role} · {name} · {typeof item.tokens==='number'?amount(item.tokens)+' 토큰':'토큰 미확인'}</summary>
    <p>{error?'결과를 읽지 못했습니다. 닫았다가 열어 주세요.':result||'결과 확인 중'}</p>
  </details>;
}
type Props=Shared&{flow:ScoreFlow;phase:Phase;step:(v:Phase)=>void;
  reset:boolean;askReset:(v:boolean)=>void;sending:boolean;send:(v:boolean)=>void};
export function CreditPanel({model,live,board,flow,phase,step,reset,askReset,sending,send}:Props){
  const [,set]=useState(0);const render=()=>set(n=>n+1);
  const [error,fail]=useState(''),[decision,setDecision]=useState('');
  const body=useRef<HTMLDivElement>(null);
  const owner=live.room.owner_id===model.owner;
  const roster=team(live,board);
  const name=(id:string)=>roster.find(a=>a.id===id)?.display||'이전 작업자 #'+id.slice(-4);
  const person=(id:string)=>{
    const a=roster.find(p=>p.id===id);
    return a?<CrewName agent={a}/>:name(id);
  };
  const labels=creditRoles(live,model.owner);
  const pending=ongoing(board,flow.id);
  const assessments=(board.assessments??[]).filter(a=>a.collaboration_id===flow.id);
  const awards=board.evaluations.filter(e=>e.collaboration_id===flow.id);
  const goals=available(board,flow.id);
  const draft=model.credits.get(flow.id);
  const select=()=>{
    if(!draft){
      const d=new CreditDraft(model.owner,model.selected,flow);
      d.goal=goals[0];
      model.credits.set(flow.id,d);
    }
    step(draft?.locked?'confirm':'form');
  };
  useEffect(()=>{
    fail('');askReset(false);body.current?.scrollTo(0,0);
    const reveal=()=>{const el=document.activeElement;if(el&&body.current?.contains(el))el.scrollIntoView({block:'nearest'});};
    const observer=new ResizeObserver(reveal);
    if(body.current)observer.observe(body.current);
    return ()=>observer.disconnect();
  },[phase]);
  const allocations=(shares:Record<string,number>,points:number)=><div className="credit-parts">
    {Object.entries(shares).map(([id,v])=><div key={id}><span>{person(id)}</span><b>{amount(v*100)}%</b><span>{signed(points*v)}점</span></div>)}
  </div>;
  const proposal=pending&&board.metrics.find(g=>g.id===pending.payload.metric_id);
  const decide=async()=>{
    if(!pending||decision!==pending.id||sending||!owner)return;
    send(true);fail('');
    try{
      await model.api.request('POST','/api/assessments/'+decision+'/'+(phase==='publish'?'confirm':'dismiss'),{});
      await model.refreshAfterWrite();step('summary');
    }catch(e){
      fail(e instanceof Error?e.message:'결과를 다시 확인하세요.');
      await model.refreshAfterWrite().catch(()=>{});
    }finally{send(false);}
  };
  if(phase==='publish'||phase==='dismiss'){
    const active=proposal&&pending?.state==='ready'&&pending.id===decision&&owner;
    const changed=proposal&&proposal.revision!==pending?.payload.expected_revision;
    return <>
      <div ref={body} className="score-scroll credit-body">
        <strong>{title(flow,live)}</strong>
        {active&&changed&&<p className="credit-caution">목표가 변경되어 이 제안을 게시할 수 없습니다. 반려한 뒤 다시 평가하세요.</p>}
        {active?<><h3>{proposal.name} · {amount(proposal.value)} → {amount(pending.payload.value)} {proposal.unit}</h3>
          <p>{pending.payload.evidence}</p>
          <h3>평가자 · {name(pending.payload.moderator_id)}</h3>
          {flow.participants.includes(pending.payload.moderator_id)&&<p className="credit-caution">평가자도 이 과업에 참여했습니다.</p>}<p>{pending.reason}</p>
          {!changed&&allocations(pending.shares,creditPoints(proposal,pending.payload.value))}
          <p>{phase==='publish'?'기여점과 측정 근거가 작업실에 게시됩니다.':'이 제안을 반려하고 새 평가를 허용합니다.'}</p>
        </>:<p>평가 상태가 바뀌었습니다. 기록을 다시 확인하세요.</p>}
      </div>
      <footer className="score-footer">{error&&<p role="alert">{error}</p>}<div><button disabled={sending} onClick={()=>step('summary')}>기록 보기</button>
        {active&&<button className="score-submit" disabled={sending||!!changed&&phase==='publish'} onClick={decide}>{phase==='publish'?'기여점 게시':'제안 반려'}</button>}</div></footer>
    </>;
  }
  if((phase==='form'||phase==='confirm')&&draft&&owner){
    const d=draft;
    const update=(change:()=>void)=>{if(!d.locked){change();d.error='';render();}};
    const goal=d.goal;
    const stillAvailable=goal&&goals.some(g=>g.id===goal.id);
    const stale=stillAvailable&&board.metrics.find(g=>g.id===goal.id&&g.revision!==goal.revision);
    const issue=d.check(live,board);
    const direct=d.mode==='direct';
    const shares=sharesOf(d.target.participants,d.split);
    const points=goal?creditPoints(goal,decimal(d.measured)):NaN;
    const submit=async()=>{
      send(true);
      try{
        const result=d.send(model);render();
        if(await result){model.credits.delete(flow.id);step('summary');}
      }finally{send(false);render();}
    };
    const confirm=phase==='confirm';
    const permission=direct?'기여점 즉시 게시':d.auditor?'감사 승인 시 자동 게시':'평가안 요청';
    return <>
      <div key={phase} ref={body} className="score-scroll credit-body score-form">
        <strong>{title(flow,live)}</strong>
        {confirm&&goal?<><h3>{goal.name} · {amount(goal.value)} → {d.measured} {goal.unit} · {signed(points)}점</h3>
          <p>{d.evidence}</p>
          {direct&&shares?allocations(shares.values,points):<>
            <h3>모더레이터 · {name(d.grader)}</h3>
            {live.members.filter(m=>m.kind==='agent'&&m.profile.owner_only&&[d.grader,d.auditor].includes(m.profile.id))
              .map(m=><p className="credit-caution" key={m.profile.id}>{name(m.profile.id)} · {m.profile.binding?.model} · 외부 API 비용 발생 가능</p>)}
            <p>{d.auditor?'오디터 · '+name(d.auditor)+' · 승인하면 자동 게시':'제안 후 작업실 관리자가 확정합니다.'}</p>
            {d.target.participants.includes(d.grader)&&<p className="credit-caution">참여자가 자신의 기여도를 평가할 수 있습니다.</p>}
            <p>평가자{d.auditor?'와 오디터':''}에게 요청, 목표, 측정 근거, 각 작업의 공개 결과 앞 6,000자와 사용량을 보냅니다.</p>
          </>}
          <p>측정값과 근거, 배분안은 작업실 구성원에게 공개됩니다.</p>
        </>:<fieldset disabled={d.locked}>
          <label>목표<select value={stillAvailable?goal.id:''} onChange={e=>update(()=>{d.goal=goals.find(g=>g.id===e.target.value);})}>
            {!stillAvailable&&<option value="">다른 목표 선택</option>}
            {goals.map(g=><option key={g.id} value={g.id}>{g.name} · 현재 {amount(g.value)} {g.unit}</option>)}
          </select></label>
          {stale&&<button onClick={()=>update(()=>{d.goal=stale;})}>최신 값 {amount(stale.value)} {stale.unit} 적용</button>}
          {stillAvailable&&<details><summary>평가 기준 · 목표 {amount(goal.target)} {goal.unit}</summary><p>{goal.criterion}</p></details>}
          <label>측정값<input inputMode="decimal" value={d.measured} onChange={e=>update(()=>{d.measured=e.target.value;})}/></label>
          <label>측정 근거<textarea rows={3} placeholder="확인한 결과와 측정 방법" value={d.evidence} onChange={e=>update(()=>{d.evidence=e.target.value;})}/></label>
          <div className="credit-modes">{(['assess','direct'] as const).map(m=><button key={m} aria-pressed={d.mode===m}
            onClick={()=>update(()=>{d.mode=m;})}>{m==='direct'?'직접 배분':'모더레이터 평가'}</button>)}</div>
          {direct?<>{d.target.participants.map(id=><div className="credit-split" key={id}>
            <label>{person(id)}<input aria-label={name(id)+' 기여 비율'} inputMode="decimal" value={d.split[id]??''}
              onChange={e=>update(()=>{d.split[id]=e.target.value;})}/>%</label>
            {shares&&shares.remaining>0&&<button onClick={()=>update(()=>{d.split[id]=String(Math.round((100*shares.values[id]+shares.remaining)*100)/100);})}>나머지 배정</button>}
          </div>)}{shares&&<p>남은 비율 {amount(shares.remaining)}%</p>}</>:<div className="credit-roles">
            <label>평가자<select value={d.grader} onChange={e=>update(()=>{d.grader=e.target.value;if(d.grader===d.auditor)d.auditor='';})}>
              <option value="">연결된 작업자 선택</option>
              {labels.map(a=><option key={a.id} value={a.id}>{name(a.id)}{flow.participants.includes(a.id)?' · 참여자':''}</option>)}
            </select></label>
            {d.grader&&<label>독립 오디터<select value={d.auditor} onChange={e=>update(()=>{d.auditor=e.target.value;})}>
              <option value="">없음 · 관리자 확인</option>
              {labels.filter(a=>a.id!==d.grader&&!flow.participants.includes(a.id)).map(a=><option key={a.id} value={a.id}>{name(a.id)} · 승인 시 자동 게시</option>)}
            </select></label>}
          </div>}
          {d.dirty&&<button className="credit-restart" onClick={()=>{if(!reset){askReset(true);return;}model.credits.delete(flow.id);step('summary');}}>
            {reset?'이 평가 입력을 버릴까요?':'입력 초기화'}</button>}
        </fieldset>}
      </div>
      <footer className="score-footer">
        {d.error&&<p role="alert">{d.error}</p>}
        <div><span role="status">{d.busy?'접수 확인 중':d.locked?'기존 요청 유지':issue||'기여점 변화 '+signed(points)}</span>
          <button className="score-submit" disabled={d.busy||!!issue&&!d.locked} onClick={confirm?submit:()=>{d.reviewConnections(live);step('confirm');}}>
            {d.receipt?'다시 불러오기':d.request.pending?'같은 요청 확인':confirm?permission:'내용 확인'}</button>
        </div>
      </footer>
    </>;
  }
  const data=live.collaborations.find(c=>c.id===flow.id);
  const role=(id:string)=>flow.tasks.find(t=>t.task_id===id)?.role??(id===data?.worker_task_id?'담당':id===data?.review_task_id?'검토':
    assessments.some(a=>a.grade_task_id===id)?'평가':assessments.some(a=>a.audit_task_id===id)?'감사':'관찰');
  return <>
    <div ref={body} className="score-scroll credit-body">
      <strong>{title(flow,live)}</strong>
      {data?.request_text&&data.request_text!==title(flow,live)&&<details><summary>원 요청</summary><p>{data.request_text}</p></details>}
      <h3>결과와 사용량</h3>
      {flow.tasks.map(t=><Artifact key={t.task_id} item={t} model={model} name={person(t.agent_id)} role={role(t.task_id)}/>)}
      {pending&&<section><h3>{stages[pending.state]} · {proposal?.name}</h3>
        <p>평가자 {name(pending.payload.moderator_id)}{pending.payload.auditor_id?' · 오디터 '+name(pending.payload.auditor_id):''}</p>
        <p>측정 {pending.payload.value} · {pending.payload.evidence}</p>
        {pending.reason&&<p>{pending.reason}</p>}
        {proposal&&proposal.revision===pending.payload.expected_revision?allocations(pending.shares,creditPoints(proposal,pending.payload.value)):<p>목표가 바뀌어 재평가가 필요합니다.</p>}
        {pending.payload.auditor_id&&<p>감사 승인 시 자동 게시됩니다.</p>}
      </section>}
      {awards.map(e=><section key={e.id}><h3>{board.metrics.find(g=>g.id===e.metric_id)?.name} · {signed(e.points)}점</h3>
        <p>{amount(e.old_value)} → {amount(e.value)} · {e.evidence}</p>
        {allocations(e.shares,e.points)}
        {e.publication&&<details><summary>{e.publication.authority==='사람 확인'?'관리자 확정':e.publication.authority} 근거</summary><p>{e.publication.moderator_reason}</p><p>{e.publication.audit_reason}</p></details>}
      </section>)}
      {assessments.filter(a=>['blocked','expired','dismissed'].includes(a.state)).map(a=><details key={a.id}>
        <summary>{stages[a.state]} · {board.metrics.find(g=>g.id===a.payload.metric_id)?.name}</summary>
        <p>{a.reason}</p>
      </details>)}
      {!pending&&!awards.length&&<p>{board.metrics.length?'아직 평가하지 않은 협업입니다.':'팀 목표를 먼저 추가하세요.'}</p>}
    </div>
    {owner&&!draft?.locked&&pending?.state==='ready'?<footer className="score-footer"><div>
      <button onClick={()=>{setDecision(pending.id);step('dismiss');}}>반려 검토</button>
      <button className="score-submit" onClick={()=>{setDecision(pending.id);step('publish');}}>제안 검토</button>
    </div></footer>:owner&&(draft?.dirty||!pending&&goals.length>0)&&<footer className="score-footer"><div>
      <span>기여 대상 {flow.participants.length}명</span>
      <button className="score-submit" onClick={select}>{draft?.locked?'접수 확인':draft?.dirty?'이어서 평가':'기여도 평가'}</button>
    </div></footer>}
  </>;
}
