import {CrewName} from './Roster';
import {textShift} from './reading';
import {roomTags,fullName} from './identity';
import {Modal,Button} from '@mantine/core';
import {attachResult,resultPlan,answerPreview,answerTitleParts,collapsedText,foldAnswer} from './results';
import {ReadableText} from './ResultReader';
import {Fragment,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {IconArrowDown,IconArrowBackUp,IconChevronRight,IconChevronDown,IconFileDescription,IconMessages,IconPaperclip,IconQuote} from '@tabler/icons-react';
import type {ReactNode} from 'react';
import type {Room,Task} from './api';
import type {Workspace} from './workspace';
import {publicAnswer,timelineEntries,visibleAnchor} from './timeline';
import type {ReadingPosition} from './timeline';
import {taskCard,approvalContext} from './cards';
import {characterImage} from './characters';
import {WorkCard} from './WorkCards';
import './timeline.css';

type Props={
  model:Workspace;room:Room|null;children:ReactNode;
  onOpen:(task:Task)=>void;onApproval:(id:string)=>void;onProblem:(id:string)=>void;
  earlier:()=>void;onRequest:()=>void;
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

function AnswerBody({text,title,frame}:{text:string;title:string;frame:(target:HTMLElement)=>void}){
  const [open,setOpen]=useState(false);
  const [tall,setTall]=useState(false);
  const body=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  const tail=useRef<HTMLButtonElement>(null);
  const changing=useRef(false);
  const [showTail,setShowTail]=useState(false);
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
  useLayoutEffect(()=>{
    const el=body.current,button=toggle.current;
    if(!el||!button)return;
    const area=el.closest('.feed-scroll');
    if(!area)return;
    const focusVisible=()=>{
      const header=button.getBoundingClientRect(),bounds=area.getBoundingClientRect();
      const offscreen=header.top<bounds.top-1||header.bottom>bounds.bottom+1;
      (open&&offscreen?el:button).focus({preventScroll:true});
    };
    if(changing.current){
      changing.current=false;
      frame(open?el:button);
      focusVisible();
    }
    if(!open)return;
    const measure=()=>{
      // A wrapped title or expanded request can separate even a short
      // answer from its disclosure by a full viewport.
      const visible=el.getBoundingClientRect().bottom-button.getBoundingClientRect().top>area.clientHeight;
      if(!visible&&tail.current&&document.activeElement===tail.current)focusVisible();
      setShowTail(visible);
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);observer.observe(area);
    const card=el.closest('.feed-answer');
    if(card)observer.observe(card);
    return ()=>observer.disconnect();
  },[open]);
  const change=()=>{changing.current=true;setOpen(!open);};
  const preview=long&&!open?answerPreview(text).replace(/\s+/g,' '):'';
  return <div className="answer-copy">
    {long&&<button ref={toggle} className="feed-expand" aria-expanded={open} aria-controls={id}
      aria-label={open?'접기':'전체 읽기'} aria-description={open?title:preview}
      onClick={change}>
      {!open&&<span dir="auto" className="feed-text" data-limited="true">{preview}</span>}
      <span className="answer-toggle">{open?'접기':'전체 읽기'}</span>
    </button>}
    <div ref={body} id={id} hidden={long&&!open} tabIndex={open?-1:undefined} role={open?'group':undefined} aria-label={open?title:undefined}>{(!long||open)&&<ReadableText text={text}/>}</div>
    {open&&showTail&&<button ref={tail} type="button" className="answer-collapse" aria-controls={id}
      aria-description={title} onClick={change}>답변 접기</button>}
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
function QuickReference({model,task,onRequest,onOpen}:Pick<Props,'model'|'onRequest'|'onOpen'>&{task:Task}){
  const [busy,lock]=useState(false);
  const [notice,say]=useState('');
  const [confirmation,confirm]=useState('');
  const button=useRef<HTMLButtonElement>(null);
  const plan=resultPlan(model,task);
  const reset=()=>{confirm('');say('');};
  const attach=async()=>{
    if(busy)return;
    if(plan.long){onOpen(task);return;}
    if(plan.reason){say(plan.reason);return;}
    if(plan.changes&&confirmation!==plan.key){confirm(plan.key);return;}
    lock(true);
    try{
      if(await attachResult(model,task,confirmation)){reset();onRequest();}
    }catch(e){say(e instanceof Error?e.message:'초안에 붙이지 못했습니다.');}
    finally{lock(false);}
  };
  const label=plan.long?'부분 선택':plan.already?'참조 중':'답변 참조';
  const changed=!!confirmation&&confirmation!==plan.key;
  return <>
    <button className="answer-reference" aria-label={label} aria-description={task.title} ref={button}
      title={label} disabled={busy} onClick={()=>void attach()}>
      <IconQuote size={15}/><span>{label}</span>
    </button>
    <Modal opened={!!confirmation||!!notice} onClose={()=>{reset();button.current?.focus({preventScroll:true});}}
      title="답변 참조" classNames={{content:'compose-sheet'}} size="sm" centered returnFocus={false} closeButtonProps={{'aria-label':'답변 참조 닫기'}}>
      <div className="compose-panel">
        <bdi>{task.title}</bdi>
        {notice||changed||plan.reason?<p role="alert">{notice||plan.reason||'요청 설정이 바뀌었습니다. 다시 확인하세요.'}</p>:
          <><span>{plan.changes}</span><small>답변을 현재 초안에 붙입니다. 이전 파일은 따라오지 않습니다.</small></>}
        <div className="public-actions">
          <Button variant="default" onClick={()=>{reset();button.current?.focus({preventScroll:true});}}>닫기</Button>
          {!notice&&!changed&&!plan.reason&&<Button disabled={busy} onClick={()=>void attach()}>초안에 추가</Button>}
        </div>
      </div>
    </Modal>
  </>;
}
export function Timeline({model,room,children,onOpen,onApproval,onProblem,earlier,onRequest}:Props){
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

  const lastAnswer=useMemo(()=>{
    for(let i=entries.length-1;i>=0;i--)if(entries[i].kind==='answer')return entries[i].key;
  },[entries]);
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
  // The collapsed preview can be far below the card header when the
  // original request stays open. Measure after layout, then save that view.
  const frameAnswer=(key:string,target:HTMLElement)=>{
    const area=root.current,card=locate(key);
    if(!area||!card||current.current!==id)return;
    const y=card.getBoundingClientRect().top;
    const top=area.getBoundingClientRect().top;
    const gap=target.getBoundingClientRect().top-y;
    const space=area.clientHeight-card.offsetHeight;
    const offset=space<0&&gap>area.clientHeight*.35?area.clientHeight*.12-gap:
      Math.max(0,Math.min(y-top,area.clientHeight*.18,space<0?Infinity:space));
    area.scrollTop+=y-top-offset;
    remember();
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
    const kind=approvalContext(view);
    const action=kind?kind+' 검토':view.approvalId&&view.action!=='요청 검토'?view.action:
      done&&!view.approvalId&&!view.flowId?'답변 보기':view.label;
    const activate=(button:HTMLButtonElement)=>{
      if(view.approvalId)onApproval(view.approvalId);
      else if(view.flowId)onProblem(view.flowId);
      else if(done)jump('a-'+task.id,button);
      else onOpen(task);
    };
    return <button className="feed-progress" key={task.id} onClick={e=>activate(e.currentTarget)} data-tone={view.color}>
      {!compact&&<span><CrewName agent={{name:task.agent_name||agent?.name||'에이전트',tag:tags.get(task.agent_id)}}/></span>}
      <span className="card-state" title={view.approvalId?view.summary:undefined}>{action}</span><IconChevronRight size={14}/>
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
            const attachment=me&&entry.linked.find(t=>t.input_file_count&&t.agent_id===m.target_id);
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
                  {m.target_kind!=='all'&&recipient&&<span className="feed-to" dir="auto" title={recipient}>→ {m.target_id&&tags.has(m.target_id)?<CrewName agent={{name:m.target_name!,tag:tags.get(m.target_id)}}/>:recipient}{entry.linked.length?<span className="feed-suffix">에게</span>:null}</span>}
                  {attachment?<button className="feed-files" onClick={()=>onOpen(attachment)} aria-label={'첨부 '+attachment.input_file_count+'개 · 작업 상세'}>
                    <IconPaperclip size={14}/>{attachment.input_file_count}
                  </button>:!!entry.linked.length&&<span className="feed-request">요청</span>}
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
              {task.requested_model&&<span className="feed-model" title={'요청 모델 · '+task.requested_model}>{task.requested_model}</span>}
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
              <div className="answer-actions">
              {lastAnswer===entry.key&&<QuickReference model={model} task={task} onRequest={onRequest} onOpen={onOpen}/>}
              <button className="answer-detail" onClick={()=>onOpen(task)} title="작업 상세" aria-label="작업 상세" aria-description={task.title}>
                <IconFileDescription size={16} aria-hidden/>
              </button></div>
            </div>
            {revealed&&<div id={requestId} className="feed-original">
              <span>{sourceLabel}</span><div className="feed-text" dir="auto">{original.text}</div>
              {foldAnswer(original.text)&&<button type="button" onClick={()=>{
                pin(entry.key,true);
                locate(entry.key)?.querySelector<HTMLButtonElement>('.feed-origin')?.focus({preventScroll:true});
                showRequest(null);
              }}>요청 접고 답변 보기</button>}
            </div>}
            <AnswerBody frame={target=>frameAnswer(entry.key,target)} text={entry.text} title={task.title}/>
          </article>;
        })}
      </div>
    </div>
    {jumpLabel&&<button className="feed-jump" aria-live="polite" onClick={returnToReading}>
      {previous.current?<IconArrowBackUp size={17}/>:<IconArrowDown size={17}/>}{jumpLabel}
    </button>}
  </div>;
}
