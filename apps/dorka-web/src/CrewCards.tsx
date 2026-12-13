import {CrewName,RosterSearch} from './Roster';
import {fullName,searchRoster} from './identity';
import {useState} from 'react';
import {Badge,SegmentedControl,Text} from '@mantine/core';
import {crewGroups,crewStates} from './crew';
import type {CrewCardData} from './crew';
import {characterImage} from './characters';
import './agent-rail.css';

export function CrewCards({agents,onSelect,onAttention,onAction,onAdd,groupBy,onGroup,resume}:{resume?:{id:string;query:string};groupBy?:'state'|'role';onGroup?:(g:'state'|'role')=>void;onAdd?:()=>void;agents:CrewCardData[];onSelect:(id:string)=>void;onAttention:(id:string)=>void;onAction?:(id:string)=>void}){
 const [local,setLocal]=useState<'state'|'role'>('state');
 const [query,setQuery]=useState(resume?.query??'');
 const visible=searchRoster(agents,query);
 const group=groupBy??local,setGroup=onGroup??setLocal;
 return <><div className="crew-toolbar"><SegmentedControl className="crew-group-select" aria-label="에이전트 묶기" size="xs" value={group} onChange={v=>setGroup(v==='role'?'role':'state')} data={[{value:'state',label:'상태별'},{value:'role',label:'역할별'}]}/>{onAdd&&<button className="crew-add" onClick={onAdd} aria-label="작업자 배치">+ 배치</button>}</div>
 {(agents.length>6||query)&&<RosterSearch value={query} onChange={setQuery} label="에이전트 검색"/>}
 {!visible.length&&query&&<p className="roster-none" role="status">일치하는 참여자가 없습니다</p>}
 <div className="crew-groups">{crewGroups(visible,group).map(g=><section className="crew-group" key={g.key} aria-label={`${g.label} 에이전트`}><header><Text size="xs" c="dimmed" truncate>{g.label}</Text><span>{g.agents.length}</span></header>{g.agents.map(a=><section className={`crew-card crew-state-${a.state}`} key={a.id} aria-label={`${fullName(a)} 상태`}>
  <button className="crew-open" data-person={a.id} data-autofocus={resume?.id===a.id||undefined} onClick={()=>onSelect(a.id)} aria-label={`${fullName(a)} 프로필 · ${a.role} · ${crewStates[a.state].label}`} title={`${a.role} · ${a.provider}\n${a.detail}`} aria-description={a.task}>
   <span className="task-portrait"><img src={characterImage(a.character)} alt=""/></span>
   <span className="crew-title"><CrewName agent={a}/><Badge size="xs" className={group==='state'?'crew-role':undefined} color={group==='role'?crewStates[a.state].color:'gray'} variant="light">{group==='role'?crewStates[a.state].label:a.role}</Badge></span>
   <span className="crew-meter" role="img" aria-label={`${crewStates[a.state].label} 활동 표시 · 진행률 아님${a.tokens===null?'':` · 최근 작업 ${a.tokens} 토큰`}`} title={a.tokens===null?'활동 표시 · 사용량 미보고':`최근 작업 ${a.tokens.toLocaleString()} 토큰 · 활동 표시`}><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></span>
  </button>
  {(a.reviewTaskId||(!onAction&&a.attention))?<button className="crew-attention crew-review" onClick={()=>onAttention(a.id)} title={a.task+' · '+a.attentionLabel} aria-label={`${fullName(a)} ${a.attentionLabel}`}>{a.attentionAction}</button>:onAction&&!(a.state==='idle'&&a.unavailable)&&<button className="crew-attention crew-action" onClick={()=>onAction(a.id)} aria-label={`${fullName(a)} ${a.state==='idle'?'작업 맡기기':'작업 보기'}`}>{a.state==='idle'?'맡기기':'보기'}</button>}
 </section>)}</section>)}</div></>;
}
