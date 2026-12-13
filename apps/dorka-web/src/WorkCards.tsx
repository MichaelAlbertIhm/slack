import {CrewName} from './Roster';
import {roomTags,fullName} from './identity';
import {IconChevronRight,IconFolder,IconCircleCheck,IconAlertCircle,IconClock,IconPlayerPlay,IconPlayerPause,IconShieldCheck,IconMessageCircle} from '@tabler/icons-react';
import type {RoomSummary,Project,Task,Room} from './api';
import {ParticipantStack} from './Participants';
import {characterImage} from './characters';
import {approvalContext,chatCard,taskCard,taskHint} from './cards';
import './work-cards.css';

export function ChatCard({room,tag,resume,active,disabled,onOpen}:{room:RoomSummary;tag?:string;resume?:boolean;active:boolean;disabled:boolean;onOpen:()=>void}){
 const view=chatCard(room);
 const label=tag?room.name+' #'+tag:room.name;
 const count=room.activity?.attention||room.activity?.running||room.activity?.queued;
 return <button data-room={room.id} data-autofocus={resume||undefined} className={`chat-card ${active?'active':''}`} aria-current={active?'page':undefined} disabled={disabled} onClick={onOpen}
   title={label+' · '+view.summary} aria-description={view.summary} aria-label={`${label} · ${view.counts||view.label} · 대화 열기`}>
  <IconMessageCircle size={14} aria-hidden/><strong>{room.name}</strong>{tag&&<span className="room-tag">#{tag}</span>}
  {count?<span className="card-state" data-tone={view.color} title={view.counts}>{view.label} {count}</span>:
    !!room.participants?.length&&<ParticipantStack agents={room.participants}/>}
 </button>;
}

export function ProjectCard({project,room,tag,active,disabled,onBrowse,onOpen}:{project:Project;tag?:string;room?:RoomSummary;active:boolean;disabled:boolean;onBrowse:()=>void;onOpen:()=>void}){
 const label=fullName({name:project.name,tag});
 return <article className={`project-card ${active?'active':''}`} aria-label={label}>
  <button className="project-browse" data-library-key={'project:'+project.id} disabled={disabled} onClick={onBrowse} aria-pressed={active}
    title={label} aria-label={`${label} 대화 보기`} aria-description={`읽기 전용 대화 ${project.chat_count}개`}>
   <IconFolder size={15} aria-hidden/><strong>{project.name}</strong>{tag&&<em className="library-tag">#{tag}</em>}<small>대화 {project.chat_count}</small>
   {!room&&<IconChevronRight size={14} aria-hidden/>}
  </button>
  {room&&<button className="card-action" disabled={disabled} onClick={onOpen} aria-label={label+' 작업실 열기'} title={label}>작업실 열기<IconChevronRight size={13}/></button>}
 </article>;
}

export function WorkCard({task,room,onOpen,onApproval,onProblem}:{task:Task;room:Room;onOpen:()=>void;onApproval:(id:string)=>void;onProblem:(id:string)=>void}){
 const view=taskCard(task,room);
 const hint=taskHint(task,view);
 const kind=approvalContext(view);
 const [subject,operation]=kind.split(' ');
 const queued=task.state==='queued'&&!!task.queue_position&&!view.approvalId&&!view.flowId;
 const agent=room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
 const person={name:task.agent_name||agent?.name||'에이전트',tag:roomTags(room).get(task.agent_id)};
 const name=fullName(person);
 const Status=view.approvalId?IconShieldCheck:view.flowId?IconPlayerPause:view.color==='red'?IconAlertCircle:
   task.state==='completed'?IconCircleCheck:task.state==='running'?IconPlayerPlay:IconClock;
 const review=!!(view.approvalId||view.flowId);
 const reviewLabel=view.approvalId?(view.action==='요청 검토'?'승인 검토':view.action):view.label==='후속 인계 차단'?'인계 차단':view.label==='모더레이터 개입'?'개입 확인':view.label==='관찰 오류'?'관찰 오류':'보류 확인';
 return <article className="work-card" data-tone={view.color} aria-label={`${name} · ${task.title}`}>
  <button className="work-detail" title={task.title+' · '+view.summary} onClick={onOpen}
    aria-label={`${name} ${view.label} ${task.title} ${view.summary} ${review?'작업 보기':view.action}`}>
   <span className="task-meta">
    {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
    {person.tag?<CrewName agent={person}/>:<span className="task-owner" title={name}>{name}</span>}
   </span>
   <strong className="task-title">{task.title||'제목 없는 작업'}</strong>
   {hint&&!kind&&<span className="card-summary">{hint}</span>}
   {!review&&<span className="task-state"><Status size={13} aria-hidden/>{view.label}{queued&&<span className="queue-rank">{task.queue_position}번</span>}</span>}
  </button>
  {review&&<button className="card-action" aria-label={kind?kind+' '+reviewLabel:reviewLabel} aria-description={name+' · '+task.title+' · '+view.summary}
    onClick={()=>view.approvalId?onApproval(view.approvalId):onProblem(view.flowId)}>
    <Status size={13} aria-hidden/>{kind&&<span className="decision-type">{subject}<span> {operation}</span></span>}{reviewLabel}<IconChevronRight size={12} aria-hidden/>
  </button>}
 </article>;
}
