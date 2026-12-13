import {roomTags,fullName} from './identity';
import {useLayoutEffect,useRef} from 'react';
import {Button} from '@mantine/core';
import {IconChevronLeft} from '@tabler/icons-react';
import type {Room,Collaboration} from './api';
import type {Correction} from './correction';
import {choices,roleNames,roles} from './correction';

type Props={draft:Correction;flow:Collaboration;room:Room;suggestion:string;close:()=>void;send:()=>void;notify:()=>void;busy:boolean};

export function CorrectionEditor({draft,flow,room,suggestion,close,send,notify,busy}:Props){
  const tags=roomTags(room);
  const input=useRef<HTMLTextAreaElement>(null);
  const retry=!!draft.request.pending;
  const disabled=draft.locked||busy;
  const reason=draft.reason(flow,room);
  const warning=draft.error||(reason!=='수정할 내용을 입력하세요.'?reason:'');
  useLayoutEffect(()=>{input.current?.focus({preventScroll:true});},[]);
  const add=(text:string)=>{
    draft.add(text);
    notify();
    requestAnimationFrame(()=>{
      const el=input.current;
      if(!el)return;
      el.focus();el.setSelectionRange(el.value.length,el.value.length);el.scrollTop=el.scrollHeight;
    });
  };
  return <>
    <section className="flow-scroll correction-editor">
      <div className="correction-fields">
        {roles.map(role=>{
          const profiles=choices(room,draft.owner,role),id=draft.selection[role];
          const stale=!!id&&!profiles.some(a=>a.id===id&&a.revision===draft.versions[role]);
          const original=flow[role];
          const originalName=room.members.find(m=>m.participant_id===original)?.profile?.name;
          return <label key={role}>{roleNames[role]}
            <select disabled={disabled} aria-label={'수정 요청 '+roleNames[role]}
              value={stale?'stale':id} onChange={e=>{draft.pick(role,e.target.value,room);notify();}}>
              {stale&&<option value="stale" disabled>다시 선택</option>}
              <option value="" disabled={role==='agent_id'}>{role==='agent_id'?'선택':'없음'}</option>
              {profiles.map(a=><option key={a.id} value={a.id}>{fullName({name:a.name,tag:tags.get(a.id)})} · {a.role}</option>)}
            </select>
            {original!==id&&original&&<small>기존 {originalName||'참여자'}</small>}
          </label>;
        })}
      </div>
      <div className="correction-tools">
        {flow.request_text&&<button disabled={disabled} onClick={()=>add(flow.request_text!)}>원 요청 넣기</button>}
        {suggestion&&<button disabled={disabled} onClick={()=>add(suggestion)}>수정 제안 넣기</button>}
        <small>{draft.text.length.toLocaleString('ko-KR')} / 6,000</small>
      </div>
      <textarea aria-label="수정할 작업 내용" maxLength={6000} ref={input} value={draft.text} disabled={disabled}
        placeholder="담당자에게 보낼 내용을 적어 주세요." onChange={e=>{draft.write(e.target.value);notify();}}/>
      <small>이 창에 임시 보관 · 기존 초안과 참조 유지</small>
    </section>
    <footer className="correction-footer">
      {room.members.some(m=>m.kind==='agent'&&m.profile.owner_only&&Object.values(draft.selection).includes(m.profile.id))&&
        <p>외부 API로 전송하며 요금이 발생할 수 있습니다.</p>}
      {warning?<p role="alert">{warning}</p>:<p>보내면 원래 인계를 끝내고 새 작업을 시작합니다.</p>}
      <div>
      <button className="correction-back" disabled={draft.sending} onClick={close}><IconChevronLeft size={14}/> 협업 기록</button>
      <Button disabled={busy||draft.sending||!retry&&!!reason} onClick={send}>
        {draft.sending?'전송 확인 중':retry?'같은 요청으로 다시 확인':'수정 요청 보내기'}
      </Button>
      </div>
    </footer>
  </>;
}
