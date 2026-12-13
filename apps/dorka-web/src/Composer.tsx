import React,{useLayoutEffect,useEffect,useRef,useState} from 'react';
import {ActionIcon,Badge,Button,Modal,Stack,Textarea} from '@mantine/core';
import {IconAdjustmentsHorizontal,IconArrowUp,IconChevronDown,IconChevronRight,IconX} from '@tabler/icons-react';
import {effortName} from './CodexOptions';
import {useTaskFiles,FileLabel,fileSummary} from './ComposerFiles';
import {ApiError} from './api';
import {characterImage} from './characters';
import type {CrewCardData} from './crew';
import {containsImportedText,assignmentError,type RunModel,type DraftContent,type DraftSession} from './draft';
import {HistoryReference,useHistoryTitle} from './HistoryPanel';
import {restoreSelection,selectionFromInput,type Workspace,type PublicReview} from './workspace';
import {sendShortcut} from './enter';
import {revealCaret} from './viewport';
import './composer.css';

import {CrewName,RolePicker,roles,allRoles,type Role} from './Roster';
import {fullName} from './identity';
type Panel=Role|'files'|'public'|'options'|'retry'|'compare'|'';
type Props={
  demo:boolean;roomTitle:string; model:Workspace; draft:DraftSession; crew:CrewCardData[]; mobile:boolean;
  input:React.RefObject<HTMLTextAreaElement|null>; picker:React.RefObject<HTMLButtonElement|null>;
  edit:(patch:Partial<DraftContent>)=>void; showTeam:(query?:string)=>void; showHistory:(id:string)=>void;
  showResult:(id:string)=>void;connect:()=>void;onExpired:()=>void;
};

function ReferenceSummary({model,value}:{model:Workspace;value:DraftContent}){
  const history=useHistoryTitle(model,value.history_chat_id);
  const task=model.room?.tasks.find(t=>t.id===value.source_task);
  const message=model.room?.messages.find(m=>m.id===value.source_message);
  return <small>{value.mode?'참조':'작업용 보관'} · {value.history_chat_id?history:
    task?.title||message?.body.slice(0,80)||'원문 확인 필요 · '+(value.source_task||value.source_message).slice(-6)}</small>;
}

export function Composer({showResult,demo,roomTitle,model,draft,crew,mobile,input,picker,edit,showTeam,showHistory,onExpired,connect}:Props){
  const [panel,setPanel]=useState<Panel>('');
  const [review,showReview]=useState<PublicReview>();
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const composing=useRef(false);
  const refocus=useRef(false);
  const opener=useRef<HTMLElement|null>(null);
  const sending=useRef(false);
  const c=draft.content;
  const task=c.mode;
  const selected=crew.find(a=>a.id===c.recipient);
  const workers=model.room?.members.filter(m=>m.kind==='agent').map(m=>m.profile)??[];
  const worker=workers.find(a=>a.id===c.recipient);
  const api=worker?.binding?.provider==='local_api'&&worker.owner_id===model.owner?model.state?.local_connections?.find(a=>a.id===worker.binding.connection_id):undefined;
  const pinned=c.run_model;
  const stale=task&&pinned&&(worker?.revision!==pinned.agent_revision||pinned.agent_id!==worker?.id||
    worker?.binding?.connection_id!==pinned.connection_id||(pinned.target_id?worker?.binding.target_id!==pinned.target_id:
      !api||api.revision!==pinned.connection_revision||!api.models.includes(pinned.model)));
  const engine=task&&selected?(pinned?.model||api&&worker?.binding.model||
    (worker?.binding.provider==='claude_code'&&worker.binding.model?worker.binding.model:selected.provider)):'';
  const routeLabel=[engine,task&&worker?.thread_title].filter(Boolean).join(' · ');
  const target=task?'담당자':'언급할 에이전트';
  const missing=task&&!c.recipient;
  const broken=task&&allRoles.find(role=>{
    const person=crew.find(a=>a.id===c[role]);
    return c[role]&&(!person||(role==='moderator'?person.moderatorLimit:person.unavailable));
  });
  const unavailable=broken?crew.find(a=>a.id===c[broken]):undefined;
  const reason=broken==='moderator'?unavailable?.moderatorLimit:unavailable?.unavailable;
  const external=model.externalRoutes(c);
  const hasFiles=!!(task&&c.files?.length);
  const fileIssue=!hasFiles||missing?'':worker?.owner_id!==model.owner||!['local_api','codex','claude_code'].includes(worker?.capability_status??'')?
    '첨부를 받을 수 있는 내 작업자를 선택하세요.':
    worker?.capability_status==='claude_code'&&c.files?.some(f=>!['text','pdf'].includes(f.kind))?
      'Claude Code는 글과 PDF만 받습니다. 이미지를 빼거나 담당자를 바꾸세요.':'';
  const issue=fileIssue||(stale?'모델 연결이 변경됐습니다. 담당자를 다시 선택하세요.':
    broken?roles[broken]+' · '+(reason||'참여 종료'):assignmentError(c,crew.map(a=>a.id)));
  const request=model.submissions.get(draft.room)?.request;
  const pending=request?.pending?.body;
  const unsent=pending&&!busy;
  const files=useTaskFiles({model,draft,edit,demo,open:()=>setPanel('files'),close:()=>{refocus.current=true;close();},expired:onExpired,blocked:!!pending||busy||draft.conflict});
  const ready=!files.busy&&!busy&&!pending&&!issue&&!draft.conflict&&!!c.text.trim();
  const extra=Number(!!c.reviewer)+Number(!!c.moderator);
  const role=allRoles.find(r=>r===panel);
  const close=()=>{if(files.uploading.current)return;if(files.active){files.back();return;}setPanel('');showReview(undefined);};
  useEffect(()=>{if(panel==='retry'&&!pending)close();},[panel,pending]);
  const title=panel==='files'?'파일 첨부':panel==='public'?review?.content.mode&&review.content.run_model?.target_id?'Codex 대화 설정 변경':review?.external?.length?'외부 API 전송 확인':'공개 범위 확인':role?(role==='recipient'?target:roles[role])+' 선택':panel==='retry'?'이전 전송 확인':panel==='compare'?'초안 비교':'역할 배정';
  const name=(id:string)=>{const a=crew.find(a=>a.id===id);return a?fullName(a):id?'참여 종료':'미지정';};
  const canPlace=model.room?.room.owner_id===model.owner;
  const emptyRoom=!crew.length&&!model.room?.messages.length&&!model.room?.tasks.length;
  const hideTarget=emptyRoom&&!c.recipient&&(!task||!c.text.trim());
  const noWorker=!crew.length&&!canPlace&&!c.recipient;
  const label=noWorker&&task?'담당자 없음':c.recipient?name(c.recipient):task?crew.length?'담당자 선택':'작업자 배치':'모두';
  const pick=()=>crew.length||c.recipient?setPanel('recipient'):showTeam();

  useEffect(()=>{
    const el=input.current;
    if(!el)return;
    restoreSelection(el,draft.content);
    let frame=0;
    const observer=new ResizeObserver(()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{if(!composing.current)revealCaret(el);});
    });
    observer.observe(el);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();};
  },[draft,input]);
  const restoreInput=()=>{
    if(!refocus.current)return;
    refocus.current=false;
    const el=input.current;
    if(!el||model.draft!==draft)return;
    el.focus({preventScroll:true});
    restoreSelection(el,draft.content);
    revealCaret(el);
  };
  useLayoutEffect(()=>{
    if(panel){
      const el=document.activeElement;
      if(el instanceof HTMLElement&&el.closest('.composer-zone'))opener.current=el;
      return;
    }
    if(!opener.current&&!refocus.current)return;
    const frame=requestAnimationFrame(()=>{
      const previous=opener.current;
      opener.current=null;
      if(refocus.current)restoreInput();
      else if(previous?.isConnected)previous.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[panel]);
  const run=async(action:()=>Promise<unknown>)=>{
    if(busy)return;
    setBusy(true);setNotice('');
    try{await action();}
    catch(error){
      if(error instanceof ApiError&&(error.status===401||error.code==='account_changed'))onExpired();
      else if(error instanceof ApiError&&error.code==='history_changed'&&model.draft===draft&&
              draft.content.history_chat_id&&draft.content.history_chat_id===c.history_chat_id&&draft.content.history_version===c.history_version)
        showHistory(c.history_chat_id);
      else setNotice(error instanceof Error?error.message:'처리하지 못했습니다.');
    }finally{setBusy(false);}
  };
  const attempt=(retryId?:string,consent?:PublicReview)=>{
    if(sending.current||busy||files.uploading.current)return;
    if(!consent){
      const check=model.reviewPublic(retryId);
      if(check){showReview(check);setPanel('public');return;}
    }
    sending.current=true;
    close();
    void run(()=>model.submit(retryId,false,consent)).finally(()=>{sending.current=false;});
  };
  const send=()=>{
    if(sending.current)return;
    if(!composing.current&&ready){
      attempt();
    }
    else if(missing&&!composing.current)picker.current?.focus();
  };
  const assign=(r:Role,id:string,option?:RunModel)=>{
    if(r==='recipient'&&task){refocus.current=true;setNotice('');edit({recipient:id,run_model:option});close();return;}
    if(r==='recipient')refocus.current=true;
    setNotice('');edit({[r]:id});setPanel(r==='recipient'?'':'options');
  };
  const change=(patch:Partial<DraftContent>)=>{setNotice('');edit(patch);};
  const update=(el:HTMLTextAreaElement)=>{
    const next=selectionFromInput(el);
    if(next.text!==c.text||next.selection_start!==c.selection_start||next.selection_end!==c.selection_end||next.reversed!==c.reversed)change(next);
  };
  const threadChange=review?.content.mode&&review.content.run_model?.target_id?review.content.run_model:undefined;
  const reviewWorker=workers.find(a=>a.id===review?.content.recipient);
  const reviewProvider=crew.find(a=>a.id===review?.content.recipient)?.provider;
  const reviewAccount=(reviewWorker?.binding?.provider==='codex'?model.state?.connections:model.state?.local_connections)?.find(a=>a.id===reviewWorker?.binding?.connection_id)?.name;
  const changedReceiver=review?.content.mode&&review.content.files?.length&&review.content.files_for&&
    review.content.files_for!==review.content.recipient?review.content.files_for:'';
  const parked=[c.inactive_recipient&&name(c.inactive_recipient),c.run_model?.model,c.files?.length&&'파일 '+c.files.length+'개'].filter(Boolean).join(' · ');
  const reviewModel=review?.content.run_model?.model||(reviewWorker&&['local_api','claude_code'].includes(reviewWorker.binding?.provider??'')?reviewWorker.binding.model:'');
  const details=(value:DraftContent)=> <div className="compose-summary">
    <strong>{value.mode?'작업 요청 · '+name(value.recipient):'대화 · 모두에게 공개'+(value.recipient?' · '+name(value.recipient)+' 언급':'')}</strong>
    {value.mode&&!!value.files?.length&&<small>첨부 · {fileSummary(value.files)}</small>}
    {value.mode&&value.run_model&&<small>{value.run_model.target_id?'Codex 대화':'이번 요청만'} · {value.run_model.model} {effortName(value.run_model.effort)}</small>}
    {value.mode&&value.reviewer&&<small>검토자 · {name(value.reviewer)}</small>}
    {value.mode&&value.moderator&&<small>모더레이터 · {name(value.moderator)}</small>}
    {(value.history_chat_id||value.source_message||value.source_task)&&<ReferenceSummary key={value.history_chat_id} value={value} model={model}/>}
    <p>{value.text||'내용 없음'}</p>
  </div>;
  return <div className="composer-zone"><div className="chat-column">
    {(request?.checking||pending&&busy&&draft.dirty)&&<div className="compose-warning" role="status">
      {request?.checking?'접수 확인 중':'전송 중'}{draft.dirty?' · 추가 입력 저장 대기':''}
    </div>}
    {unsent&&!request?.checking&&<button className="compose-warning" onClick={()=>{setNotice('');setPanel('retry');}}>접수 미확인 · 요청 보기<IconChevronRight size={16}/></button>}
    {draft.error&&<button className="compose-warning" disabled={busy} title={draft.error} onClick={()=>void run(async()=>{
      if(draft.conflict){await draft.inspectConflict();setPanel('compare');}
      else await draft.flush();
    })}>{draft.conflict?'다른 화면에서 변경됨 · 초안 비교':'초안 저장 실패 · 다시 저장'}<IconChevronRight size={16}/></button>}
    {!unsent&&!draft.error&&broken&&!notice&&<button className="compose-warning" onClick={()=>setPanel(broken)}>{issue} · 변경<IconChevronRight size={16}/></button>}
    {!unsent&&!draft.error&&(notice||issue&&!missing&&!broken)&&<div className="compose-warning" role="alert">{notice||issue}</div>}
    <div className="composer-box" {...files.dropArea}>
      {files.chip}
      {task&&c.history_chat_id&&<HistoryReference key={c.history_chat_id} id={c.history_chat_id} model={model}
        active open={()=>showHistory(c.history_chat_id)} remove={()=>change({history_chat_id:''})}/>}
      {task&&(c.source_message||c.source_task)&&<div className="history-reference">{c.source_task?<button className="reference-task" aria-label="참조 답변 원문 확인" onClick={()=>showResult(c.source_task)}>
          <span>답변 참조 · {model.room?.tasks.find(t=>t.id===c.source_task)?.title||'이전 작업'}</span><IconChevronRight size={14}/>
        </button>:<Badge color="gray">기존 메시지 참조</Badge>}
        <ActionIcon variant="subtle" aria-label="기존 참조 해제" size={28} onClick={()=>change({source_message:'',source_task:''})}><IconX size={18}/></ActionIcon></div>}
      {!task&&<div className="compose-scope"><span>모두에게 공개{c.recipient?' · '+name(c.recipient)+' 언급':''}</span>
        {(c.history_chat_id||c.source_message||c.source_task||c.run_model||!!c.files?.length)&&<small title={parked}>작업용 보관{parked&&' · '+parked}</small>}</div>}
      <Textarea ref={input} className="composer-input" aria-label="요청 작성" variant="unstyled" placeholder={task?'어떤 작업을 맡길까요?':'메시지를 입력하세요…'}
        autosize minRows={1} maxRows={mobile?4:7} maxLength={6000} value={c.text}
        onPaste={files.paste} onChange={e=>update(e.currentTarget)} onSelect={e=>update(e.currentTarget)}
        onScroll={e=>{if(e.currentTarget.scrollTop!==draft.content.scroll)edit({scroll:e.currentTarget.scrollTop});}}
        onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}
        onKeyDown={e=>sendShortcut(e,composing.current,send)}/>
      <div className="compose-actions">
        {files.attach}
        <div className="compose-modes" role="group" aria-label="메시지 종류">
          <button aria-label="일반 대화" aria-pressed={!task} onClick={()=>change({mode:false})}>대화</button>
          <button aria-label="작업 요청" aria-pressed={task} onClick={()=>change({mode:true})}>작업</button>
        </div>
        {!hideTarget&&<button ref={picker} className="compose-target" disabled={noWorker} data-required={missing&&!!c.text.trim()} onClick={pick}
          aria-label={c.recipient||!task?target+' 변경 · '+label:label} title={noWorker?'관리자만 작업자를 배치할 수 있습니다.':label+(routeLabel?' · '+routeLabel:'')} aria-description={routeLabel||undefined} aria-haspopup="dialog">
          {selected&&<span className="task-portrait"><img src={characterImage(selected.character)} alt=""/></span>}
          {selected?<CrewName agent={selected}/>:<span>{missing&&!noWorker?<>{crew.length?'담당자':'작업자'}<span className="compose-verb">{crew.length?' 선택':' 배치'}</span></>:label}</span>}{engine&&<span className="compose-engine" data-pinned={!!pinned}>{engine.length>12?<><span>{engine.slice(0,-5)}</span><span>{engine.slice(-5)}</span></>:engine}</span>}{!noWorker&&<IconChevronDown size={14}/>}
        </button>}
        {task&&(!!crew.length||!!extra)&&<button className="compose-roles" aria-label="작성 옵션" aria-haspopup="dialog" title="검토자와 모더레이터" onClick={()=>setPanel('options')}>
          <IconAdjustmentsHorizontal size={16}/>{extra>0&&<small>{extra}</small>}
        </button>}
        <ActionIcon aria-label={external.length?'외부 API 전송 확인':task&&pinned?.target_id?'Codex 변경 확인':hasFiles?'첨부 전송 확인':containsImportedText(c.text)?'공개 범위 확인':task?'작업 요청 보내기':'메시지 보내기'} title={issue||undefined} loading={busy} disabled={!ready} onClick={send}><IconArrowUp size={16}/></ActionIcon>
      </div>
    </div>
    {!mobile&&<div className="composer-hint">{draft.conflict?'초안 비교 필요':draft.error?'초안 저장 실패':draft.saving?'초안 저장 중':draft.dirty?'초안 저장 대기':'초안 저장됨'} · Ctrl+Enter로 전송</div>}
  </div>
  <Modal opened={!!panel} onClose={close} classNames={{content:'compose-sheet'}}
    returnFocus={false} title={title} centered size="sm" closeButtonProps={{'aria-label':'닫기'}}>
    <div className="compose-panel">
      {(panel==='files'||panel==='public'&&files.active)&&files.sheet}
      {panel==='public'&&review&&!files.active&&<section className="compose-public">
        <strong tabIndex={-1} data-autofocus>{roomTitle}</strong>
        {containsImportedText(review.content.text)&&<span>본문 속 과거 대화도 방 참여자 모두에게 보입니다.</span>}
        {!!review.external?.length&&<section className="file-review">
          {review.external.map(r=><bdi key={r.id}>{r.role} · {name(r.id)} · {r.account} · {r.model}</bdi>)}
          <small>요청과 역할별 맥락이 외부 서비스에 전달되며 API 요금이 발생할 수 있습니다.</small>
        </section>}
        {threadChange&&<section className="file-review">
          <bdi>{[reviewAccount,reviewWorker?.thread_title].filter(Boolean).join(' · ')}</bdi>
          <bdi>{[name(review.content.recipient),threadChange.model,effortName(threadChange.effort)].filter(Boolean).join(' · ')}</bdi>
          <small>연결된 Codex 대화의 이후 요청에도 적용됩니다. 데스크톱에서 이어갈 때도 유지됩니다.</small>
        </section>}
        {review.content.mode&&!!review.content.files?.length&&<section className="file-review">
          {changedReceiver?<strong>첨부 {review.content.files.length}개 · 수신자 변경<br/><bdi>{name(changedReceiver)}</bdi> → <bdi>{name(review.content.recipient)}</bdi></strong>:
            <span>파일 수신 · {name(review.content.recipient)}</span>}
          {!threadChange&&!review.external?.some(r=>r.id===review.content.recipient)&&<bdi>{[reviewAccount||reviewProvider,reviewWorker?.thread_title,reviewModel].filter(Boolean).join(' · ')}</bdi>}
          {review.content.files.map(f=><button key={f.id} ref={files.register(f.id)} className="compose-role" onClick={()=>files.inspect(f)} aria-label={f.name+' 전달 내용 확인'}>
            <FileLabel value={f.name}/><span>{f.kind==='pdf'?'추출한 본문':f.kind==='text'?'텍스트':'이미지'}</span><IconChevronRight size={14}/>
          </button>)}
          {reviewWorker?.capability_status==='claude_code'?<small>파일의 글이 이 Claude 대화에 남습니다. 이후 이 대화는 이 방에서만 쓸 수 있습니다. 답변은 방 전체에 보입니다.</small>:
            <small>파일은 담당자에게만 전달합니다. 본문과 답변은 방 전체에 공개되며 연결된 서비스에 남을 수 있습니다.</small>}
          {review.content.files.some(f=>f.kind.startsWith('image/'))&&<small>이미지 입력을 지원하는 모델이 필요합니다.</small>}
        </section>}
        <div tabIndex={0} aria-label="공개할 본문">{review.content.text}</div>
        <div className="public-actions">
          <Button variant="default" onClick={()=>{if(review.retryId){setPanel('retry');showReview(undefined);}else{refocus.current=true;close();}}}>
            {review.retryId?'돌아가기':threadChange||review.external?.length||review.content.files?.length?'돌아가서 수정':'본문 수정'}
          </Button>
          <Button color="orange" variant="light" disabled={busy} onClick={()=>attempt(review.retryId,review)}>{threadChange?'설정 변경 후 전송':review.external?.length?'외부 API로 전송':review.content.mode&&review.content.files?.length?changedReceiver?'수신자 변경 후 전송':'첨부와 함께 전송':'방에 공개 전송'}</Button>
        </div>
      </section>}
      {panel==='options'&&<>
        {allRoles.map(r=><button key={r} className="compose-role" onClick={()=>setPanel(r)}>
          <strong>{roles[r]}</strong><span>{name(c[r])}</span><IconChevronRight size={18}/>
        </button>)}
        <Button onClick={()=>{refocus.current=true;close();}}>완료</Button>
      </>}
      {role&&<RolePicker key={role} role={role} crew={crew} c={c} pick={(id,option)=>assign(role,id,option)}
        routes={task&&role==='recipient'?{workers,accounts:model.state?.connections,codex:draft.codexModels?model.api:undefined,connections:draft.requestOptions?model.state?.local_connections??[]:[],connect:canPlace?()=>{close();connect();}:undefined}:undefined}
        place={canPlace?q=>{close();showTeam(q);}:undefined}/>}
      {panel==='retry'&&pending&&<Stack gap={12}>
        {details({...c,files:model.submissions.get(draft.room)?.sent.files,run_model:pending.run_model as RunModel|undefined,text:String(pending.text??pending.body),recipient:String(pending.agent_id??pending.target_id??''),
          mode:!!pending.agent_id,reviewer:String(pending.reviewer_id??''),moderator:String(pending.moderator_id??''),
          history_chat_id:String(pending.history_chat_id??''),source_message:String(pending.source_message_id??''),source_task:String(pending.source_task_id??'')})}
        <span className="receipt-status" data-error={!!notice} role="status">{busy?'접수 확인 중…':notice||'재시도해도 같은 요청은 한 번만 처리됩니다.'}</span>
        <div className="receipt-actions">
          <Button variant="default" disabled={busy} onClick={()=>attempt(String(pending.client_id))}>같은 내용으로 재시도</Button>
          <Button disabled={busy} onClick={()=>void run(()=>model.submit(String(pending.client_id),true))}>접수 확인</Button>
        </div>
      </Stack>}
      {panel==='compare'&&draft.remote&&<Stack gap={8}>
        <strong>이 화면</strong>{details(c)}
        <strong>다른 화면</strong>{details(draft.remote.content)}
        <span>선택한 초안만 남습니다.</span>
        <Button onClick={()=>{close();void run(()=>draft.keepLocal());}}>내 내용으로 저장</Button>
        <Button variant="default" onClick={()=>{
          draft.useRemote();close();setNotice('');
          requestAnimationFrame(()=>{if(input.current&&model.draft===draft)restoreSelection(input.current,draft.content);});
        }}>다른 화면의 내용 사용</Button>
      </Stack>}
    </div>
  </Modal>
  </div>;
}
