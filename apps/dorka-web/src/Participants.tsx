import {CrewName} from './Roster';
import {fullName,fitParticipants} from './identity';
import {useLayoutEffect,useRef,useState} from 'react';
import type {Participant} from './api';
import type {CrewCardData} from './crew';
import {crewStates} from './crew';
import {characterImage} from './characters';
import './participants.css';

export function ParticipantStack({agents}:{agents:Participant[]}){
 const label=agents.length?`참여 ${agents.length}명 · ${agents.map(a=>a.name).join(', ')}`:'참여 에이전트 없음';
 return <span className="participant-stack" role="img" aria-label={label} title={label}>
  {agents.slice(0,3).map(a=><span className="task-portrait" key={a.id}><img src={characterImage(a.character_id)} alt=""/></span>)}
  {agents.length>3&&<span>+{agents.length-3}</span>}
 </span>;
}

export function Participants({agents,recipient,onSelect,onManage,onAll}:{agents:CrewCardData[];recipient?:string;onSelect:(id:string)=>void;onManage?:()=>void;onAll:()=>void}){
 const nav=useRef<HTMLElement>(null);
 const ruler=useRef<HTMLDivElement>(null);
 const last=useRef('');
 const restore=useRef(false);
 const [layout,set]=useState({ids:[] as string[],count:false});
 const key=JSON.stringify(agents.map(a=>[a.id,a.name,a.tag]));
 const add=!!onManage;
 useLayoutEffect(()=>{
   const node=nav.current!,row=ruler.current!;
   const measure=()=>{
     if(!node.clientWidth)return;
     const gap=parseFloat(getComputedStyle(node).columnGap);
     const width=(el:Element)=>el.getBoundingClientRect().width;
     const [count,more,manage,...chips]=Array.from(row.children);
     const ids=chips.map(c=>(c as HTMLElement).dataset.person!);
     const space=width(row.parentElement!)-(add?width(manage)+gap:0);
     // If an unusually long ID would push out the entire name, open
     // the roster instead of showing a misleading fragment of the tag.
     const widths=chips.map(chip=>{
       const label=chip.querySelector('.roster-name')!;
       const first=label.firstElementChild!;
       return label.scrollWidth>label.clientWidth||width(first)<Math.min(parseFloat(getComputedStyle(label).fontSize)*1.7,first.scrollWidth-1)
         ?Infinity:width(chip);
     });
     const fit=fitParticipants(space,widths,gap,width(more)+gap,ids.indexOf(recipient??''));
     const shown=fit.shown.map(i=>ids[i]);
     const showCount=!!shown.length&&fit.spare>=width(count)+gap&&node.clientWidth>=540;
     const active=document.activeElement as HTMLElement|null;
     if(active?.dataset.person&&node.contains(active)&&!shown.includes(active.dataset.person)){
       last.current=active.dataset.person;
       restore.current=true;
     }
     if(active?.classList.contains('participant-more')&&node.contains(active)&&shown.length===ids.length)restore.current=true;
     set(old=>old.count===showCount&&old.ids.length===shown.length&&shown.every((id,i)=>old.ids[i]===id)?old:{ids:shown,count:showCount});
   };
   measure();
   const observer=new ResizeObserver(measure);
   observer.observe(node);
   observer.observe(row);
   return ()=>observer.disconnect();
 },[key,recipient,add]);
 useLayoutEffect(()=>{
   if(!restore.current)return;
   restore.current=false;
   const node=nav.current!;
   const previous=Array.from(node.querySelectorAll<HTMLButtonElement>('.participant-chip')).find(b=>b.dataset.person===last.current);
   (node.querySelector<HTMLButtonElement>('.participant-more')??previous??node.querySelector('button'))?.focus({preventScroll:true});
 },[layout]);
 const shown=new Set(layout.ids);
 const hidden=agents.filter(a=>!shown.has(a.id));
 const pending=hidden.filter(a=>a.state==='waiting').length;
 const manageLabel=agents.length?'+ 배치':'작업자 배치';
 return <nav ref={nav} className="chat-participants" aria-label={`이 대화의 참여 에이전트 ${agents.length}명`}>
  <div className="people-probe" aria-hidden><div ref={ruler}>
    <span className="participant-count">참여 {agents.length}</span>
    <span className="more-size">+{agents.length}</span>
    <span className="manage-size">{manageLabel}</span>
    {agents.map(a=><span key={a.id} className="chip-size" data-person={a.id}><span className="participant-avatar"/><CrewName agent={a}/></span>)}
  </div></div>
  {layout.count&&<span className="participant-count">참여 {agents.length}</span>}
  {agents.filter(a=>shown.has(a.id)).map(a=><button key={a.id} className="participant-chip" data-person={a.id} aria-current={a.id===recipient||undefined} onClick={()=>onSelect(a.id)} aria-label={`${fullName(a)} 프로필 · ${a.role} · ${crewStates[a.state].label}`} title={`${fullName(a)} · ${a.role} · ${crewStates[a.state].label}`}>
   <span className="participant-avatar"><span className="participant-face"><img src={characterImage(a.character)} alt=""/></span><i className={`participant-dot ${a.state}`}/></span><CrewName agent={a}/>
  </button>)}
  {!agents.length&&<span className="participant-empty">참여자 없음</span>}
  {hidden.length>0&&<button className="participant-more" onClick={onAll} aria-label={`참여 에이전트 ${agents.length}명 모두 보기`}
    aria-description={pending?`숨은 참여자 중 ${pending}명 응답 대기`:undefined}
    data-waiting={pending>0}>{shown.size?'+'+hidden.length:'참여 '+agents.length}</button>}
  {onManage&&<button className="participant-manage" onClick={onManage} aria-label="이 대화에 작업자 배치">{manageLabel}</button>}
 </nav>;
}
