import {useEffect,useRef,useState} from 'react';
import {Drawer} from '@mantine/core';
import {IconChevronRight,IconChevronDown,IconPlus,IconCheck} from '@tabler/icons-react';
import {combine,putSkill,switchCommon,validateCustom,SkillDraft,countSkills} from './skills';
import type {Skill,CustomSkill,Editable,SkillConfig} from './skills';
import type {Workspace} from './workspace';
import './skills.css';

function Switch({label,checked,onClick}:{label:string;checked:boolean;onClick:()=>void}){
  return <button role="switch" aria-checked={checked} aria-label={label} onClick={onClick}><i/></button>;
}
type Props={agent:Editable;name:string;model:Workspace;common:Skill[];back:(saved?:boolean)=>void;demo:boolean};
export function SkillEditor({agent,name,model,common,back,demo}:Props){
  const [draft]=useState(()=>new SkillDraft(agent));
  const [,set]=useState(0);const render=()=>set(v=>v+1);
  const [opened,setOpened]=useState('');
  const [edit,setEdit]=useState<CustomSkill|null>(null);
  const [confirm,ask]=useState<''|'close'|'delete'|'reset'>('');
  const [decisions,decide]=useState<Record<string,boolean>>({});
  const list=useRef<HTMLDivElement>(null),scroll=useRef(0);
  const [notice,report]=useState('');
  const {data}=draft;
  const stale=agent.revision!==draft.revision&&!draft.busy&&!draft.uncertain;
  const conflict=stale?combine(draft.base,data,agent.skill_config):null;
  const original=edit&&data.custom.find(s=>s.id===edit.id);
  const edited=!!edit&&(original?original.name!==edit.name||original.instructions!==edit.instructions:!!(edit.name||edit.instructions));
  const dirty=edited||draft.changed||draft.uncertain;
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  useEffect(()=>{decide({});},[agent.revision]);
  const change=(next:SkillConfig)=>{draft.data=next;draft.error='';report('');render();};
  const leave=(added=false)=>{
    ask('');report('');
    if(!edit){back();return;}
    setEdit(null);
    const id=edit.id;
    requestAnimationFrame(()=>{
      const pane=list.current;
      if(!pane)return;
      pane.scrollTop=scroll.current;
      const target=Array.from(pane.querySelectorAll<HTMLButtonElement>('[data-custom]')).find(b=>b.dataset.custom===id)
        ??pane.querySelector<HTMLButtonElement>('.skill-add');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:added?'center':'nearest'});
    });
  };
  const close=()=>{
    if(draft.busy)return;
    if(confirm){ask('');return;}
    if(edit?edited:dirty)ask('close');else leave();
  };
  const open=(item:CustomSkill)=>{
    scroll.current=list.current?.scrollTop??0;report('');setEdit(item);
  };
  const save=async()=>{
    const pending=draft.save(model);render();
    if(await pending)back(true);else render();
  };
  const merge=()=>{
    if(!conflict)return;
    let next=conflict.merged;
    for(const item of conflict.conflicts){
      if(!Object.hasOwn(decisions,item.id))return;
      if(decisions[item.id])next=item.mine?putSkill(next,item.mine):{...next,custom:next.custom.filter(s=>s.id!==item.id)};
    }
    draft.reconcile(agent,next);decide({});report('최신 설정과 합쳤습니다. 내용을 확인하세요.');render();
  };
  const issue=edit?validateCustom(edit):'';
  const count=edit?Array.from(edit.instructions).length:0;
  const locked=draft.busy||draft.uncertain||!!confirm;
  const impact=model.room?.collaborations.some(f=>f.state==='working'&&f.reviewer_id===agent.id||
    ['working','reviewing'].includes(f.state)&&f.moderator_id===agent.id);
  const warn=draft.error||notice||(data.custom.length>20?'맞춤 지침을 20개 이하로 줄여 주세요.':'');
  return <Drawer opened position="right" size={428} onClose={close} title={<span title={name}>{edit?original?'맞춤 수정':'맞춤 추가':'스킬'} · {name}</span>}
    classNames={{content:'profile-sheet skill-sheet',body:'profile-body'}} closeButtonProps={{'aria-label':edit?'목록으로 돌아가기':'스킬 닫기'}}>
    {edit?<div className="skill-edit" key="edit">
      <label>이름<input autoFocus aria-label="스킬 이름" placeholder="예시 · 용어 보존" value={edit.name}
        onChange={e=>setEdit({...edit,name:e.target.value})}/></label>
      <label>지침 <small>{count.toLocaleString()} / 4,000</small>
        <textarea aria-label="맞춤 지침" placeholder="무엇을 어떻게 확인해야 하나요?" value={edit.instructions}
          onChange={e=>setEdit({...edit,instructions:e.target.value})}/></label>
    </div>:conflict?<div className="skill-scroll" key="compare">
      <strong>다른 창에서 프로필이 변경됐습니다.</strong>
      <p>겹치지 않는 변경은 합칩니다. 새 버전의 도구 차단 설정은 유지합니다.</p>
      {conflict.conflicts.map(item=><section key={item.id}><h3>같은 지침을 수정했습니다</h3>
        {[true,false].map(mine=>{
          const value=mine?item.mine:item.other;
          return <button className="skill-diff" key={String(mine)} aria-pressed={decisions[item.id]===mine} onClick={()=>decide({...decisions,[item.id]:mine})}>
            <strong>{mine?'내 변경':'최신 내용'} · {value?value.name+(value.enabled?'':' · 끔'):'삭제'} {decisions[item.id]===mine&&'✓'}</strong>
            {value&&<span>{value.instructions}</span>}
          </button>;
        })}</section>)}
      {!conflict.conflicts.length&&<div className="skill-merge"><p>최신 설정 · {countSkills(common,agent.skill_config)}</p>
        <p>합친 설정 · {countSkills(common,conflict.merged)}</p></div>}
    </div>:<div ref={list} key="list" className="skill-scroll">
      <p>모델 지침만 바뀝니다. 도구 권한은 유지됩니다.</p>
      <fieldset disabled={locked}>
        <h3>공통 <span>{common.filter(s=>!data.disabled.includes(s.id)).length}/{common.length}</span></h3>
        {common.map(item=><div key={item.id}>
          <div className="skill-row"><button aria-expanded={opened===item.id} onClick={()=>setOpened(opened===item.id?'':item.id)}>
            {opened===item.id?<IconChevronDown size={14}/>:<IconChevronRight size={14}/>}<span>{item.name}</span></button>
            <Switch label={item.name} checked={!data.disabled.includes(item.id)} onClick={()=>change(switchCommon(data,item.id))}/>
          </div>
          {opened===item.id&&<p className="skill-description">{item.instructions}</p>}
        </div>)}
        <h3>맞춤 <span>{data.custom.length}/20</span>
          <button className="skill-add" onClick={()=>open({id:'custom_'+crypto.randomUUID(),name:'',instructions:'',enabled:true})}
            disabled={data.custom.length>=20} aria-label="맞춤 추가"><IconPlus size={14}/> 추가</button></h3>
        {data.custom.map(item=><div className="skill-row" key={item.id}>
          <button data-custom={item.id} onClick={()=>open(item)} title={item.name}><IconChevronRight size={14}/><span>{item.name}</span></button>
          <Switch label={item.name} checked={item.enabled} onClick={()=>change(putSkill(data,{...item,enabled:!item.enabled}))}/>
        </div>)}
      </fieldset>
      {agent.capability_status==='configured_only'&&<p>문서 검사 전용 · 모델 연결 후 적용됩니다.</p>}
      {!!data.deny_tools.length&&<p>기존 도구 차단 {data.deny_tools.length}개 유지</p>}
    </div>}
    <div className="skill-footer">
      {confirm?<><p role="alert">{confirm==='delete'?'이 맞춤 지침을 목록에서 삭제할까요?':confirm==='reset'?'내 변경을 버리고 최신 설정을 불러올까요?':'저장하지 않은 변경을 버릴까요?'}</p>
        <div><button onClick={()=>ask('')}>취소</button><button className="skill-danger" onClick={()=>{
          if(confirm==='delete')change({...data,custom:data.custom.filter(s=>s.id!==edit?.id)});
          if(confirm==='reset'){draft.reconcile(agent,structuredClone(agent.skill_config));ask('');render();return;}
          leave();
        }}>{confirm==='delete'?'삭제 확인':'변경 버리기'}</button></div></>
      :edit?<>{issue&&edited&&<p role="status">{issue}</p>}<div>
        {original&&<button className="skill-danger" onClick={()=>ask('delete')}>삭제</button>}
        <button onClick={close}>취소</button>
        <button className="skill-save" disabled={!!issue||!edited} onClick={()=>{
          change(putSkill(data,{...edit,name:edit.name.trim(),instructions:edit.instructions.trim()}));leave(!original);
        }}>목록에 반영</button>
      </div></>:conflict?<div><button onClick={()=>ask('reset')}>최신 설정 사용</button>
        <button className="skill-save" disabled={conflict.conflicts.some(i=>!Object.hasOwn(decisions,i.id))} onClick={merge}>합쳐서 확인</button></div>:
      <>{warn&&<p role="status">{warn}</p>}
        {draft.changed&&<p className={impact?'skill-danger':''}>{impact?'이 대화에서 검토 인계나 모니터링이 중단될 수 있습니다.':'새 요청부터 적용 · 검토 인계나 관찰이 보류될 수 있습니다.'}</p>}
        <div><small>{demo?'체험판 · ':''}{draft.changed?'저장 전':'변경 없음'}</small>
          <button className="skill-save" disabled={!draft.changed||draft.busy||data.custom.length>20} onClick={save}>
            <IconCheck size={15}/>{draft.busy?'확인 중':draft.uncertain?'저장 확인':'변경 저장'}</button></div>
      </>}
    </div>
  </Drawer>;
}
