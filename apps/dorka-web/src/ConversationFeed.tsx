import {CrewName} from './Roster';
import {textShift} from './reading';
import {roomTags,fullName} from './identity';
import {answerPreview,answerTitleParts,collapsedText,foldAnswer} from './results';
import {ReadableText} from './ResultReader';
import {Fragment,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {IconArrowDown,IconArrowBackUp,IconChevronRight,IconChevronDown,IconFileDescription,IconMessages} from '@tabler/icons-react';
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
function AnswerTitle({text}:{text:string}){
  const [main,version]=answerTitleParts(text);
  return <><span className="answer-subject">{main}</span>{version&&<span className="answer-version">{version}</span>}</>;
}

function AnswerBody({text,title,preserve}:{text:string;title:string;preserve:(expanding:boolean)=>void}){
  const [open,setOpen]=useState(false);
  const [tall,setTall]=useState(false);
  const body=useRef<HTMLDivElement>(null);
  const id=useId();
  const long=foldAnswer(text)||tall;
  useLayoutEffect(()=>{
    const el=body.current;
    if(!el||long)return;
    const measure=()=>{
      const node=el.firstElementChild;
      if(node&&node.getBoundingClientRect().height>parseFloat(getComputedStyle(node).lineHeight)*4+1)setTall(true);
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[long,text]);
  const preview=long&&!open?answerPreview(text).replace(/\s+/g,' '):'';
  return <div className="answer-copy">
    {long&&<button className="feed-expand" aria-expanded={open} aria-controls={id}
      aria-label={open?'접기':'전체 읽기'} aria-description={open?title:preview}
      onClick={()=>{preserve(!open);setOpen(!open);}}>
      {!open&&<span dir="auto" className="feed-text" data-limited="true">{preview}</span>}
      <span className="answer-toggle">{open?'접기':'전체 읽기'}</span>
    </button>}
    <div ref={body} id={id} hidden={long&&!open}>{(!long||open)&&<ReadableText text={text}/>}</div>
  </div>;
}

function FeedText({text,preserve}:{text:string;preserve:()=>void}){
  const [open,setOpen]=useState(false);
  const long=text.length>500||text.split('\n',11).length>10;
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
  const previous=useRef<{position:ReadingPosition;button:HTMLButtonElement}|null>(null);
  const current=useRef('');
  const unseen=useRef(new Set<string>());
  const [shownRequest,showRequest]=useState<{room:string;task:string;message:string}|null>(null);
  const requestId=useId();
  const [jumpLabel,setJumpLabel]=useState('');
  const tags=useMemo(()=>room?roomTags(room):new Map<string,string>(),[room]);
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
  const pin=(key:string,expanding=false)=>{
    const area=root.current,anchor=locate(key);
    if(!area||!anchor)return;
    const offset=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top;
    memory.current.set(id,{...position(),key,offset:expanding?Math.max(0,Math.min(offset,area.clientHeight*.18)):offset,bottom:false,mark:undefined});
  };
  const first=room?.messages[0]?'m-'+room.messages[0].id:'';
  const jump=(key:string,button:HTMLButtonElement)=>{
    const area=root.current,anchor=locate(key);
    if(!area||!anchor)return;
    const bounds=anchor.getBoundingClientRect(),viewport=area.getBoundingClientRect();
    if(bounds.top>=viewport.top&&bounds.bottom<=viewport.bottom){
      anchor.focus({preventScroll:true});
      return;
    }
    previous.current={position:position(),button};
    area.scrollTop+=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top-12;
    anchor.focus({preventScroll:true});remember();
  };
  const returnToReading=()=>{
    const saved=previous.current;
    previous.current=null;restore(saved?.position);
    if(saved){
      const bounds=saved.button.getBoundingClientRect(),viewport=root.current?.getBoundingClientRect();
      const visible=viewport&&saved.button.isConnected&&bounds.bottom>viewport.top&&bounds.top<viewport.bottom;
      (visible?saved.button:locate(saved.position.key))?.focus({preventScroll:true});
    }
  };
  const linked=(task:Task,live:Room,compact=false)=>{
    const agent=agentFor(task,live);
    const view=taskCard(task,live);
    const done=!!publicAnswer(task);
    const activate=(button:HTMLButtonElement)=>{
      if(view.approvalId)onApproval(view.approvalId);
      else if(view.flowId)onProblem(view.flowId);
      else if(done)jump('a-'+task.id,button);
      else onOpen(task);
    };
    return <button className="feed-progress" key={task.id} onClick={e=>activate(e.currentTarget)} data-tone={view.color}>
      {!compact&&<span><CrewName agent={{name:task.agent_name||agent?.name||'에이전트',tag:tags.get(task.agent_id)}}/></span>}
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
                  {m.target_kind!=='all'&&recipient&&<span className="feed-to" dir="auto" title={recipient}>→ {m.target_id&&tags.has(m.target_id)?<CrewName agent={{name:m.target_name!,tag:tags.get(m.target_id)}}/>:recipient}{entry.linked.length?'에게':''}</span>}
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
          const previous=entries[index-1];
          const original=entry.unloaded;
          const revealed=!!original&&shownRequest?.room===id&&shownRequest.task===task.id&&shownRequest.message===original.id;
          const sourceLabel=original?.review?'최초 요청':'원 요청';
          const adjacent=!!entry.origin&&previous?.key===entry.origin;
          const title=adjacent&&previous.kind==='message'&&previous.message.body.trim()===task.title.trim()?'':task.title;
          return <article key={entry.key} data-entry={entry.key} tabIndex={-1} className="feed-answer" data-long-title={title.length>10}>
            <div className="feed-meta">
              {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
              <strong><CrewName agent={{name:task.agent_name||agent?.name||'에이전트',tag:tags.get(task.agent_id)}}/></strong>
              <Time value={entry.time}/>
              {entry.origin&&!adjacent?<button className="feed-origin" onClick={e=>jump(entry.origin,e.currentTarget)} aria-label={'원 요청으로 이동 · '+task.title}>
                <IconArrowBackUp size={14}/><AnswerTitle text={title||'원 요청'}/>
              </button>:original?<button className="feed-origin" aria-expanded={revealed}
                aria-label={sourceLabel+(revealed?' 접기 · ':' 펼치기 · ')+task.title}
                aria-controls={revealed?requestId:undefined} onClick={()=>{
                  pin(entry.key,!revealed);
                  showRequest(revealed?null:{room:id,task:task.id,message:original.id});
                }}>
                <IconChevronDown size={14} aria-hidden/><AnswerTitle text={title||sourceLabel}/>
              </button>:title&&<h3 title={title} aria-label={title}><AnswerTitle text={title}/></h3>}
              <button className="answer-detail" onClick={()=>onOpen(task)} title="작업 상세" aria-label="작업 상세" aria-description={task.title}>
                <IconFileDescription size={16} aria-hidden/>
              </button>
            </div>
            {revealed&&<div id={requestId} className="feed-original">
              <span>{sourceLabel}</span><div className="feed-text" dir="auto">{original.text}</div>
              {foldAnswer(original.text)&&<button type="button" onClick={()=>{
                pin(entry.key,true);
                locate(entry.key)?.querySelector<HTMLButtonElement>('.feed-origin')?.focus({preventScroll:true});
                showRequest(null);
              }}>요청 접고 답변 보기</button>}
            </div>}
            <AnswerBody preserve={expanding=>pin(entry.key,expanding)} text={entry.text} title={task.title}/>
          </article>;
        })}
      </div>
    </div>
    {jumpLabel&&<button className="feed-jump" aria-live="polite" onClick={returnToReading}>
      {previous.current?<IconArrowBackUp size={17}/>:<IconArrowDown size={17}/>}{jumpLabel}
    </button>}
  </div>;
}
