import {useLayoutEffect,useRef,useState} from 'react';
import {IconCheck,IconSearch,IconX} from '@tabler/icons-react';
import {crewStates,type CrewCardData} from './crew';
import {characterImage} from './characters';
import {fullName,searchRoster} from './identity';
import {CodexOptions} from './CodexOptions';
import type {Agent,LocalConnection,Transport} from './api';
import type {DraftContent,RunModel} from './draft';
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
    <IconSearch size={15}/><input aria-label={label} ref={field} placeholder={label==='모델 검색'?label:'이름·역할·서비스·소유자'} value={value}
      onChange={e=>{onChange(e.target.value);if(e.target.closest('.model-picker'))e.target.scrollIntoView({block:'start'});}} maxLength={100} enterKeyHint="search"/>
    {value&&<button aria-label={label+' 지우기'} onClick={()=>{onChange('');field.current?.focus();}}><IconX size={15}/></button>}
  </div>;
}

type Routes={accounts?:{id:string;name:string}[];codex?:Transport;workers:Agent[];connections:LocalConnection[];connect?:()=>void};
type Props={routes?:Routes;crew:CrewCardData[];role:Role;c:DraftContent;pick:(id:string,option?:RunModel)=>void;place?:(query:string)=>void};
export function RolePicker({crew,role,c,pick,place,routes}:Props){
  const [query,setQuery]=useState('');
  const [choosing,choose]=useState('');
  const [filter,filterModels]=useState('');
  const route=(id:string)=>{
    const worker=routes?.workers.find(a=>a.id===id);
    const api=worker?.binding?.provider==='local_api'?routes?.connections.find(x=>x.id===worker.binding.connection_id):undefined;
    return {worker,api};
  };
  const filtered=searchRoster(crew.map(a=>{
    const {api,worker}=route(a.id);
    return {...a,provider:api?[a.provider,api.name,...api.models].join(' '):
      [a.provider,worker?.thread_title,worker?.binding.model].filter(Boolean).join(' '),service:a.provider};
  }),query);
  const selected=crew.find(a=>a.id===choosing);
  const {api,worker}=route(choosing);
  const rows=useRef<HTMLDivElement>(null);
  // The visual viewport can shrink after the search field is focused.
  useLayoutEffect(()=>{
    if(!choosing)return;
    const panel=document.querySelector('.compose-sheet .mantine-Modal-body:has(.model-picker)');
    if(!panel)return;
    const observer=new ResizeObserver(()=>{
      const el=document.activeElement;
      if(el instanceof HTMLInputElement&&panel.contains(el))el.scrollIntoView({block:'start'});
    });
    observer.observe(panel);
    return ()=>observer.disconnect();
  },[choosing]);
  const previous=useRef({id:'',top:0});
  useLayoutEffect(()=>{
    const list=rows.current;
    if(!list||!previous.current.id)return;
    const {id,top}=previous.current;
    previous.current.id='';
    list.scrollTop=top;
    const agent=[...list.querySelectorAll<HTMLElement>('[data-agent]')].find(r=>r.dataset.agent===id);
    const button=agent?.nextElementSibling;
    const focus=button instanceof HTMLButtonElement&&!button.disabled?button:list.querySelector<HTMLElement>('button:enabled');
    focus?.focus({preventScroll:true});
    focus?.scrollIntoView({block:'nearest'});
  },[choosing]);
  const search=query.trim();
  if(selected&&worker?.binding?.provider==='codex'&&worker.binding.target_id&&routes?.codex){
    return <CodexOptions key={worker.id+':'+worker.revision} api={routes.codex} account={routes.accounts?.find(x=>x.id===worker.binding.connection_id)?.name} person={fullName(selected)} worker={worker}
      content={c} blocked={!!selected.unavailable||[c.reviewer,c.moderator].includes(worker.id)}
      back={()=>choose('')} pick={pick}/>;
  }
  if(selected&&api&&worker){
    const options=api.models.filter(m=>m.toLowerCase().includes(filter.trim().toLowerCase()));
    const current=(c.run_model?.agent_id===worker.id&&c.run_model.model)||worker.binding.model;
    return <div className="role-picker model-picker">
      <button autoFocus className="compose-role" onClick={()=>choose('')}>‹ 담당자 · {fullName(selected)}</button>
      <small className="route-context">{api.name} · 이번 요청만 변경</small>
      {(api.models.length>6||filter)&&<RosterSearch value={filter} label="모델 검색" onChange={filterModels}/>}
      <div className="role-list">
        {options.map(m=><button key={m} className="compose-role route-option" aria-pressed={current===m}
          disabled={!!selected.unavailable||[c.reviewer,c.moderator].includes(worker.id)}
          onClick={()=>pick(worker.id,m===worker.binding.model?undefined:{agent_id:worker.id,agent_revision:worker.revision,
            connection_id:api.id,connection_revision:api.revision,model:m})}>
          <bdi>{m}</bdi>{m===worker.binding.model&&<small>기본</small>}{current===m&&<IconCheck size={15}/>}
        </button>)}
        {!options.length&&<small role="status">일치하는 모델이 없습니다</small>}
      </div>
    </div>;
  }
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
        const {worker,api}=route(a.id);
        const codex=routes?.codex&&worker?.binding?.provider==='codex'&&worker.binding.connection_id&&worker.binding.target_id;
        const model=api?worker?.binding.model:codex?'Codex':'';
        const info=[...new Set([fullName(a),a.role,a.service,a.ownerLabel,api?.name,model||worker?.binding.model,worker?.thread_title].filter(Boolean))].join(' · ');
        const row=<button key={a.id} className="worker-option" data-agent={a.id} aria-pressed={selected}
          title={info} aria-label={info+' · '+(reason||crewStates[a.state].label)}
          disabled={!!reason} onClick={()=>pick(a.id)}>
          <span className="task-portrait"><img alt="" src={characterImage(a.character)}/></span>
          <span className="worker-option-name"><CrewName agent={a}/><small>{a.tag?a.ownerLabel:worker?.thread_title?(codex?'':a.service+' · ')+worker.thread_title:api?api.name:codex?a.role:a.role+' · '+a.service}</small></span>
          {selected&&!reason?<IconCheck size={17}/>:<span data-status={reason?'taken':a.state}>{reason||crewStates[a.state].label}</span>}
        </button>;
        if(!model)return row;
        return <div key={a.id} className="route-row">{row}
          <button className="route-model" aria-label={fullName(a)+' 모델 선택 · '+(codex?'Codex':'기본 '+model)}
            title={model} disabled={!!reason} onClick={()=>{previous.current={id:a.id,top:rows.current?.scrollTop??0};choose(a.id);filterModels('');}}>
            <bdi>{selected&&c.run_model?.model||model}</bdi><span aria-hidden>⌄</span>
          </button>
        </div>;
      })}
      {!filtered.length&&<div className="roster-none"><span role="status">{search?'일치하는 참여자가 없습니다':'참여한 작업자가 없습니다'}</span>
        {place&&role==='recipient'&&<button onClick={()=>place(search)}>작업자 배치</button>}
      </div>}
    </div>
    {routes?.connect&&<button className="compose-role route-connect" onClick={routes.connect}>＋ 계정·대화 연결</button>}
  </div>;
}
