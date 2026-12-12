import {Badge,Button,Text} from '@mantine/core';
import type {RoomSummary,Project,Task,Room} from './api';
import {ParticipantStack} from './Participants';
import {chatCard,taskCard} from './cards';
import './work-cards.css';

export function ChatCard({room,active,disabled,onOpen}:{room:RoomSummary;active:boolean;disabled:boolean;onOpen:()=>void}){
 const view=chatCard(room);
 return <button className={`chat-card ${active?'active':''}`} aria-current={active?'page':undefined} disabled={disabled} onClick={onOpen} aria-label={`${room.name} · ${view.label} · 대화 열기`}>
  <span className="card-heading"><strong title={room.name}>{room.name}</strong><Badge size="xs" color={view.color}>{view.label}</Badge></span>
  <span className="card-summary" title={view.summary}>{view.summary}</span>
  <span className="card-footer"><ParticipantStack agents={room.participants??[]}/><span title={view.counts}>{room.activity?.attention?`확인 ${room.activity.attention}`:view.counts||'대화 열기'}</span></span>
 </button>;
}

export function ProjectCard({project,room,active,disabled,onBrowse,onOpen}:{project:Project;room?:RoomSummary;active:boolean;disabled:boolean;onBrowse:()=>void;onOpen:()=>void}){
 const view=room&&chatCard(room);
 return <article className={`project-card ${active?'active':''}`} aria-label={`${project.name} 프로젝트`}>
  <button className="card-title-button" disabled={disabled} onClick={onBrowse} aria-label={`${project.name} 대화 목록`}><strong>{project.name}</strong></button>
  <Text size="xs" c="dimmed">가져온 대화 {project.chat_count}개 · 읽기 전용 기록</Text>
  {room&&<div className="card-footer"><ParticipantStack agents={room.participants??[]}/><span>{view?.counts||'연결된 작업실'}</span></div>}
  <div className="card-actions"><Button size="compact-xs" variant="light" disabled={disabled} onClick={onBrowse}>대화 보기</Button>{room&&<Button size="compact-xs" variant="subtle" color="gray" disabled={disabled} onClick={onOpen}>작업실 열기</Button>}</div>
 </article>;
}

export function WorkCard({task,room,onOpen,onApproval,onProblem}:{task:Task;room:Room;onOpen:()=>void;onApproval:(id:string)=>void;onProblem:()=>void}){
 const view=taskCard(task,room);
 const name=room.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile.name??task.agent_name??'에이전트';
 return <article className="work-card" aria-label={`${task.title} 작업`}>
  <div className="card-heading"><button className="card-title-button" onClick={onOpen}><strong>{task.title}</strong></button><Badge size="sm" color={view.color}>{view.label}</Badge></div>
  <div className="card-summary" title={view.summary}>{view.summary}</div>
  <div className="card-footer"><span className="card-assignee" title={name}>{name}</span><Button size="compact-xs" variant="light" color={view.color} onClick={()=>view.approvalId?onApproval(view.approvalId):view.label==='협업 보류'?onProblem():onOpen()}>{view.action}</Button></div>
 </article>;
}
