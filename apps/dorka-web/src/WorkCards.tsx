import {IconChevronRight,IconFolder,IconMessageCircle} from '@tabler/icons-react';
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
   <span className="card-footer"><ParticipantStack agents={room.participants??[]}/><span>{view?.counts||room.name}</span></span>
   <button className="card-action" disabled={disabled} onClick={onOpen}>작업실 열기<IconChevronRight size={14}/></button>
  </div>}
 </article>;
}

export function WorkCard({task,room,onOpen,onApproval,onProblem}:{task:Task;room:Room;onOpen:()=>void;onApproval:(id:string)=>void;onProblem:(id:string)=>void}){
 const view=taskCard(task,room);
 const agent=room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
 const name=agent?.name??task.agent_name??'에이전트';
 const act=()=>view.approvalId?onApproval(view.approvalId):view.flowId?onProblem(view.flowId):onOpen();
 return <article className="work-card" data-tone={view.color} aria-label={`${name} · ${task.title}`}>
  <button className="work-detail" onClick={onOpen} aria-label={`${task.title} · ${name} 작업 상세`}>
   <span className="card-heading"><span className="card-state" data-tone={view.color}>{view.label}</span><strong title={task.title}>{task.title}</strong></span>
   <span className="work-info">
    <span className="card-assignee" title={name}>{agent&&<img alt="" src={characterImage(agent.character_id)}/>}<span>{name}</span></span>
    <span className="card-summary" title={view.summary}>{view.summary}</span>
   </span>
  </button>
  <button className="card-action" onClick={act}>{view.action}<IconChevronRight size={15}/></button>
 </article>;
}
