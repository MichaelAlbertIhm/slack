import {usePanelBack} from './useOverlayGuard';
import {CrewName} from './Roster';
import {CreditPanel,CreditList,type Phase} from './CreditPanel';
import {useRef,useState,useLayoutEffect} from 'react';
import {Drawer} from '@mantine/core';
import {IconArrowLeft,IconChevronDown,IconChevronRight,IconPlus} from '@tabler/icons-react';
import {amount,decimal,goalIssue,progress,signed,team,tokenLabel} from './scores';
import type {Goal,GoalDraft,GoalEntry,Scoreboard} from './scores';
import type {Room} from './api';
import type {Workspace} from './workspace';
import './scores.css';

function GoalForm({entry,finish,model,clear,setClear}:{entry:GoalEntry;finish:(id:string)=>void;model:Workspace;clear:boolean;setClear:(value:boolean)=>void}){
  const [,set]=useState(0);const render=()=>set(n=>n+1);
  const scroll=useRef<HTMLDivElement>(null);
  const reveal=()=>{
    const el=document.activeElement;
    if(el&&scroll.current?.contains(el))el.scrollIntoView({block:'nearest'});
  };
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(reveal);
    if(scroll.current)observer.observe(scroll.current);
    return ()=>observer.disconnect();
  },[]);
  const d=entry.values;
  const change=(value:Partial<GoalDraft>)=>{if(!entry.locked){setClear(false);Object.assign(d,value);entry.error='';render();}};
  const issue=goalIssue(d);
  const submit=async()=>{
    const pending=entry.submit(model);render();const id=await pending;
    if(id)finish(id);else render();
  };
  return <>
    <div ref={scroll} className="score-scroll score-form" onFocus={()=>requestAnimationFrame(reveal)}>
      <p>작업실 구성원에게 공개되고 협업 요청에 포함됩니다.</p>
      <fieldset disabled={entry.locked}>
        <label>목표 이름<input autoFocus value={d.name} onChange={e=>change({name:e.target.value})} placeholder="예시 · 남은 오류 수"/></label>
        <div className="goal-numbers">
          <label>시작값<input inputMode="decimal" value={d.baseline} onChange={e=>change({baseline:e.target.value})}/></label>
          <label>목표값<input inputMode="decimal" value={d.target} onChange={e=>change({target:e.target.value})}/></label>
          <label>단위<input value={d.unit} onChange={e=>change({unit:e.target.value})}/></label>
        </div>
        <label>평가 기준<textarea rows={4} value={d.criterion} onChange={e=>change({criterion:e.target.value})} placeholder="어떤 근거로 변화를 확인하나요?"/></label>
      </fieldset>
      <p>등록 후 이 화면에서 수정·삭제할 수 없습니다.</p>
      {entry.dirty&&!entry.locked&&<button className="clear-goal" onClick={()=>{if(clear)entry.reset();setClear(!clear);}}>{clear?'입력 내용 삭제 확인':'입력 초기화'}</button>}
    </div>
    <footer className="score-footer">
      {entry.error&&<p role="alert">{entry.error}</p>}
      <div>
        <span role="status">{issue||(decimal(d.target)>decimal(d.baseline)?'높을수록 좋음':'낮을수록 좋음')}</span>
        <button className="score-submit" disabled={!!issue||entry.busy} onClick={submit}>
          {entry.busy?'확인 중':entry.receipt?'다시 불러오기':entry.request.pending?'같은 요청 확인':'목표 등록'}
        </button>
      </div>
    </footer>
  </>;
}
const chevron=(open:boolean)=>open?<IconChevronDown size={14}/>:<IconChevronRight size={14}/>;
function MetricRow({goal,open,toggle,board}:{goal:Goal;open:boolean;toggle:()=>void;board:Scoreboard}){
  const pct=progress(goal);
  const down=goal.target<goal.baseline;
  const events=board.evaluations.filter(e=>e.metric_id===goal.id);
  return <div className="score-item" data-goal={goal.id}>
    <button aria-expanded={open} className="score-row goal-row" onClick={toggle}>
      <strong>{goal.name}</strong><span>{amount(goal.value)} → {amount(goal.target)} {goal.unit}</span>
      <b data-sign={pct<0?'negative':'positive'}>{amount(pct)}%</b>{chevron(open)}
      <i style={{width:(Number.isFinite(pct)?Math.max(0,Math.min(100,pct)):0)+'%'}}/>
    </button>
    {open&&<div className="score-detail">
      <strong>{goal.name}</strong>
      <p>시작 {goal.baseline} · 현재 {goal.value} · 목표 {goal.target} {goal.unit}</p>
      <p>{down?'낮을수록 좋음':'높을수록 좋음'} · 시작값 대비 달성률</p>
      <p className="goal-criterion">{goal.criterion}</p>
      {!events.length?<p>평가 기록이 없습니다.</p>:events.map(e=><details key={e.id}>
        <summary>{new Date(e.created*1000).toLocaleDateString('ko-KR')} · {amount(e.old_value)} → {amount(e.value)} · {signed(e.points)}점</summary>
        <p>{e.evidence}</p>
      </details>)}
    </div>}
  </div>;
}
type Props={model:Workspace;live:Room;board:Scoreboard;onClose:()=>void};
export function ScorePanel({model,live,board,onClose}:Props){
  const entry=model.goalEntry;
  const owner=live.room.owner_id===model.owner;
  const [current,choose]=useState('');
  const [phase,step]=useState<Phase>('summary');
  const flow=board.flows.find(f=>f.id===current);
  const [adding,form]=useState(false);
  const [reset,askReset]=useState(false);
  const [sending,send]=useState(false);
  const goalButton=useRef<HTMLButtonElement>(null);
  const [active,expand]=useState('');
  const [created,mark]=useState('');
  const roster=team(live,board);
  const pane=useRef<HTMLDivElement>(null);
  const toggle=(key:string)=>expand(current=>current===key?'':key);
  const position=useRef(0);
  const close=()=>{
    if(sending||(current&&model.credits.get(current)?.busy)||(adding&&entry.busy))return;
    if(reset){askReset(false);return;}
    if(current){
      if(phase!=='summary'){step(phase==='confirm'?'form':'summary');return;}
      choose('');requestAnimationFrame(()=>{if(pane.current){
        pane.current.scrollTop=position.current;
        Array.from(pane.current.querySelectorAll<HTMLButtonElement>('[data-credit]')).find(b=>b.dataset.credit===current)?.focus({preventScroll:true});
      }});return;
    }
    if(adding){
      form(false);requestAnimationFrame(()=>goalButton.current?.focus({preventScroll:true}));return;
    }
    onClose();
  };
  const finish=(id:string)=>{
    askReset(false);form(false);mark(id);expand('goal:'+id);
    requestAnimationFrame(()=>{
      const button=Array.from(pane.current?.querySelectorAll<HTMLElement>('[data-goal]')??[])
        .find(e=>e.dataset.goal===id)?.querySelector('button');
      button?.focus({preventScroll:true});button?.scrollIntoView({block:'nearest'});
    });
  };
  const stage=reset?'reset':adding?'goal':current?current+phase:'board';
  const heading=usePanelBack(true,stage,close,!sending&&!(adding&&entry.busy));
  return <Drawer opened position="right" size={580} closeOnEscape={false} returnFocus={false} onClose={close} title={<div ref={heading} className="score-title">
    <button aria-label={current&&phase!=='summary'?'이전 단계':adding||current?'팀 성과로':'작업 기록으로'} onClick={close}><IconArrowLeft size={17}/></button>
    <span>{current?phase==='summary'?'완료 협업':phase==='form'?'기여도 평가':'평가 확인':adding?'목표 추가':'팀 성과'}</span><small>{live.room.name}</small>
  </div>} withCloseButton={!adding&&!current} closeButtonProps={{'aria-label':'성과 닫기'}}
    classNames={{content:'profile-sheet score-sheet',body:'profile-body'}}>
    {current?flow?<CreditPanel key={current} {...{model,live,board,flow,phase,step,reset,askReset,sending,send}}/>:<div className="score-scroll">최근 목록에서 벗어난 협업입니다.</div>:adding&&owner?<GoalForm clear={reset} setClear={askReset} entry={entry} model={model} finish={finish}/>:<div className="score-scroll" ref={pane}>
      <section>
        <h3>팀 목표 <span>{board.metrics.length}</span>{owner&&<button ref={goalButton} onClick={()=>form(true)}>
          <IconPlus size={14}/>{entry.locked?'등록 확인':entry.dirty?'이어서 작성':'목표 추가'}</button>}</h3>
        {created&&<p role="status">목표를 등록했습니다.</p>}
        {!board.metrics.length&&<p>{owner?'협업 요청에 넣을 평가 기준과 목표값을 설정하세요.':'작업실 관리자가 등록한 목표가 없습니다.'}</p>}
        {!!board.metrics.length&&<div className="score-row score-label goal-label"><span>이름</span><span>현재 → 목표</span><span>달성률</span></div>}
        {board.metrics.map(g=><MetricRow key={g.id} goal={g} board={board} open={active==='goal:'+g.id} toggle={()=>toggle('goal:'+g.id)}/>)}
      </section>
      <CreditList model={model} board={board} live={live} open={id=>{position.current=pane.current?.scrollTop??0;step('summary');choose(id);}}/>
      <section>
        <h3>작업자 <span>{roster.length}</span><small>작업실 전체 누적</small></h3>
        {!!roster.length&&<div className="score-row score-label"><span>이름</span><span>기여점</span><span>관측 토큰</span></div>}
        {roster.map(a=>{
          const key='agent:'+a.id,open=active===key;
          return <div key={key} className="score-item">
            <button className="score-row" aria-expanded={open} onClick={()=>toggle(key)}>
              <strong>{!a.current&&<small>이전 </small>}<CrewName agent={a}/></strong>
              <b data-sign={!a.awards||!a.points?'':a.points>0?'positive':'negative'}>{a.awards?signed(a.points):a.tasks?'미평가':'—'}</b>
              <span>{tokenLabel(a)}</span>{chevron(open)}
            </button>
            {open&&<div className="score-detail">
              <strong>{a.display}{!a.current&&' · 이전 작업자'}</strong>
              <p>완료 {a.completed}/{a.tasks}건 · 기여 배분 기록 {a.awards}건</p>
              <p>관측 {a.known_tokens||a.known_usage_tasks?a.known_tokens.toLocaleString()+' 토큰':'없음'} · 미보고 {a.unknown_usage_tasks}건</p>
              {board.evaluations.filter(e=>Object.hasOwn(e.shares,a.id)).map(e=><details key={e.id}>
                <summary>{board.metrics.find(g=>g.id===e.metric_id)?.name} · {amount(e.shares[a.id]*100)}% · {signed(e.points*e.shares[a.id])}점</summary>
                <p>{e.evidence}</p>
              </details>)}
            </div>}
          </div>;
        })}
        {!roster.length&&<p>아직 참여한 작업자가 없습니다.</p>}
        {roster.some(a=>a.unknown_usage_tasks&&(a.known_tokens||a.known_usage_tasks))&&<p className="score-partial">* 일부 작업이 토큰을 보고하지 않았습니다.</p>}
        {!!roster.length&&<details className="score-guide"><summary>집계 기준</summary>
          <p>기여점은 목표 변화에 배분 비율을 곱한 값입니다. 목표까지의 전체 변화는 100점입니다.</p>
          <p>토큰은 평가와 감사 작업을 포함합니다. —는 기록이 없다는 뜻입니다.</p>
        </details>}
      </section>
    </div>}
  </Drawer>;
}
