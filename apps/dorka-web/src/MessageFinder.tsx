import {Button,Drawer,TextInput} from '@mantine/core';
import {IconArrowLeft,IconSearch} from '@tabler/icons-react';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Transport} from './api';
import {MessageSearch,type Hit} from './message-search';
import {onInputEnter} from './enter';
import './message-finder.css';

const date=new Intl.DateTimeFormat('ko-KR',{month:'2-digit',day:'2-digit'});
const clock=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false});
function calendarDay(when:Date){
  const day=date.format(when).replace(/\. /g,'.').replace(/\.$/,'');
  return when.getFullYear()===new Date().getFullYear()?day:when.getFullYear()+'.'+day;
}
function SentAt({value,detail=false,timeOnly=false}:{value:number;detail?:boolean;timeOnly?:boolean}){
  const when=new Date(value*1000);
  const day=timeOnly||when.toDateString()===new Date().toDateString()?'':calendarDay(when);
  return <time title={when.toLocaleString('ko-KR')} dateTime={when.toISOString()}>
    {day&&detail?day+' '+clock.format(when):day||clock.format(when)}
  </time>;
}

function Excerpt({body,match}:{body:string;match?:string}){
  if(!match)return <>{body}</>;
  const at=body.indexOf(match);
  return <>{body.slice(0,at)}<mark>{match}</mark>{body.slice(at+match.length)}</>;
}

type Props={room:string;name:string;owner:string;api:Transport;close:()=>void;onExpired:()=>void};
export function MessageFinder({room,name,owner,api,close,onExpired}:Props){
  const [,redraw]=useState(0);
  const [model]=useState(()=>new MessageSearch(api,room,()=>redraw(v=>v+1)));
  const area=useRef<HTMLDivElement>(null);
  const back=useRef<HTMLButtonElement>(null);
  const prior=useRef<{id:string;top:number}|null>(null);
  const {results,context,busy}=model;
  const sharedDay=context&&context.rows.every(r=>new Date(r.created*1000).toDateString()===new Date(context.hit.created*1000).toDateString())?
    calendarDay(new Date(context.hit.created*1000)):'';
  useEffect(()=>()=>model.cancel(),[model]);
  useLayoutEffect(()=>{
    const el=area.current;
    if(!el)return;
    if(context){
      back.current?.focus({preventScroll:true});
      const mark=el.querySelector('mark');
      if(mark)el.scrollTop+=mark.getBoundingClientRect().top-el.getBoundingClientRect().top-el.clientHeight*.35;
    }else if(prior.current){
      const saved=prior.current;
      el.scrollTop=saved.top;
      const row=Array.from(el.querySelectorAll<HTMLButtonElement>('button[data-hit]')).find(b=>b.dataset.hit===saved.id);
      row?.focus({preventScroll:true});
      row?.scrollIntoView({block:'nearest'});
      prior.current=null;
    }else el.scrollTop=0;
  },[context,results]);
  const search=(direction:'new'|'older'|'newer'='new')=>{
    prior.current=null;
    void model.search(direction)?.catch(onExpired);
  };
  const open=(hit:Hit)=>{
    if(busy)return;
    prior.current={id:hit.id,top:area.current?.scrollTop??0};
    void model.open(hit)?.catch(onExpired);
  };
  const change=(s:string)=>{prior.current=null;model.change(s);};
  const blank=!model.input.trim();
  const heading=context?<button ref={back} className="find-back" onClick={()=>model.back()}>
    <IconArrowLeft size={16}/>검색 결과</button>:'메시지 검색';
  const inline=(s:string)=>s.replace(/\s+/g,'\u00a0');
  return <Drawer opened closeOnEscape={!context} returnFocus={false} onClose={close} position="right" size={520} title={heading}
    classNames={{content:'finder-sheet',body:'finder-body'}} closeButtonProps={{'aria-label':'메시지 검색 닫기'}}
    onKeyDownCapture={e=>{if(context&&e.key==='Escape'&&!e.nativeEvent.isComposing){e.stopPropagation();model.back();}}}>
    <div className="find-scope"><strong title={name}>{name}</strong>
      <span>{sharedDay?sharedDay+' · 앞뒤 메시지만':context?'앞뒤 메시지 포함 · 작업 결과 제외':'메시지 · 작업 요청'}</span>
    </div>
    {!context&&<div className="find-form" role="search">
      <TextInput type="search" data-autofocus aria-label="이 방의 메시지 검색" placeholder="메시지 내용"
        enterKeyHint="search" autoComplete="off" maxLength={160} leftSection={<IconSearch size={15}/>}
        value={model.input} onChange={e=>change(e.currentTarget.value)} onKeyDown={onInputEnter(()=>search(),blank||busy)}/>
      <Button onClick={()=>search()} disabled={blank||busy}>검색</Button>
    </div>}
    {model.error&&<p className="find-error" role="alert">{model.error}</p>}
    <div className="find-scroll" ref={area} aria-busy={busy}>
      {context?context.rows.map(row=><article key={row.id} data-current={row.id===context.hit.id}
        data-inline={row.body.length<=60&&!row.body.includes('\n')}>
        <header><strong>{row.sender_id===owner?'나':row.sender_name}</strong><SentAt value={row.created} detail timeOnly={!!sharedDay}/></header>
        <div className="feed-text" dir="auto"><Excerpt body={row.body} match={row.id===context.hit.id?context.hit.match:undefined}/></div>
      </article>):results?.results.map(hit=><button className="find-hit" key={hit.id} data-hit={hit.id}
        aria-disabled={busy} aria-label={[hit.sender_id===owner?'나':hit.sender_name,hit.prefix+hit.match+hit.suffix,new Date(hit.created*1000).toLocaleString('ko-KR')].join(' · ')} onClick={()=>open(hit)}>
        <strong>{hit.sender_id===owner?'나':hit.sender_name}</strong>
        <span className="find-copy"><span><bdi>{inline(hit.prefix)}</bdi></span><mark>{inline(hit.match)}</mark><span>{inline(hit.suffix)}</span></span>
        <SentAt value={hit.created}/>
      </button>)}
      {!context&&!busy&&!model.error&&!results?.results.length&&<p className="find-empty" role="status">
        {results?'일치하는 메시지가 없습니다.':'에이전트 답변은 작업 기록에서 찾을 수 있습니다.'}
      </p>}
    </div>
    {!context&&<div className="find-pager">
      {!!model.offset&&<button disabled={busy} onClick={()=>search('newer')}>이후 결과</button>}
      <span role="status">{busy?'불러오는 중…':results?.results.length?
        (model.offset||results.next_before?model.offset+1+'–'+(model.offset+results.results.length):results.results.length+'건'):''}</span>
      {!!results?.next_before&&<button disabled={busy} onClick={()=>search('older')}>이전 결과</button>}
    </div>}
  </Drawer>;
}
