import {useMediaQuery} from '@mantine/hooks';
import type {Participant} from './api';
import type {CrewCardData} from './crew';
import {crewStates} from './crew';
import {characterImage} from './characters';
import './participants.css';

export function ParticipantStack({agents}:{agents:Participant[]}){
 const label=agents.length?`참여 ${agents.length}명 · ${agents.map(a=>a.name).join(', ')}`:'참여 에이전트 없음';
 return <span className="participant-stack" role="img" aria-label={label} title={label}>
  {agents.slice(0,3).map(a=><img key={a.id} src={characterImage(a.character_id)} alt=""/>)}
  {agents.length>3&&<span>+{agents.length-3}</span>}
 </span>;
}

export function Participants({agents,onSelect,onManage,onAll}:{agents:CrewCardData[];onSelect:(id:string)=>void;onManage:()=>void;onAll:()=>void}){
 const tiny=useMediaQuery('(max-width: 359px)');
 const narrow=useMediaQuery('(max-width: 575px)');
 const compact=useMediaQuery('(max-width: 1023px)');
 const limit=tiny?2:narrow?3:compact?4:6;
 return <nav className="chat-participants" aria-label="이 대화의 참여 에이전트">
  <span className="participant-count">참여 {agents.length}</span>
  <div className="participant-list">{agents.slice(0,limit).map(a=><button key={a.id} className="participant-chip" onClick={()=>onSelect(a.id)} aria-label={`${a.name} 프로필 · ${a.role} · ${crewStates[a.state].label}`} title={`${a.name} · ${a.role} · ${crewStates[a.state].label}`}>
   <span className="participant-avatar"><span className="participant-face"><img src={characterImage(a.character)} alt=""/></span><i className={`participant-dot ${a.state}`}/></span><span>{a.name}</span>
  </button>)}{!agents.length&&<span className="participant-empty">아직 참여한 에이전트가 없습니다</span>}</div>
  {agents.length>limit&&<button className="participant-more" onClick={onAll} aria-label={`참여 에이전트 ${agents.length}명 모두 보기`}>+{agents.length-limit}</button>}
  <button className="participant-manage" onClick={onManage} aria-label="이 대화에 작업자 배치">{agents.length?'+ 배치':'작업자 배치'}</button>
 </nav>;
}
