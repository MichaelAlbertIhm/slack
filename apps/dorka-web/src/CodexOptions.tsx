import {useState,useEffect,useRef,useLayoutEffect} from 'react';
import type {Agent,Transport} from './api';
import type {DraftContent,RunModel} from './draft';
import {IconCheck,IconPhoto} from '@tabler/icons-react';

type Entry={model:string;efforts:string[];default_effort:string;images:boolean};
type Props={account?:string;api:Transport;person:string;worker:Agent;content:DraftContent;blocked:boolean;
  back:()=>void;pick:(id:string,option?:RunModel)=>void};
const levels:Record<string,string>={none:'없음',minimal:'최소',low:'낮음',medium:'중간',high:'높음',xhigh:'최고'};
export const effortName=(value?:string)=>value?levels[value]||value:'';

export function CodexOptions({api,account,person,worker,content,blocked,back,pick}:Props){
  const {connection_id,target_id}=worker.binding;
  const current=content.run_model?.agent_id===worker.id?content.run_model:undefined;
  const [cursor,select]=useState(current?.model??'');
  const [level,choose]=useState(current?.effort??'');
  const choice=useRef<HTMLDivElement>(null);
  const move=useRef(false);
  useLayoutEffect(()=>{
    if(!move.current||!choice.current)return;
    move.current=false;
    choice.current.focus({preventScroll:true});
    choice.current.scrollIntoView({block:'nearest'});
  });
  const [list,setList]=useState<Entry[]>([]);
  const [query,filter]=useState('');
  const [error,fail]=useState('');
  const [reload,retry]=useState(0);
  const image=content.files?.some(f=>f.kind.startsWith('image/'));
  const selected=list.find(m=>m.model===cursor);
  const visible=list.filter(m=>m.model.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{
    let active=true;
    setList([]);fail('');
    void api.request<{models:Entry[]}>('GET','/api/connections/'+connection_id+'/models')
      .then(({models})=>{if(active){if(models.length)setList(models);else fail('사용 가능한 모델이 없습니다.');}})
      .catch(err=>{if(active)fail(err instanceof Error?err.message:'목록을 가져오지 못했습니다.');});
    return ()=>{active=false;};
  },[api,connection_id,reload]);
  const apply=()=>{
    if(!connection_id||!target_id||!selected||blocked||image&&!selected.images)return;
    pick(worker.id,{agent_id:worker.id,agent_revision:worker.revision,connection_id,target_id,
      model:selected.model,effort:level});
  };
  return <div className="role-picker model-picker codex-options">
    <button autoFocus className="compose-role" onClick={back}>‹ {person} · Codex</button>
    {(worker.thread_title||account)&&<small className="codex-thread"><bdi>{[account,worker.thread_title].filter(Boolean).join(' · ')}</bdi></small>}
    <button className="compose-role" disabled={blocked} onClick={()=>pick(worker.id)}>현재 대화 설정 유지</button>
    {error?<><small role="alert">{error}</small><button className="compose-role" onClick={()=>retry(n=>n+1)}>목록 다시 읽기</button></>:
     !list.length?<small role="status">모델 목록 확인 중…</small>:<>
       {list.length>6&&<input className="codex-query" aria-label="모델 검색" placeholder="모델 검색" value={query} onChange={e=>{filter(e.target.value);e.target.scrollIntoView({block:'start'});}}/>}
       <div className="role-list">
        {visible.map(row=><button key={row.model} className="compose-role route-option" aria-pressed={row.model===cursor}
          disabled={blocked||!!image&&!row.images} onClick={()=>{move.current=true;select(row.model);choose(row.default_effort);}}>
          <bdi>{row.model}</bdi>{row.images?<IconPhoto size={14} aria-label="이미지 지원"/>:<small>{image?'이미지 미지원':'텍스트'}</small>}
          {row.model===cursor&&<IconCheck size={15}/>}
        </button>)}
        {!visible.length&&<small role="status">일치하는 모델이 없습니다.</small>}
       </div>
       <div className="codex-apply" ref={choice} tabIndex={-1}>
       {selected&&<div className="codex-choice">
        <bdi>{selected.model}</bdi>
        {!!selected.efforts.length&&<label>추론 강도<select value={level} onChange={e=>choose(e.target.value)}>
          {!selected.default_effort&&<option value="">기존 설정</option>}
          {selected.efforts.map(e=><option key={e} value={e}>{effortName(e)}{e===selected.default_effort?' · 기본':''}</option>)}
        </select></label>}
       </div>}
       <small>전송하면 이 Codex 대화의 다음 요청에도 적용됩니다.</small>
       <button className="compose-role use-codex" disabled={blocked||!selected||!!image&&!selected.images||
        !!level&&!selected.efforts.includes(level)} onClick={apply}>작성창에 적용</button>
       </div>
     </>}
  </div>;
}
