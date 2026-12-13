import {textShift} from './reading';
import {tagsFor,fullName} from './identity';
import {answerPreview,collapsedText} from './results';
import {ReadableText} from './ResultReader';
import {Fragment,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {IconArrowDown,IconArrowBackUp,IconChevronRight,IconMessages} from '@tabler/icons-react';
import type {ReactNode} from 'react';
import type {Room,Task} from './api';
import type {Workspace} from './workspace';
import {publicAnswer,timelineEntries,visibleAnchor} from './timeline';
import type {ReadingPosition} from './timeline';
import {taskCard} from './cards';
import {characterImage} from './characters';
import {WorkCard} from './WorkCards';
import './timeline.css';

type Props={
  model:Workspace;room:Room|null;children:ReactNode;
  onOpen:(task:Task)=>void;onApproval:(id:string)=>void;onProblem:(id:string)=>void;
  earlier:()=>void;
};
const format=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false});
function Time({value}:{value:number}){
  if(!value)return null;
  const date=new Date(value*1000);
  return <time title={date.toLocaleString('ko-KR')} dateTime={date.toISOString()}>{format.format(date)}</time>;
}
function agentFor(task:Task,room:Room){
  return room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
}
function FeedText({text,large=false,preserve}:{text:string;large?:boolean;preserve:()=>void}){
  const [open,setOpen]=useState(false);
  const long=text.length>(large?720:500)||text.split('\n',11).length>10;
  if(large)return <div className="answer-copy">
    {long&&<button className="feed-expand" aria-expanded={open} onClick={()=>{preserve();setOpen(!open);}}>{open?'접기':'전체 읽기'}</button>}
    {long&&!open?<div className="feed-text" data-limited="true" dir="auto">{answerPreview(text)}</div>:<ReadableText text={text}/>}
  </div>;
  return <>
    <div className="feed-text" data-limited={long&&!open} dir="auto">
      {long&&!open?collapsedText(text,500):text}
    </div>
    {long&&<button className="feed-expand" aria-expanded={open} onClick={()=>{preserve();setOpen(!open);}}>{open?'접기':'전체 읽기'}</button>}
  </>;
}
export function Timeline({model,room,children,onOpen,onApproval,onProblem,earlier}:Props){
  const id=room?.room.id??'';
  const root=useRef<HTMLDivElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const memory=useRef(new Map<string,ReadingPosition>());
  const applied=useRef(-1);
  const measured=useRef('');
  const dimensions=(el:HTMLElement)=>[el.clientWidth,el.clientHeight,el.scrollHeight].join('/');
  const previous=useRef<ReadingPosition|null>(null);
  const current=useRef('');
  const unseen=useRef(new Set<string>());
  const [jumpLabel,setJumpLabel]=useState('');
  const tags=useMemo(()=>tagsFor(room?.members.filter(m=>m.kind==='agent').map(m=>m.profile)??[]),[room]);
  const identity=(name:string,id?:string)=>fullName({name,tag:id?tags.get(id):undefined});
  const entries=useMemo(()=>room?timelineEntries(room):[],[room]);

  const items=()=>root.current!.querySelectorAll<HTMLElement>('[data-entry]');
  const position=()=>visibleAnchor(root.current!,items());
  const locate=(key:string)=>Array.from(items()).find(item=>item.dataset.entry===key);
  const remember=(persisted?:ReadingPosition)=>{
    if(!root.current||current.current!==id||!id)return;
    measured.current=dimensions(root.current);
    applied.current=root.current.scrollTop;
    const pos=persisted??position();
    memory.current.set(id,pos);
    // The jump control takes up a row. Removing it on a temporary clamp
    // changes the available height and can prevent restoring the last lines.
    if(pos.bottom)unseen.current.delete(id);
    setJumpLabel(previous.current?'읽던 곳으로':pos.bottom?'':unseen.current.has(id)?'새 메시지':'최신으로');
  };
  const restore=(saved?:ReadingPosition)=>{
    const area=root.current;
    if(!area)return;
    if(!saved||saved.bottom)area.scrollTop=area.scrollHeight;
    else{
      const anchor=locate(saved.key);
      if(anchor){
        const top=area.getBoundingClientRect().top;
        const shift=textShift(anchor,top,saved.mark);
        area.scrollTop+=shift??(anchor.getBoundingClientRect().top-top-saved.offset);
        // Do not promote a clamp during unfolding into a decision to follow new messages.
        if(shift!==undefined){
          const all=items();
          remember({...saved,tail:all[all.length-1]?.dataset.entry??''});
          return;
        }
      }else area.scrollTop=saved.scroll;
    }
    remember();
  };
  useLayoutEffect(()=>{
    if(current.current!==id){current.current=id;previous.current=null;setJumpLabel('');}
    if(!id)return;
    const saved=memory.current.get(id);
    const tail=entries.at(-1)?.key;
    if(saved&&!saved.bottom&&tail&&tail!==saved.tail)unseen.current.add(id);
    restore(saved);
  },[entries,id]);
  useLayoutEffect(()=>{
    if(!root.current||!content.current||!id)return;
    const observer=new ResizeObserver(()=>{
      if(current.current===id)restore(memory.current.get(id));
    });
    observer.observe(root.current);observer.observe(content.current);
    return ()=>observer.disconnect();
  },[id]);
  const pin=(key:string)=>{
    const area=root.current,anchor=locate(key);
    if(!area||!anchor)return;
    const offset=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top;
    memory.current.set(id,{...position(),key,offset,bottom:false,mark:undefined});
  };
  const first=room?.messages[0]?'m-'+room.messages[0].id:'';
  const jump=(key:string)=>{
    const area=root.current,anchor=locate(key);
    if(!area||!anchor)return;
    const bounds=anchor.getBoundingClientRect(),viewport=area.getBoundingClientRect();
    if(bounds.top>=viewport.top&&bounds.bottom<=viewport.bottom){
      anchor.focus({preventScroll:true});
      return;
    }
    previous.current=position();
    area.scrollTop+=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top-12;
    anchor.focus({preventScroll:true});remember();
  };
  const returnToReading=()=>{
    const saved=previous.current;
    previous.current=null;restore(saved??undefined);
    if(saved)locate(saved.key)?.focus({preventScroll:true});
  };
  const linked=(task:Task,live:Room,compact=false)=>{
    const agent=agentFor(task,live);
    const view=taskCard(task,live);
    const done=!!publicAnswer(task);
    const activate=()=>{
      if(view.approvalId)onApproval(view.approvalId);
      else if(view.flowId)onProblem(view.flowId);
      else if(done)jump('a-'+task.id);
      else onOpen(task);
    };
    return <button className="feed-progress" key={task.id} onClick={activate} data-tone={view.color}>
      {!compact&&<span>{identity(agent?.name||task.agent_name||'에이전트',task.agent_id)}</span>}
      <span className="card-state">{done&&!view.approvalId&&!view.flowId?'답변 보기':view.label}</span><IconChevronRight size={14}/>
    </button>;
  };
  return <div className="timeline live-feed">
    <div ref={root} className="feed-scroll" role="region" aria-label="대화 기록" tabIndex={0} onScroll={e=>{
      // A resize can clamp scrollTop before ResizeObserver runs. Preserve the
      // previous anchor instead of recording that intermediate browser position.
      if(measured.current!==dimensions(e.currentTarget))restore(memory.current.get(id));
      else if(applied.current!==e.currentTarget.scrollTop)remember();
    }}>
      <div className="chat-column" ref={content}>
        {children}
        {room&&entries.map((entry,index)=>{
          if(entry.kind==='message'){
            const m=entry.message;
            const me=m.sender_id===model.owner;
            const next=entries[index+1];
            const links=entry.linked.filter(t=>next?.kind!=='answer'||next.task.id!==t.id||taskCard(t,room).flowId);
            const recipient=m.target_name&&identity(m.target_name,m.target_id);
            const compact=links.length===1&&m.target_kind==='agent'&&!!m.target_name&&m.target_id===links[0].agent_id;
            return <Fragment key={entry.key}>
            {entry.key===first&&model.hasEarlier&&<button className="feed-earlier" disabled={model.olderPending}
              onClick={()=>{pin(first);earlier();}}>
              <IconMessages size={16}/>{model.olderPending?'이전 대화 불러오는 중':'이전 대화 더 보기'}
            </button>}
            <article data-entry={entry.key} tabIndex={-1} className="feed-message" data-mine={me}>
              <div className="feed-bubble" data-inline={!m.body.includes('\n')&&m.body.length<=64&&!links.length}>
                <div className="feed-meta">
                  <strong>{me?'나':m.sender_name}</strong>
                  {m.target_kind!=='all'&&recipient&&<span className="feed-to" dir="auto" title={recipient}>→ {recipient}{entry.linked.length?'에게':''}</span>}
                  {!!entry.linked.length&&<span className="feed-request">요청</span>}
                  {compact&&linked(links[0],room,true)}
                  <Time value={entry.time}/>
                </div>
                <FeedText preserve={()=>pin(entry.key)} text={m.body}/>
                {!compact&&!!links.length&&<div className="feed-linked">{links.map(t=>linked(t,room))}</div>}
              </div>
            </article></Fragment>;
          }
          const task=entry.task;
          if(entry.kind==='task')return <div key={entry.key} data-entry={entry.key} tabIndex={-1}>
            <WorkCard task={task} room={room} onOpen={()=>onOpen(task)} onApproval={onApproval} onProblem={onProblem}/>
          </div>;
          const agent=agentFor(task,room);
          return <article key={entry.key} data-entry={entry.key} tabIndex={-1} className="feed-answer">
            <div className="feed-meta">
              {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
              <strong>{identity(task.agent_name||agent?.name||'에이전트',task.agent_id)}</strong>
              <Time value={entry.time}/>
              <button onClick={()=>onOpen(task)}>작업 상세<IconChevronRight size={15}/></button>
            </div>
            {entry.origin&&entries[index-1]?.key===entry.origin?null:entry.origin?<button className="feed-origin" onClick={()=>jump(entry.origin)} aria-label={'원 요청으로 이동 · '+task.title}>
              <IconArrowBackUp size={16}/><span>{task.title}</span>
            </button>:<h3>{task.title}</h3>}
            <FeedText preserve={()=>pin(entry.key)} text={entry.text} large/>
          </article>;
        })}
      </div>
    </div>
    {jumpLabel&&<button className="feed-jump" aria-live="polite" onClick={returnToReading}>
      {previous.current?<IconArrowBackUp size={17}/>:<IconArrowDown size={17}/>}{jumpLabel}
    </button>}
  </div>;
}
