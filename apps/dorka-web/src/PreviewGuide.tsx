import {useRef,useState} from 'react';
import {Modal} from '@mantine/core';
import {IconInfoCircle} from '@tabler/icons-react';
import type {Workspace} from './workspace';

export function PreviewGuide({model}:{model:Workspace}){
  const [open,setOpen]=useState(false);
  const field=useRef<HTMLTextAreaElement>(null);
  const [selected,setSelected]=useState(false);
  const select=()=>{field.current?.focus();field.current?.select();setSelected(true);};
  const home=location.protocol==='https:'&&location.pathname==='/preview'?new URL('/',location.href).href:'';
  const pending=[...model.peers.values()].some(d=>d.locked)||[...model.credits.values()].some(c=>c.locked)||[...model.goalEntries.values()].some(g=>g.locked)||model.busy||model.creating||model.approvalAttempts.size>0||model.submissions.size>0||
    [...model.corrections.values()].some(c=>c.sending||c.request.pending)||
    [...model.placements.values()].some(p=>p.pending);
  const draft=[...model.peers.values()].some(d=>d.dirty)||[...model.credits.values()].some(c=>c.dirty)||[...model.goalEntries.values()].some(g=>g.dirty)||[...model.drafts.values()].some(d=>d.content.text||d.dirty||d.conflict)||
    [...model.corrections.values()].some(c=>c.changed&&!c.sent);
  return <>
    <button className="demo-tag" aria-label="체험판 안내" aria-haspopup="dialog" onClick={()=>{setSelected(false);setOpen(true);}}>
      체험판<IconInfoCircle size={14}/></button>
    <Modal opened={open} onClose={()=>setOpen(false)} title="체험판 안내" centered size={368}
      closeButtonProps={{'aria-label':'체험판 안내 닫기'}} className="preview-guide">
      <div className="preview-body">
        <p>모델과 명령을 실행하지 않는 샘플입니다.</p>
        <p>새로고침하면 체험 기록이 사라집니다.</p>
        {home&&<>
          <div className="preview-real"><strong>실제 작업실</strong>
            <span>Google 로그인은 PC에서 승인하세요.</span>
            <textarea aria-label="실제 작업실 주소" ref={field} rows={2} readOnly
              className="preview-url" value={home} onFocus={e=>e.target.select()} onClick={select}/>
            <span role="status">{selected?'복사한 뒤 새 탭 주소창에 붙여넣으세요.':'주소를 복사해 새 탭에서 열어 보세요.'}</span>
            <button onClick={select}>실제 작업실 주소 선택</button>
          </div>
          {pending?<p role="status">요청 결과를 확인할 때까지 이 탭을 유지하세요.</p>:
            draft&&<p role="status">작성 중인 내용은 실제 계정으로 옮겨지지 않습니다.</p>}
        </>}
      </div>
    </Modal>
  </>;
}
