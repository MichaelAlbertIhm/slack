import {useRef,useState} from 'react';
import {IconCheck,IconSearch,IconX} from '@tabler/icons-react';
import {crewStates,type CrewCardData} from './crew';
import {characterImage} from './characters';
import {fullName,searchRoster} from './identity';
import type {DraftContent} from './draft';
import './roster.css';

export const roles={recipient:'담당자',reviewer:'검토자',moderator:'모더레이터'};
export type Role=keyof typeof roles;
export const allRoles=Object.keys(roles) as Role[];
export function CrewName({agent}:{agent:Pick<CrewCardData,'name'|'tag'>}){
  const letters=Array.from(agent.name);
  const tail=!agent.tag&&letters.length>7?letters.splice(-2).join('').trimStart():'';
  return <span className="roster-name" title={fullName(agent)}>
    <bdi>{letters.join('')}</bdi>{tail&&<bdi>{tail}</bdi>}{agent.tag&&<em>#{agent.tag}</em>}
  </span>;
}

export function RosterSearch({value,label,onChange}:{value:string;label:string;onChange:(q:string)=>void}){
  const field=useRef<HTMLInputElement>(null);
  return <div className="roster-search">
    <IconSearch size={15}/><input aria-label={label} ref={field} placeholder="이름·역할·서비스·소유자" value={value}
      onChange={e=>onChange(e.target.value)} maxLength={100} enterKeyHint="search"/>
    {value&&<button aria-label={label+' 지우기'} onClick={()=>{onChange('');field.current?.focus();}}><IconX size={15}/></button>}
  </div>;
}

type Props={crew:CrewCardData[];role:Role;c:DraftContent;pick:(id:string)=>void;place?:(query:string)=>void};
export function RolePicker({crew,role,c,pick,place}:Props){
  const [query,setQuery]=useState('');
  const filtered=searchRoster(crew,query);
  const rows=useRef<HTMLDivElement>(null);
  const search=query.trim();
  return <div className="role-picker">
    {(crew.length>6||query)&&<RosterSearch value={query} label="참여자 검색" onChange={v=>{
      setQuery(v);if(rows.current)rows.current.scrollTop=0;
    }}/>}
    <div className="role-list" ref={rows}>
      {!search&&(c[role]||!c.mode)&&<button className="compose-role" onClick={()=>pick('')}>
        {c.mode?roles[role]+' 선택 해제':'언급 없이 모두에게'}
      </button>}
      {filtered.map(a=>{
        const taken=c.mode&&allRoles.find(r=>role!==r&&c[r]===a.id);
        const limit=c.mode&&(role==='moderator'?a.moderatorLimit:a.unavailable);
        const reason=limit||(taken?roles[taken]+' 배정됨':'');
        const selected=c[role]===a.id;
        const info=[fullName(a),a.role,a.provider,a.ownerLabel].filter(Boolean).join(' · ');
        return <button key={a.id} className="worker-option" data-agent={a.id} aria-pressed={selected}
          title={info} aria-label={info+' · '+(reason||crewStates[a.state].label)}
          disabled={!!reason} onClick={()=>pick(a.id)}>
          <span className="task-portrait"><img alt="" src={characterImage(a.character)}/></span>
          <span className="worker-option-name"><CrewName agent={a}/><small>{a.tag?a.ownerLabel:a.role+' · '+a.provider}</small></span>
          {selected&&!reason?<IconCheck size={17}/>:<span data-status={reason?'taken':a.state}>{reason||crewStates[a.state].label}</span>}
        </button>;
      })}
      {!filtered.length&&<div className="roster-none"><span role="status">{search?'일치하는 참여자가 없습니다':'참여한 작업자가 없습니다'}</span>
        {place&&role==='recipient'&&<button onClick={()=>place(search)}>작업자 배치</button>}
      </div>}
    </div>
  </div>;
}
