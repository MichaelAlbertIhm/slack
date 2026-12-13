import {tagsFor,fullName,searchRoster} from './identity';
import {useState} from 'react';
import {Button,Drawer,Textarea,TextInput} from '@mantine/core';
import {IconCheck,IconChevronDown,IconSearch} from '@tabler/icons-react';
import type {Agent,Room} from './api';
import {ApiError} from './api';
import {characterImage} from './characters';
import {providerName} from './crew';
import {available,faces,instructions,newProfile,presets,suggestName} from './placement';
import type {Face,Block,Selection} from './placement';
import type {Workspace} from './workspace';
import './team.css';

type Props={initialQuery?:string;model:Workspace;room:Room;onClose:()=>void;onPlaced:(id:string)=>void;onExpired:()=>void};
const list=Object.keys(faces) as Face[];
const blocks=Object.keys(instructions) as Block[];
const portrait=(id:string)=><span className="task-portrait"><img alt="" src={characterImage(id)}/></span>;

export function TeamPanel({initialQuery,model,room,onClose,onPlaced,onExpired}:Props){
  const all=model.state?.agents??[];
  const candidates=available(all,room,model.owner);
  const session=model.placement;
  const [create,setCreate]=useState(()=>!!model.state&&!candidates.length);
  const [query,setQuery]=useState(initialQuery??'');
  const [picked,setPicked]=useState<Agent|null>(null);
  const [preset,setPreset]=useState(0);
  const [name,setName]=useState('');
  const [role,setRole]=useState('');
  const [face,setFace]=useState<Face|null>(null);
  const [showFaces,setShowFaces]=useState(false);
  const [choices,setChoices]=useState<Record<number,Block[]>>({});
  const selected=choices[preset]??presets[preset].blocks;
  const [persona,setPersona]=useState('');
  const [editing,setEditing]=useState(false);
  const [message,setMessage]=useState('');
  const p=presets[preset];
  const example=suggestName(p.name,all);
  const character=face??p.face;
  const chosen=candidates.find(a=>a.id===picked?.id&&a.revision===picked.revision);
  const admin=room.room.owner_id===model.owner;
  const placement=session.pending;
  const owner=(a:Agent)=>a.owner_id===model.owner?'나':a.owner_name||'공유';
  const tags=tagsFor([...all,...room.members.filter(m=>m.kind==='agent').map(m=>m.profile)]);
  const label=(a:Agent)=>fullName({name:a.name,tag:tags.get(a.id)});
  const visible=searchRoster(candidates.map(a=>({...a,tag:tags.get(a.id),provider:providerName(a),ownerLabel:[owner(a),a.owner_name].join(' ')})),query);
  const switchTo=(mode:boolean)=>{setCreate(mode);setMessage('');};
  const selectedName=name.trim()||example;
  const selectedRole=role.trim()||p.role;
  const submit=async()=>{
    if(!admin||!model.state||session.busy)return;
    let choice:Selection|undefined;
    if(!placement){
      if(create){
        choice={profile:newProfile({name:selectedName,role:selectedRole,face:character,
          persona:persona.trim()||p.persona,blocks:selected})};
      }else if(chosen)choice={agent_id:chosen.id,revision:chosen.revision};
      else return;
    }
    setMessage('');
    try{
      const id=await session.send(choice);
      if(id&&model.selected===room.room.id)onPlaced(id);
    }catch(e){
      if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))onExpired();
      else setMessage(e instanceof Error?e.message:'배치할 수 없습니다.');
    }
  };
  const differentOwner=chosen&&chosen.owner_id!==model.owner&&chosen.capability_status==='codex';
  return <Drawer opened position="right" size={464} title="작업자 배치"
    classNames={{content:'team-sheet',body:'team-body'}} closeButtonProps={{'aria-label':'작업자 배치 닫기',disabled:session.busy}}
    onClose={()=>{if(!session.busy)onClose();}} closeOnEscape={!session.busy} closeOnClickOutside={!session.busy}>
    <div className="team-room" title={room.room.name}>{room.room.name}</div>
    {!admin?<p className="team-message">작업실 관리자만 작업자를 배치할 수 있습니다.</p>:!model.state?<p className="team-message">작업자 목록을 불러오는 중입니다.</p>:<>
      {!placement&&<div className="team-tabs">
        <button aria-pressed={!create} onClick={()=>switchTo(false)}>기존 작업자 {candidates.length}</button>
        <button aria-pressed={create} onClick={()=>switchTo(true)}>새 프로필</button>
      </div>}
      <div className="team-scroll">
      {placement?<section className="team-pending" role="status">
        <strong>{placement.name}</strong>
        <p>{session.busy?'배치 확인 중…':placement.receipt?'배치가 접수됐습니다. 참여 상태를 다시 확인하세요.':'배치 결과가 도착하지 않았습니다. 같은 요청을 다시 보낼 수 있습니다.'}</p>
      </section>:create?<>
        <div className="team-templates" role="group" aria-label="프로필 템플릿">
          {presets.map((item,i)=><button key={item.role} aria-pressed={preset===i} onClick={()=>{
            if(preset===i)return;
            setPreset(i);setMessage('');
          }}>{item.role}</button>)}
        </div>
        <div className="team-fields">
          <button className="team-face" aria-label={'캐릭터 선택 · '+faces[character]} aria-expanded={showFaces} onClick={()=>setShowFaces(!showFaces)}>
            {portrait(character)}<IconChevronDown size={13}/>
          </button>
          <TextInput aria-label="작업자 이름" maxLength={40} value={name} onChange={e=>setName(e.currentTarget.value)} placeholder={example}/>
          <TextInput aria-label="작업자 역할" maxLength={80} value={role} onChange={e=>setRole(e.currentTarget.value)} placeholder={p.role}/>
        </div>
        {showFaces&&<div className="team-faces" role="group" aria-label="캐릭터 목록">
          {list.map(id=><button key={id} aria-pressed={character===id} title={faces[id]} aria-label={faces[id]+' 선택'}
            onClick={()=>{setFace(id);setShowFaces(false);}}>{portrait(id)}</button>)}
        </div>}
        <div className="team-section">작업 지침 <span>{selected.length}</span></div>
        <div className="team-blocks" role="group" aria-label="작업 지침">
          {blocks.map(id=><button key={id} aria-pressed={selected.includes(id)} aria-description={instructions[id][1]}
            title={instructions[id][1]} onClick={()=>setChoices({...choices,[preset]:selected.includes(id)?selected.filter(item=>item!==id):[...selected,id]})}>
            {selected.includes(id)&&<IconCheck size={13}/>}{instructions[id][0]}</button>)}
        </div>
        <details open={editing} onToggle={e=>setEditing(e.currentTarget.open)}>
          <summary>프로필 내용 확인·편집</summary>
          <Textarea label="역할 설명" autosize minRows={2} maxRows={5} maxLength={6000} value={persona}
            placeholder={p.persona} onChange={e=>setPersona(e.currentTarget.value)}/>
          {selected.map(id=><p key={id}>{instructions[id][1]}</p>)}
          <p>지침은 모델 연결 후 요청에 포함됩니다. 도구 권한은 바뀌지 않습니다.</p>
        </details>
        <div className="team-preview">{portrait(character)}<strong>{selectedName}</strong><span>{selectedRole}</span></div>
        <p className="team-note">지금은 글자 수와 TODO·FIXME·확인 필요·미정 표시를 집계합니다.</p>
      </>:<>
        {(candidates.length>5||initialQuery)&&<TextInput aria-label="작업자 찾기" leftSection={<IconSearch size={14}/>} placeholder="이름·역할·서비스" value={query}
          onChange={e=>{setQuery(e.currentTarget.value);setPicked(null);}}/>}
        {visible.map(a=><button className="team-agent" key={a.id} aria-pressed={chosen?.id===a.id}
          title={[a.name,a.role,providerName(a),owner(a)].join(' · ')} onClick={()=>{setPicked(a);setMessage('');}}>
          {portrait(a.character_id)}<strong>{label(a)}</strong><span>{a.role}</span><small>{providerName(a)}</small><small>{owner(a)}</small>
        </button>)}
        {!visible.length&&<p>{candidates.length?'일치하는 작업자가 없습니다.':'추가할 기존 작업자가 없습니다.'}</p>}
        {picked&&!chosen&&<p role="status">참여 상태나 프로필이 바뀌었습니다. 다시 선택하세요.</p>}
      </>}
      </div>
      <footer className="team-footer">
        {!placement&&message&&<div role="alert">{message}</div>}
        <div><span>{placement?placement.name:create?'문서 검사 전용 · LLM 미연결':differentOwner?'연결 소유자만 요청 가능':chosen?label(chosen):'작업자를 선택하세요'}</span>
          <Button loading={session.busy} disabled={!placement&&!create&&!chosen} onClick={()=>void submit()}>
            {placement?placement.receipt?'상태 새로고침':'같은 요청으로 재시도':create?'만들어 배치':'이 작업실에 배치'}
          </Button>
        </div>
      </footer>
    </>}
  </Drawer>;
}
