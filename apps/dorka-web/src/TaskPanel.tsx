import {effortName} from './CodexOptions';
import {detailReading} from './reading';
import {FeedbackPanel} from './FeedbackPanel';
import {ScorePanel} from './ScorePanel';
import {CrewName} from './Roster';
import {roomTags} from './identity';
import {onInputEnter} from './enter';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,Button,Drawer,Group,Loader,TextInput} from '@mantine/core';
import {IconArrowLeft,IconChevronLeft,IconChevronRight,IconListCheck,IconRefresh,IconSearch,IconX} from '@tabler/icons-react';
import type {Room,Task,Transport,TaskHit} from './api';
import {Highlight,SearchTitle} from './TaskHighlight';
import {TaskArchive,taskOriginal,matchFor} from './tasks';
import {archiveLabel,taskCard} from './cards';
import {characterImage} from './characters';
import {useOverlayGuard,usePanelBack} from './useOverlayGuard';
import './tasks.css';
import {CommandChecks,GitReview} from './TaskReview';
import {ResultReader} from './ResultReader';
import type {Workspace} from './workspace';

const labels:Record<string,string>={'':'전체 상태',attention:'확인 필요',approval:'승인 대기',held:'협업 보류',active:'실행 중',queued:'대기 중',completed:'실행 완료',failed:'실패',stop_requested:'중지 요청',stopped:'중지됨',interrupted:'중단됨',detached:'수신 중지'};
type Props={
  model:Workspace;onRequest:()=>void;
  api:Transport;owner:string;room:string;live:Room|null;reviewing:boolean;initialFilter?:string;
  opened:boolean;initial:Pick<Task,'id'>|null;onClose:()=>void;onUpdated:()=>Promise<unknown>;
  onApproval:(id:string)=>void;onProblem:(id:string)=>void;
};
type Run=(fn:()=>Promise<unknown>)=>Promise<void>;
const timestamp=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const duration=(seconds:number)=>seconds<60?Math.floor(seconds)+'초':seconds<3600?
  Math.floor(seconds/60)+'분 '+Math.floor(seconds%60)+'초':Math.floor(seconds/3600)+'시간 '+Math.floor(seconds/60%60)+'분';
function Meta({task,live,tag,row=false}:{task:Task;tag?:string;live:Room;row?:boolean}){
  const agent=live.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
  const view=taskCard(task,live);
  return <span className="archive-meta" data-tone={view.color}>
    {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
    <strong>{!agent&&tag&&<small>이전</small>}<CrewName agent={{name:task.agent_name||agent?.name||'에이전트',tag}}/></strong>
    <span className="card-state">{row?archiveLabel(task,view):view.label+(task.state==='queued'&&task.queue_position?' · '+task.queue_position+'번':'')}</span>
    {task.created&&<time dateTime={new Date(task.created*1000).toISOString()}>{timestamp.format(task.created*1000)}</time>}
  </span>;
}

function RequestInfo({task}: {task:Task}){
  const route=task.input_route;
  const kinds=task.file_kinds?.map(k=>k==='text'?'텍스트':k==='pdf'?'PDF 본문':'이미지')??[];
  const files=[...new Set(kinds)].map(kind=>kind+' '+kinds.filter(k=>k===kind).length);
  const label=[task.requested_model&&'요청 모델 · '+task.requested_model,effortName(task.requested_effort),
    task.input_file_count&&'첨부 '+task.input_file_count+'개'].filter(Boolean).join('　');
  if(!route&&!files.length)return label?<div className="task-input-info">{label}</div>:null;
  return <details className="task-input-info" key={task.id}>
    <summary>{label||'요청한 대화'}</summary>
    {route&&<div>연결 · <bdi>{[route.account,route.thread].filter(Boolean).join(' · ')}</bdi></div>}
    {!!files.length&&<div>요청에 포함 · {files.join(' · ')}</div>}
  </details>;
}

export function TaskPanel({model,onRequest,api,owner,room,live,reviewing,opened,initial,initialFilter='',onClose,onUpdated,onApproval,onProblem}:Props){
  const [,render]=useState(0);
  const archive=useMemo(()=>new TaskArchive(api,owner,room,()=>render(v=>v+1)),[api,owner,room,opened]);
  const [review,setReview]=useState<TaskArchive|null>(null);
  const [browsing,setBrowsing]=useState(!initial);
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [overflow,setOverflow]=useState(false);
  const [atBottom,setAtBottom]=useState(false);
  const [scores,showScores]=useState(false);
  const [feedback,discuss]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const restoreChild=useRef<HTMLButtonElement|null>(null);
  const suspended=useOverlayGuard(reviewing||scores||!!feedback);
  const area=useRef<HTMLDivElement|null>(null);
  const [scrollArea,setScrollArea]=useState<HTMLDivElement|null>(null);
  const mountArea=useCallback((el:HTMLDivElement|null)=>{area.current=el;setScrollArea(el);},[]);
  const position=useRef(0);
  const prior=useRef('');
  const ticket=useRef(0);
  const restoreFocus=useRef(false);
  const run:Run=async fn=>{
    const id=++ticket.current;
    setBusy(true);setError('');
    try{await fn();}
    catch(e){if(ticket.current===id)setError(e instanceof Error?e.message:'작업 기록을 열지 못했습니다.');}
    finally{if(ticket.current===id)setBusy(false);}
  };
  useEffect(()=>{
    if(!opened||!room)return;
    setConfirmation('');discuss('');showScores(false);setQuery('');setFilter(initialFilter);setBrowsing(!initial);setAtBottom(false);
    position.current=0;prior.current='';restoreFocus.current=false;
    void run(()=>initial?archive.select(initial.id):archive.load('',initialFilter));
    return ()=>{++ticket.current;};
  },[opened,archive,initial?.id,initialFilter,room]);
  useLayoutEffect(()=>{
    if(opened&&live?.room.id===room){
      archive.sync(live.tasks);render(v=>v+1);
    }
  },[opened,live,room,archive]);
  useLayoutEffect(()=>{
    if(!opened||!area.current)return;
    const el=area.current;
    el.scrollTop=browsing?position.current:0;
    if(!browsing)el.focus({preventScroll:true});
  },[opened,browsing,scrollArea]);
  useLayoutEffect(()=>{
    if(!opened||!browsing||busy||!area.current||!restoreFocus.current)return;
    restoreFocus.current=false;
    const priorRow=Array.from(area.current.querySelectorAll<HTMLButtonElement>('button[data-task]'))
      .find(b=>b.dataset.task===prior.current);
    (priorRow??area.current).focus({preventScroll:true});
    priorRow?.scrollIntoView({block:'nearest'});
  },[opened,browsing,busy]);
  useLayoutEffect(()=>{
    if(!opened){restoreChild.current=null;return;}
    if(suspended||!restoreChild.current)return;
    const target=restoreChild.current;
    restoreChild.current=null;
    const frame=requestAnimationFrame(()=>{
      if(target.isConnected&&!target.disabled&&target.offsetWidth){
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'nearest'});
      }else area.current?.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[opened,suspended]);
  const task=archive.selected;
  const attachment=task?.history_attachment;
  const confirm=!!task&&task.can_stop&&confirmation===task.state;
  useLayoutEffect(()=>{if(!confirm)setConfirmation('');},[confirm,task?.id]);
  const original=task&&taskOriginal(task,room);
  const match=task?archive.hits.get(task.id):undefined;
  const hit=task&&matchFor(task,match);
  const requestHit=hit&&(hit.source==='request'||hit.source==='review')?hit:undefined;
  useLayoutEffect(()=>{
    const el=area.current;
    if(!el||!opened||browsing||!hit)return;
    const request=el.querySelector<HTMLDetailsElement>('.archive-original');
    if(request&&requestHit)request.open=true;
    const mark=el.querySelector('mark');
    if(!mark)return;
    const reveal=()=>{
      const rect=mark.getBoundingClientRect(),bounds=el.getBoundingClientRect();
      if(rect.top<bounds.top||rect.bottom>bounds.bottom-6||rect.left<bounds.left||rect.right>bounds.right)
        mark.scrollIntoView({block:'center',inline:'center'});
    };
    reveal();
    // Measuring a long result mounts the bottom controls one render later.
    const frame=requestAnimationFrame(reveal);
    return ()=>cancelAnimationFrame(frame);
  },[opened,browsing,task?.id,hit,requestHit,scrollArea]);
  useLayoutEffect(()=>{
    const el=scrollArea;
    if(!opened||browsing||!el||!task){setOverflow(false);return;}
    const measure=()=>{
      const footer=el.parentElement?.querySelector('.archive-jump')?.clientHeight??0;
      setOverflow(el.scrollHeight-el.clientHeight>footer+2);
      setAtBottom(el.scrollHeight-el.scrollTop-el.clientHeight<24);
    };
    const forget=detailReading(el);
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    for(const child of el.children)observer.observe(child);
    measure();
    return ()=>{observer.disconnect();forget();};
  },[opened,browsing,scrollArea,task?.id,!!live]);
  const view=task&&live?taskCard(task,live):null;
  const closedFlow=task&&(task.stopped_flow_id||live?.collaborations.find(f=>f.state==='stopped'&&(f.review_task_id===task.id||f.worker_task_id===task.id))?.id);
  const page=archive.page;
  const tags=live&&roomTags(live,[...(page?.tasks??[]),...(task?[task]:[])]);
  const resetPosition=()=>{position.current=0;prior.current='';if(area.current)area.current.scrollTop=0;};
  const search=(q:string,state:string)=>{
    setQuery(q);setFilter(state);
    void run(async()=>{await archive.load(q.trim(),state);resetPosition();});
  };
  const select=(id:string)=>void run(async()=>{
    const own=ticket.current;
    position.current=area.current?.scrollTop??0;prior.current=id;
    await archive.select(id);
    if(own!==ticket.current||archive.selected?.id!==id)return;
    setBrowsing(false);setAtBottom(false);
  });
  const back=()=>void run(async()=>{
    const own=ticket.current;
    if(page?.state)await archive.load(page.query,page.state,page.before);
    if(own===ticket.current){restoreFocus.current=true;setBrowsing(true);}
  });
  const refresh=()=>void run(async()=>{await archive.refresh();await onUpdated();});
  const git=review===archive&&task?.can_inspect_changes&&!browsing;
  const leaveReview=()=>{
    if(archive.diff){archive.closeComparison();return;}
    setReview(null);
    requestAnimationFrame(()=>area.current?.querySelector<HTMLButtonElement>('.open-git')?.focus({preventScroll:true}));
  };
  const cancelStop=()=>{
    setConfirmation('');
    requestAnimationFrame(()=>area.current?.querySelector<HTMLButtonElement>('.archive-stop')?.focus({preventScroll:true}));
  };
  const previous=()=>{
    if(git){leaveReview();return;}
    if(confirm){cancelStop();return;}
    if(!browsing&&busy)return;
    if(!browsing&&page){back();return;}
    onClose();
  };
  const stage=git?(archive.diff?'diff':'files'):browsing?'list':confirm?'confirm':'details';
  const heading=usePanelBack(opened&&!suspended,stage,previous,!busy);
  const title=git?<div ref={heading} className="archive-heading">
    <button aria-label={archive.diff?'변경 목록으로':'작업 상세로'} onClick={leaveReview}><IconArrowLeft size={20}/></button>
    <span>{archive.diff?'파일 비교 · 읽기 전용':'Git 변경 파일'}</span>
  </div>:<div ref={heading} className="archive-heading">
    {!browsing&&<button aria-label={confirm?'확인 취소':page?'작업 목록으로':'대화로 돌아가기'} disabled={busy} onClick={previous}><IconArrowLeft size={20}/></button>}
    <span>{browsing?'작업 기록':'작업 상세'}</span>
    {browsing&&live?.scoreboard&&<button className="score-trigger" onClick={e=>{restoreChild.current=e.currentTarget;showScores(true);}}>팀 성과</button>}
    {busy&&<Loader size={16} aria-label="불러오는 중"/>}
    {!browsing&&!busy&&<button aria-label="상태 새로고침" onClick={refresh}><IconRefresh size={18}/></button>}
  </div>;
  return <><Drawer opened={opened} onClose={onClose} closeOnEscape={false}
    trapFocus={!suspended} closeOnClickOutside={!suspended} title={title} position="right" size={640}
    closeButtonProps={{'aria-label':'작업 기록 닫기'}} classNames={{content:'archive-drawer',body:'task-archive'}}>
    {git&&<div className="git-container"><GitReview archive={archive}/></div>}
    {error&&!git&&<Alert color="red" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
    {browsing&&<div role="search" className="archive-search">
      <TextInput aria-label="제목, 요청 또는 결과 검색" placeholder="제목 · 요청 · 결과" maxLength={200} value={query}
        onChange={e=>setQuery(e.currentTarget.value)} enterKeyHint="search" onKeyDown={onInputEnter(()=>search(query,filter),busy)}
        rightSection={query?<button type="button" aria-label="작업 검색 지우기" onClick={()=>search('',filter)}><IconX size={16}/></button>:null}/>
      <button className="apply-search" type="button" onClick={()=>search(query,filter)} aria-label="작업 검색" disabled={busy}><IconSearch size={19}/></button>
      <select aria-label="작업 상태" value={filter} disabled={busy} onChange={e=>search(query,e.currentTarget.value)}>
        {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </div>}
    <div className="archive-scroll" hidden={!!git} ref={mountArea} role="region" aria-label={browsing?'작업 목록':'작업 내용'} tabIndex={0}
      onScroll={e=>{const el=e.currentTarget;setAtBottom(el.scrollHeight-el.scrollTop-el.clientHeight<24);}}>
      {browsing&&page&&live&&<>
        <div className="archive-count" role="status">
          {page.query&&<span title={page.query}>“{page.query}”</span>}
          {archive.cursors.length>1||page.has_more?archive.cursors.length+'페이지 · ':''}{page.tasks.length}건
        </div>
        <div className="task-archive-list">{page.tasks.map(t=>
          <button className="archive-row" key={t.id} data-task={t.id} disabled={busy} onClick={()=>select(t.id)}>
            <Meta task={t} live={live} tag={tags?.get(t.agent_id)} row/>
            <SearchTitle title={t.title} hit={archive.hits.get(t.id)}/>
          </button>)}</div>
        {!page.tasks.length&&<div className="archive-empty"><IconListCheck/><strong>{page.query||page.state?'조건에 맞는 작업이 없습니다':'아직 작업이 없습니다'}</strong>
          {page.query||page.state?<button onClick={()=>search('','')}>전체 보기</button>:<button onClick={onClose}>대화로 돌아가기</button>}
        </div>}
      </>}
      {!browsing&&task&&live&&view&&<>
        <header className="archive-summary">
          <Meta task={task} live={live} tag={tags?.get(task.agent_id)}/>
          <RequestInfo task={task}/>
          <h3><Highlight text={task.title||'제목 없는 작업'} hit={hit?.source==='title'?hit:undefined}/></h3>
          {match&&!hit&&<small role="status">내용이 변경됐습니다. 다시 검색해 주세요.</small>}
          {(task.requester_name||task.elapsed_seconds!=null||task.created)&&<div className="archive-facts">
            {task.created&&<time dateTime={new Date(task.created*1000).toISOString()}>{new Date(task.created*1000).getFullYear()===new Date().getFullYear()?timestamp.format(task.created*1000):new Date(task.created*1000).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'short'})}</time>}
            {task.requester_name&&<span>요청자 {task.requester_name}</span>}
            {task.elapsed_seconds!=null&&<span>경과 {duration(task.elapsed_seconds)}</span>}
          </div>}
        </header>
        {original&&original.text.trim()!==task.title.trim()&&<details key={original.message_id} className="archive-original">
          <summary>{original.role==='reviewer'?'최초 요청':'원 요청'} <span>#{original.seq}</span></summary>
          <div className="feed-text" dir="auto"><Highlight text={original.text} hit={requestHit}/></div>
        </details>}
        {attachment&&(attachment.archived?<details key={'sent-'+task.id} className="archive-attachment">
          <summary><span>보낸 첨부</span><small>{attachment.provider==='codex'?'Codex':attachment.provider==='claude'?'Claude':attachment.provider}</small>
            <strong>{attachment.title||'제목 없는 대화'}</strong>{attachment.tag&&<code>#{attachment.tag}</code>}</summary>
          <div className="feed-text" dir="auto">{attachment.reference}</div>
        </details>:<div className="archive-unavailable">보낸 첨부 · 당시 발췌 미보관</div>)}
        <button className="peer-entry" onClick={e=>{restoreChild.current=e.currentTarget;discuss(task.id);}}>동료 피드백
          <span>{model.peers.get(task.id)?.dirty?'작성 중':task.peer_count?`${task.peer_count}건`:''}</span><IconChevronRight size={14}/>
        </button>
        {task.corrects_flow_id&&<button className="flow-record" onClick={e=>{restoreChild.current=e.currentTarget;onProblem(task.corrects_flow_id!);}}>수정 전 협업 기록<IconChevronRight size={14}/></button>}
        {closedFlow&&<button className="flow-record" onClick={e=>{restoreChild.current=e.currentTarget;onProblem(closedFlow);}}>후속 인계 종료 · 협업 기록<IconChevronRight size={14}/></button>}
        <TaskBody confirmation={confirmation} setConfirmation={setConfirmation} cancelStop={cancelStop} hit={hit?.source==='result'?hit:undefined} inspect={()=>{setError('');setReview(archive);}} model={model} onRequest={onRequest} key={task.id} task={task} summary={view.summary} archive={archive} busy={busy} run={run} onUpdated={onUpdated}/>
      </>}
    </div>
    {browsing&&page&&(page.has_more||archive.cursors.length>1)&&<footer className="archive-pages">
      <button disabled={busy||archive.cursors.length<2} onClick={()=>void run(async()=>{await archive.previous();resetPosition();})}><IconChevronLeft size={16}/>이전</button>
      <span>{archive.cursors.length}페이지</span>
      <button disabled={busy||!page.has_more} onClick={()=>void run(async()=>{await archive.next();resetPosition();})}>다음<IconChevronRight size={16}/></button>
    </footer>}
    {!git&&!browsing&&view&&(view.approvalId||view.flowId)?<footer className="archive-review">
      <Button disabled={busy} onClick={e=>{restoreChild.current=e.currentTarget;view.approvalId?onApproval(view.approvalId):onProblem(view.flowId);}}>{view.action}</Button>
    </footer>:!git&&!browsing&&typeof task?.result?.text==='string'&&overflow&&
      <footer className="archive-pages archive-jump"><button onClick={()=>{
        const el=area.current;if(el)el.scrollTop=atBottom?0:el.scrollHeight;
      }}>{atBottom?'처음으로':'결과 끝으로'}</button></footer>}
  </Drawer>
  {opened&&feedback===task?.id&&task&&live&&<FeedbackPanel key={task.id} model={model} task={task} live={live}
    onRequest={()=>{discuss('');onRequest();}} onClose={()=>discuss('')}/>}
  {opened&&scores&&live?.room.id===room&&live.scoreboard&&<ScorePanel model={model} live={live} board={live.scoreboard} onClose={()=>showScores(false)}/>}
  </>;
}

function TaskBody({confirmation,setConfirmation,cancelStop,hit,inspect,model,onRequest,task,summary,archive,busy,run,onUpdated}:{
  confirmation:string;setConfirmation:(value:string)=>void;cancelStop:()=>void;
  hit?:TaskHit;inspect:()=>void;model:Workspace;onRequest:()=>void;task:Task;summary:string;archive:TaskArchive;busy:boolean;run:Run;onUpdated:()=>Promise<unknown>
}){
  const result=task.result;
  const text=typeof result?.text==='string'?result.text:'';
  const reason=typeof result?.reason==='string'?result.reason:task.error;
  const confirm=confirmation===task.state;
  const canStop=task.can_stop&&['queued','running'].includes(task.state);
  const stopLabel=task.state==='queued'?'대기 취소':'실행 중지 요청';
  return <section className="archive-body">
    {reason&&<Alert color="orange">{reason}</Alert>}
    {(Array.isArray(result?.execution_checks)||task.can_inspect_changes)&&<div className="review-tools">
      {Array.isArray(result?.execution_checks)&&<CommandChecks checks={result.execution_checks}/>}
      {task.can_inspect_changes&&<button className="open-git" disabled={busy} onClick={inspect}>Git 변경 보기 <IconChevronRight size={14}/></button>}
    </div>}
    {text?task.state==='completed'?<ResultReader hit={hit} task={task} model={model} onRequest={onRequest}/>:<p className="archive-result"><Highlight text={text} hit={hit}/></p>:!reason&&<p className="archive-note">{summary}</p>}
    {task.can_recover&&<div>
      <Button disabled={busy||archive.busy} onClick={()=>void run(async()=>{await archive.act('recover');await onUpdated();})}>저장된 실행 결과 복구</Button>
      <p className="archive-note">기존 실행의 결과만 조회합니다. 새 요청은 전송하지 않습니다.</p>
    </div>}
    {canStop&&(confirm?<div className="archive-confirm">
      <strong>{task.state==='queued'?'대기 중인 작업을 취소할까요?':'진행 중인 작업에 중지를 요청할까요?'}</strong>
      <Group gap={8}><Button variant="default" autoFocus disabled={busy} onClick={cancelStop}>돌아가기</Button>
        <Button color="red" disabled={busy||archive.busy} onClick={()=>void run(async()=>{
          setConfirmation('');await archive.act('stop',confirmation);await onUpdated();
        })}>{stopLabel}</Button></Group>
    </div>:<button className="archive-stop" disabled={busy||archive.busy} onClick={()=>setConfirmation(task.state)}>{stopLabel}</button>)}
  </section>;
}
