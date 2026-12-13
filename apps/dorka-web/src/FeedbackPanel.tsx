import {usePanelBack} from './useOverlayGuard';
import {useEffect,useRef,useState} from 'react';
import {Drawer} from '@mantine/core';
import {IconArrowLeft,IconChevronRight,IconRefresh} from '@tabler/icons-react';
import {PeerDesk,adjust,excerpts,dimensions,length,addImprovement,type Peer,type Source} from './feedback';
import {roomLabel} from './identity';
import type {Room,Task} from './api';
import type {Workspace} from './workspace';
import './feedback.css';

function QuotePicker({desk,done}:{desk:PeerDesk;done:()=>void}){
  const [source,select]=useState<Source>(desk.source);
  const [query,search]=useState('');
  const [offset,seek]=useState(0);
  const [range,pick]=useState<{start:number;end:number}|null>(null);
  const original=desk.page![source];
  const {found,next}=excerpts(original,query,offset);
  const quote=range?original.slice(range.start,range.end):'';
  const pane=useRef<HTMLDivElement>(null);
  useEffect(()=>{pane.current?.scrollTo(0,0);},[query,source,range,offset]);
  const boundary=(which:'start'|'end',direction:-1|1)=>{
    if(!range)return;
    const p=adjust(original,range[which],direction);
    if(which==='start'?p<range.end:p>range.start)pick({...range,[which]:p});
  };
  return <>
    <div ref={pane} className="score-scroll score-form peer-body">
      {!range?<><div className="credit-modes">{(['request','result'] as const).map(s=>
        <button key={s} aria-pressed={s===source} disabled={!desk.page?.[s]} onClick={()=>{select(s);seek(0);search('');}}>
          {s==='request'?'공개 요청':'공개 결과'}</button>)}</div>
        <input type="search" aria-label="근거 찾기" value={query} maxLength={120} placeholder="근거 찾기" onChange={e=>{seek(0);search(e.target.value);}}/>
        {!found.length&&<p role="status">일치하는 구간이 없습니다.</p>}
        {found.map(match=><button key={match.start} className="peer-match" onClick={()=>pick(match)}>
          <span>{original.slice(match.start,match.end)}</span><IconChevronRight size={14}/></button>)}
        <div className="peer-tools">
          {!!offset&&<button onClick={()=>seek(0)}>처음으로</button>}
          {!!next&&<button onClick={()=>seek(next)}>다음 구간</button>}
        </div>
      </>:<>
        <p>강조한 부분만 인용합니다.</p>
        <p className="peer-context">{Array.from(original.slice(Math.max(0,range.start-72),range.start)).slice(-35).join('')}<mark>{quote}</mark>{Array.from(original.slice(range.end,range.end+72)).slice(0,35).join('')}</p>
        <div className="peer-boundaries">
          {(['start','end'] as const).map(k=><div key={k}><span>{k==='start'?'시작':'끝'}</span>
            {([-1,1] as const).map(dir=><button key={dir} aria-label={(k==='start'?'시작':'끝')+(dir<0?' 앞으로':' 뒤로')}
              disabled={dir<0?range[k]===(k==='start'?0:adjust(original,range.start,1)):range[k]===(k==='end'?original.length:adjust(original,range.end,-1))}
              onClick={()=>boundary(k,dir)}>{dir<0?'−1':'+1'}</button>)}</div>)}
        </div>
      </>}
    </div>
    {range&&<footer className="score-footer"><div><button onClick={()=>pick(null)}>다시 선택</button>
      <span>{length(quote.trim())}/2,000자</span>
      <button className="score-submit" disabled={!quote.trim()||length(quote.trim())>2000} onClick={()=>{desk.source=source;desk.quote=quote.trim();done();}}>인용 적용</button>
    </div></footer>}
  </>;
}

type Props={task:Task;live:Room;model:Workspace;onClose:()=>void;onRequest:()=>void};
export function FeedbackPanel({task,live,model,onClose,onRequest}:Props){
  const [desk]=useState(()=>model.peers.get(task.id)??new PeerDesk(task.id,live.room.id,model.owner));
  const [,set]=useState(0);const render=()=>set(n=>n+1);
  const [selected,expand]=useState('');
  const [append,adding]=useState(false);
  const [reset,ask]=useState(false);
  const pane=useRef<HTMLDivElement>(null);
  const work=async(job:Promise<unknown>)=>{render();await job;render();};
  useEffect(()=>{
    model.peers.set(task.id,desk);
    if(!desk.locked)void work(desk.read(model));
    return ()=>{if(!desk.dirty&&model.peers.get(task.id)===desk)model.peers.delete(task.id);};
  },[desk,model,task.id]);
  const page=desk.page,mode=desk.mode;
  const worker=roomLabel(live,task.agent_id,task.agent_name||'작업자');
  const human=task.requester_name||(page?.requester_id===model.owner?'나':'요청자');
  const label=(p:Peer)=>(p.subject_kind==='agent'?worker:human)+' · '+dimensions[p.dimension];
  useEffect(()=>{
    pane.current?.scrollTo(0,0);ask(false);
    const observer=new ResizeObserver(()=>{const field=document.activeElement;if(field&&pane.current?.contains(field))field.scrollIntoView({block:'nearest'});});
    if(pane.current)observer.observe(pane.current);
    return ()=>observer.disconnect();
  },[mode]);
  const close=()=>{
    if(desk.busy||append)return;
    if(reset){ask(false);return;}
    if(mode==='list'||desk.locked){
      if(!desk.dirty)model.peers.delete(task.id);
      onClose();return;
    }
    desk.mode=mode==='quote'?'give':'list';desk.error='';render();
  };
  const write=()=>{desk.mode='give';desk.notice=desk.error='';render();};
  const appendIdea=async(item:Peer)=>{
    if(append)return;
    adding(true);desk.error='';
    try{if(await addImprovement(model,desk,item))onRequest();}
    catch(e){desk.error=e instanceof Error?e.message:'초안을 확인하세요.';}
    finally{adding(false);render();}
  };
  const share=async()=>{
    if(desk.busy)return;
    const id=desk.dispute?.id;
    await work(desk.submit(model));
    if(desk.mode==='list'){
      expand(id??desk.page?.items[0]?.id??'');
      void model.refreshAfterWrite().catch(()=>{});
    }
  };
  const canWrite=!!(page?.request||page?.result);
  const issue=desk.issue();
  const heading=usePanelBack(true,reset?'reset':mode,close,!desk.busy&&!append);
  return <Drawer opened returnFocus={false} closeOnEscape={false} onClose={close} withCloseButton={false} position="right" size={492}
    classNames={{content:'profile-sheet score-sheet peer-sheet',body:'profile-body'}}
    title={<div ref={heading} className="score-title">
      <button aria-label={mode==='list'?'작업 상세로':desk.locked?'피드백 닫기':'피드백 이전 단계'} onClick={close}><IconArrowLeft size={17}/></button>
      <span>{{list:'동료 피드백',give:'피드백 작성',dispute:'이의 의견',quote:'근거 인용'}[mode]}</span>
      <small>{task.title}</small>
      {mode==='list'&&<button disabled={desk.loading} onClick={()=>void work(desk.read(model))} aria-label="피드백 새로고침"><IconRefresh size={16}/></button>}
    </div>}>
    {page&&mode==='quote'?<QuotePicker desk={desk} done={close}/>:mode==='list'||!page?<><div className="score-scroll peer-body" key="list" ref={pane}>
      <h3>이 작업의 의견 <span>{page?.total??'—'}</span></h3>
      <p>작업실에 공유됩니다. 기여점에는 합산하지 않습니다.</p>
      {desk.error&&<p role="alert">{desk.error}</p>}
      {desk.notice&&<p role="status">{desk.notice}</p>}
      {desk.loading&&!page&&<p>피드백 확인 중</p>}
      {page&&!page.total&&<p>아직 의견이 없습니다.</p>}
      {page?.items.map(item=>{
        const open=selected===item.id;
        return <section key={item.id}>
          <button className="credit-row" aria-expanded={open} onClick={()=>expand(open?'':item.id)}>
            <strong>{label(item)}</strong><span className="peer-glance">{item.improvement}</span><span>{item.author_kind==='agent'?'자동 검토':'사람'}</span>
            {!!item.disputes.length&&<span data-active="true">이의 {item.disputes.length}</span>}
            <b>{item.rating}/5</b><IconChevronRight size={14}/>
          </button>
          {open&&<div className="score-detail">
            <p>{label(item)} · 작성 {item.author_name||'이전 구성원'} · {new Date(item.created*1000).toLocaleDateString('ko-KR')}</p>
            <h3>{item.source==='request'?'공개 요청':item.source==='result'?'공개 결과':'근거'}</h3>
            <p className="peer-quote">{item.evidence||'공개 원문에서 확인할 수 없는 인용입니다.'}</p>
            <h3>개선안</h3><p>{item.improvement}</p>
            {item.disputes.map(d=><div key={d.id}><h3>이의 의견 · {d.author_name||'이전 구성원'}</h3><p>{d.text}</p></div>)}
            <div className="peer-tools">
              <button disabled={append||!!desk.response&&desk.dispute?.id!==item.id} onClick={()=>{desk.notice=desk.error='';desk.dispute=item;desk.mode='dispute';render();}}>이의 의견 추가</button>
              <button disabled={append} onClick={()=>void appendIdea(item)}>개선안 초안에 추가</button>
            </div>
          </div>}
        </section>;
      })}
      {page?.next_cursor&&<button disabled={desk.loading} onClick={()=>void work(desk.read(model,true))}>이전 의견 더 보기</button>}
    </div>
    {page&&<footer className="score-footer"><div>
      {!canWrite&&<span>인용할 공개 원문이 없습니다.</span>}
      {desk.response&&desk.dispute&&<button onClick={()=>{desk.mode='dispute';render();}}>이의 이어쓰기</button>}
      <button className="score-submit" onClick={write} disabled={!canWrite||desk.loading}>{desk.rating||desk.quote||desk.suggestion?'이어서 작성':'피드백 작성'}</button>
    </div></footer>}</>:<>
      <div className="score-scroll score-form peer-body" key={mode} ref={pane}>
        <fieldset disabled={desk.locked}>
          {mode==='give'?<>
            <div className="credit-modes">
              {(['agent','human'] as const).map(kind=><button key={kind} aria-pressed={desk.subject===kind}
                onClick={()=>{if(desk.subject===kind)return;desk.subject=kind;desk.dimension=kind==='human'?'delegation':'execution';render();}}>
                {kind==='human'?'요청자 · '+human:'수행자 · '+worker}
              </button>)}
            </div>
            <label>평가 항목<select value={desk.dimension} onChange={e=>{desk.dimension=e.target.value as keyof typeof dimensions;render();}}>
              {Object.entries(dimensions).map(([k,v])=><option key={k} value={k}>{v}</option>)}
            </select></label>
            <div className="peer-rating" role="group" aria-label="점수">
              {[1,2,3,4,5].map(n=><button key={n} aria-pressed={desk.rating===n} onClick={()=>{desk.rating=n;render();}}>{n}점</button>)}
            </div>
            <div className="peer-tools"><span>1 개선 필요 · 5 우수</span><button onClick={()=>{desk.mode='quote';render();}}>근거 찾기<IconChevronRight size={14}/></button></div>
            {desk.quote&&<p className="peer-quote">{desk.quote}</p>}
            <label>다음 작업 개선안<textarea rows={4} placeholder="다음에 바꿀 행동을 적어 주세요." value={desk.suggestion}
              onChange={e=>{desk.suggestion=e.target.value;render();}}/></label>
          </>:<>
            <p>{desk.dispute&&label(desk.dispute)} · {desk.dispute?.rating}/5</p>
            <p className="peer-quote">{desk.dispute?.evidence}</p>
            <p>{desk.dispute?.improvement}</p>
            <label>이의 의견<textarea rows={5} placeholder="다른 근거나 보완할 내용을 적어 주세요." value={desk.response}
              onChange={e=>{desk.response=e.target.value;render();}}/></label>
            <p>원래 평가와 함께 공개됩니다. 자동 재심은 진행되지 않습니다.</p>
          </>}
          {(mode==='give'?desk.rating>0||desk.quote||desk.suggestion:desk.response)&&<button className="peer-reset" onClick={()=>{
            if(!reset){ask(true);return;}
            if(mode==='give'){desk.suggestion=desk.quote='';desk.rating=0;}
            else{desk.dispute=null;desk.response='';}
            close();
          }}>{reset?'입력 내용 삭제 확인':'입력 초기화'}</button>}
        </fieldset>
      </div>
      <footer className="score-footer">{desk.error&&<p role="alert">{desk.error}</p>}
        <div><span role="status">{desk.locked?'기존 요청 유지':issue||'작업실 구성원에게 공개됩니다.'}</span>
          <button className="score-submit" disabled={desk.busy||!!issue&&!desk.locked} onClick={share}>
            {desk.receipt?'다시 불러오기':desk.request.pending?'같은 요청 확인':mode==='dispute'?'의견 공유':'피드백 공유'}
          </button>
        </div>
      </footer>
    </>}
  </Drawer>;
}
