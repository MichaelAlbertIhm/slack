import {SkillEditor} from './SkillEditor';
import {countSkills,editable} from './skills';
import type {Workspace} from './workspace';
import {fullName} from './identity';
import {useState} from 'react';
import {Badge,Button,Drawer} from '@mantine/core';
import {IconChevronRight} from '@tabler/icons-react';
import type {Room,Task} from './api';
import {characterImage} from './characters';
import {agentActivity,crewStates,type CrewCardData,type AssignmentPlan} from './crew';
import {taskCard} from './cards';
import {WorkCard} from './WorkCards';
import './agent-profile.css';

type Props={
  model:Workspace;demo:boolean;room:Room;agent:CrewCardData;plan:AssignmentPlan;
  onClose:()=>void;onAssign:()=>void;onReview:(id:string)=>void;onFlow:(id:string)=>void;onTask:(t:Task)=>void;
};

export function AgentProfile({model,demo,room,agent,plan,onClose,onAssign,onReview,onFlow,onTask}:Props){
  const [shown,setShown]=useState(6);
  const {open,rest,problems,attention}=agentActivity(room,agent.id);
  const releaseLabel=plan.release==='reviewer'?'검토자':'모더레이터';
  const state=crewStates[agent.state];
  const profile=room.members.find(m=>m.kind==='agent'&&m.profile.id===agent.id)!.profile;
  const [skills,setSkills]=useState<'edit'|'saved'|''>('');
  const common=model.state?.common_skills;
  if(skills==='edit'&&common?.length&&editable(profile,model.owner))return <SkillEditor agent={profile} common={common} name={fullName(agent)} model={model} demo={demo} back={saved=>setSkills(saved?'saved':'')}/>;
  const documentOnly=profile.capability_status==='configured_only'&&agent.provider==='문서 검사';
  const task=(t:Task)=>{onClose();onTask(t);};
  const flow=(id:string)=>{onClose();onFlow(id);};
  const review=(id:string)=>{onClose();onReview(id);};
  return <Drawer opened onClose={onClose} title="에이전트 프로필" position="right" size={400}
    classNames={{content:'profile-sheet',body:'profile-body'}} closeButtonProps={{'aria-label':'프로필 닫기'}}>
    <div className="profile-scroll">
      <header className="profile-person">
        <span className="task-portrait"><img alt="" src={characterImage(agent.character)}/></span>
        <div><h2>{fullName(agent)}</h2><p>{agent.role} · {agent.provider}{agent.tag&&agent.ownerLabel?' · '+agent.ownerLabel:''}</p></div>
        <Badge variant="light" color={state.color}>{state.label}</Badge>
      </header>
      {profile.binding?.provider==='local_api'&&profile.binding.model&&<p className="profile-note">모델 · {profile.binding.model}</p>}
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
            <WorkCard room={room} task={t} onOpen={()=>task(t)} onApproval={review} onProblem={flow}/>
            {more?.map(h=><button className="profile-hold" key={h.id} onClick={()=>flow(h.id)}>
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
          return <button key={t.id} onClick={()=>task(t)}><span>{t.title}</span><small data-tone={v.color}>{v.label}</small><IconChevronRight size={14}/></button>;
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
