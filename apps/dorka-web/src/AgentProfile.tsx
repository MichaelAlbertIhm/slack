import {FaceGallery} from './FaceGallery';
import {faces,type Face} from './placement';
import {SkillEditor} from './SkillEditor';
import {countSkills,editable} from './skills';
import type {Workspace} from './workspace';
import {fullName} from './identity';
import {useState} from 'react';
import {Badge,Button,Drawer} from '@mantine/core';
import {IconChevronRight} from '@tabler/icons-react';
import type {Agent,Room,Task} from './api';
import {characterImage} from './characters';
import {agentActivity,crewStates,type CrewCardData,type AssignmentPlan} from './crew';
import {taskCard} from './cards';
import {WorkCard} from './WorkCards';
import './agent-profile.css';

type Props={
  model:Workspace;demo:boolean;room:Room;agent:CrewCardData;plan:AssignmentPlan;
  onClose:()=>void;onAssign:()=>void;onReview:(id:string)=>void;onFlow:(id:string)=>void;onTask:(t:Task)=>void;
};

function ChatControl({model,profile}:{model:Workspace;profile:Agent}){
  const [busy,lock]=useState(false);
  const [error,warn]=useState('');
  const [confirm,ask]=useState<number|null>(null);
  if(profile.owner_id!==model.owner||profile.chat_paused===undefined)return null;
  const paused=profile.chat_paused;
  const label=paused?'새 요청 재개':'새 요청 중지';
  const account=model.state?.connections.find(c=>c.id===profile.binding.connection_id);
  const change=async()=>{
    if(busy)return;
    if(confirm!==profile.revision){ask(profile.revision);warn('');return;}
    lock(true);warn('');
    try{
      await model.api.request('POST','/api/agents/'+profile.id+'/chat-control',{revision:profile.revision,paused:!paused});
      await model.refreshAfterWrite();
    }catch(e){warn(e instanceof Error?e.message:'작업자 상태를 다시 확인하세요.');}
    finally{lock(false);ask(null);}
  };
  return <details className="profile-history chat-control" onToggle={e=>{if(!e.currentTarget.open)ask(null);}}>
    <summary>대화 연결{paused&&<span>새 요청 중지됨</span>}</summary>
    {account&&<p><bdi>{[account.name,account.account.email].filter(Boolean).join(' · ')}</bdi></p>}
    <p>참여 중인 모든 방{profile.chat_rooms?' '+profile.chat_rooms+'개':''}에 적용합니다. 대기 중이거나 시작한 작업은 계속됩니다.</p>
    {confirm===profile.revision&&<p role="status">로그인과 대화 기록을 유지합니다.</p>}
    {error&&<p role="alert">{error}</p>}
    <button disabled={busy} onClick={()=>void change()}>{confirm===profile.revision?'모든 방에서 '+label:label}</button>
    {confirm===profile.revision&&<button disabled={busy} onClick={()=>ask(null)}>취소</button>}
  </details>;
}

export function AgentProfile({model,demo,room,agent,plan,onClose,onAssign,onReview,onFlow,onTask}:Props){
  const [painting,setPainting]=useState(false);
  const [appearance,changeAppearance]=useState(false);
  const [feedback,report]=useState('');
  const [shown,setShown]=useState(6);
  const {open,rest,problems,attention}=agentActivity(room,agent.id);
  const releaseLabel=plan.release==='reviewer'?'검토자':'모더레이터';
  const state=crewStates[agent.state];
  const profile=room.members.find(m=>m.kind==='agent'&&m.profile.id===agent.id)!.profile;
  const [skills,setSkills]=useState<'edit'|'saved'|''>('');
  const common=model.state?.common_skills;
  const editableFace=profile.owner_id===model.owner;
  const faceName=faces[profile.character_id as Face]??'기본';
  const chooseFace=async(id:Face)=>{
    if(painting)return;
    if(id===profile.character_id){changeAppearance(false);return;}
    setPainting(true);report('');
    try{
      await model.api.request('POST','/api/agents/'+profile.id+'/character',{
        character_id:id,expected_character_id:profile.character_id,revision:profile.revision});
      await model.refreshAfterWrite();
      changeAppearance(false);report(faces[id]+' 적용됨');
    }catch(e){report(e instanceof Error?e.message:'캐릭터를 바꾸지 못했습니다.');}
    finally{setPainting(false);}
  };
  if(skills==='edit'&&common?.length&&editable(profile,model.owner))return <SkillEditor agent={profile} common={common} name={fullName(agent)} model={model} demo={demo} back={saved=>setSkills(saved?'saved':'')}/>;
  const documentOnly=profile.capability_status==='configured_only'&&agent.provider==='문서 검사';
  return <Drawer opened returnFocus={false} onClose={onClose} title="에이전트 프로필" position="right" size={400}
    classNames={{content:'profile-sheet',body:'profile-body'}} closeButtonProps={{'aria-label':'프로필 닫기'}}>
    <div className="profile-scroll">
      <header className="profile-person">
        <span className="task-portrait"><img alt="" src={characterImage(agent.character)}/></span>
        <div><h2>{fullName(agent)}</h2><p>{[...new Set([agent.role,agent.provider])].filter(Boolean).join(' · ')}{agent.tag&&agent.ownerLabel?' · '+agent.ownerLabel:''}</p></div>
        <Badge variant="light" color={state.color}>{state.label}</Badge>
      </header>
      {editableFace&&<><button className="skill-link change-face" aria-expanded={appearance} onClick={()=>{changeAppearance(!appearance);report('');}}>캐릭터 변경 <small>{faceName}</small><IconChevronRight size={15}/></button>
        {appearance&&<><FaceGallery current={profile.character_id} disabled={painting} choose={id=>void chooseFace(id)}/><p className="profile-note">이 작업자가 있는 모든 방에 적용됩니다.</p></>}
        {feedback&&<p className="profile-note" role="status">{feedback}</p>}</>}
      {profile.thread_title&&<p className="profile-note">대화 · <bdi>{profile.thread_title}</bdi></p>}
      {['local_api','claude_code'].includes(profile.binding?.provider??'')&&profile.binding.model&&<p className="profile-note">모델 · {profile.binding.model}</p>}
      <ChatControl model={model} profile={profile}/>
      {documentOnly&&<p className="profile-note">문서 검사 전용 · LLM 연결 없음</p>}
      {!!common?.length&&editable(profile,model.owner)&&<button className="skill-link" onClick={()=>setSkills('edit')}>
        스킬 <small>{skills==='saved'&&<span role="status">{demo?'체험판에 반영':'저장됨'} · </span>}{countSkills(common,profile.skill_config)}</small><IconChevronRight size={15}/>
      </button>}
      {(profile.spec?.persona||!!profile.spec?.skills?.length)&&<details className="profile-history">
        <summary>역할과 작업 지침</summary>
        {profile.spec.persona&&<p>{profile.spec.persona}</p>}
        {profile.spec.skills?.map((text,i)=><p key={i}>{text}</p>)}
      </details>}
      {open.length>0&&<section className="profile-open">
        <h3>현재 작업 <span>{open.length}</span></h3>
        {open.map(t=>{
          const view=taskCard(t,room);
          const more=attention.find(i=>i.task.id===t.id)?.holds.filter(h=>h.id!==view.flowId);
          return <div key={t.id}>
            <WorkCard room={room} task={t} onOpen={()=>onTask(t)} onApproval={onReview} onProblem={onFlow}/>
            {more?.map(h=><button className="profile-hold" key={h.id} onClick={()=>onFlow(h.id)}>
              <span>협업 보류 · {h.reason||h.note||'사유 확인'}</span><IconChevronRight size={15}/>
            </button>)}
          </div>;
        })}
      </section>}
      {!open.length&&<div className="profile-empty">진행 중인 작업이 없습니다.</div>}
      {rest.length>0&&<details className="profile-history">
        <summary>최근 기록 {rest.length}건 {problems>0&&<span>실패·미확인 {problems}</span>}</summary>
        {rest.slice(0,shown).map(t=>{
          const v=taskCard(t,room);
          return <button key={t.id} onClick={()=>onTask(t)}><span>{t.title}</span><small data-tone={v.color}>{v.label}</small><IconChevronRight size={14}/></button>;
        })}
        {rest.length>shown&&<button className="profile-more" onClick={()=>setShown(n=>n+6)}>기록 더 보기</button>}
      </details>}
    </div>
    <div className="profile-footer">
      {plan.reason?<div role="status">{plan.reason}</div>:(plan.change||plan.release)&&<div className="profile-change">
        {plan.change&&<strong>{plan.change} → {fullName(agent)}</strong>}
        {plan.release&&<strong>이 초안에서 {fullName(agent)}의 {releaseLabel} 역할을 해제합니다.</strong>}
        <span>내용과 참조는 유지됩니다.</span>
      </div>}
      <Button disabled={!!plan.reason} onClick={onAssign}>{plan.release?releaseLabel+' 해제 후 담당자로 지정':plan.change?'대상 변경 후 작업 작성':'작업 요청 작성'}</Button>
    </div>
  </Drawer>;
}
