import {IconChevronRight,IconFolder,IconCircleCheck,IconAlertCircle,IconClock,IconPlayerPlay,IconPlayerPause,IconShieldCheck,IconMessageCircle} from '@tabler/icons-react';
import type {RoomSummary,Project,Task,Room} from './api';
import {ParticipantStack} from './Participants';
import {characterImage} from './characters';
import {chatCard,taskCard} from './cards';
import './work-cards.css';

export function ChatCard({room,active,disabled,onOpen}:{room:RoomSummary;active:boolean;disabled:boolean;onOpen:()=>void}){
 const view=chatCard(room);
 const count=room.activity?.attention||room.activity?.running||room.activity?.queued;
 return <button className={`chat-card ${active?'active':''}`} aria-current={active?'page':undefined} disabled={disabled} onClick={onOpen} aria-label={`${room.name} · ${view.counts||view.label} · 대화 열기`}>
  <span className="card-heading"><IconMessageCircle size={16}/><strong title={room.name}>{room.name}</strong></span>
  <span className="card-summary" title={view.summary}>{view.summary}</span>
  <span className="card-footer"><ParticipantStack agents={room.participants??[]}/>
   {!!count&&<span className="card-state" data-tone={view.color} title={view.counts}>{view.label} {count}</span>}
  </span>
 </button>;
}

export function ProjectCard({project,room,active,disabled,onBrowse,onOpen}:{project:Project;room?:RoomSummary;active:boolean;disabled:boolean;onBrowse:()=>void;onOpen:()=>void}){
 const view=room&&chatCard(room);
 return <article className={`project-card ${active?'active':''}`} aria-label={project.name}>
  <button className="project-browse" disabled={disabled} onClick={onBrowse} aria-pressed={active} aria-label={`${project.name} 대화 보기`}>
   <span className="card-heading"><IconFolder size={18}/><strong>{project.name}</strong><IconChevronRight size={16}/></span>
   <span className="card-summary">가져온 대화 {project.chat_count}개 · 읽기 전용</span>
  </button>
  {room&&<div className="project-room">
   <span className="card-footer">{!!room.participants?.length&&<ParticipantStack agents={room.participants}/>}<span title={room.name}>{view?.counts||room.name}</span></span>
   <button className="card-action" disabled={disabled} onClick={onOpen}>작업실 열기<IconChevronRight size={14}/></button>
  </div>}
 </article>;
}

export function WorkCard({task,room,onOpen,onApproval,onProblem}:{task:Task;room:Room;onOpen:()=>void;onApproval:(id:string)=>void;onProblem:(id:string)=>void}){
 const view=taskCard(task,room);
 const agent=room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
 const name=agent?.name??task.agent_name??'에이전트';
 const Status=view.approvalId?IconShieldCheck:view.flowId?IconPlayerPause:view.color==='red'?IconAlertCircle:
   task.state==='completed'?IconCircleCheck:task.state==='running'?IconPlayerPlay:IconClock;
 const review=!!(view.approvalId||view.flowId);
 return <article className="work-card" data-tone={view.color} aria-label={`${name} · ${task.title}`}>
  <button className="work-detail" onClick={onOpen}>
   <span className="task-meta">
    {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
    <span className="task-owner" title={name}>{name}</span>
    <span className="task-state"><Status size={14} aria-hidden/>{view.label}</span>
   </span>
   <strong className="task-title" title={task.title}>{task.title}</strong>
   <span className="card-summary" title={view.summary}>{view.summary}</span>
   {!review&&<span className="task-link"><span>{view.action}</span><IconChevronRight size={18} aria-hidden/></span>}
  </button>
  {review&&<button className="card-action" onClick={()=>view.approvalId?onApproval(view.approvalId):onProblem(view.flowId)}>
    {view.action}<IconChevronRight size={15} aria-hidden/>
  </button>}
 </article>;
}
