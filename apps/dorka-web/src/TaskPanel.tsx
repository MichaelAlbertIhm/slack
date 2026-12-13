import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,Button,Drawer,Group,Loader,Text,TextInput} from '@mantine/core';
import {IconArrowLeft,IconChevronLeft,IconChevronRight,IconListCheck,IconRefresh,IconSearch,IconX} from '@tabler/icons-react';
import type {Room,Task,Transport} from './api';
import {TaskArchive} from './tasks';
import {taskCard} from './cards';
import {characterImage} from './characters';
import './tasks.css';

const labels:Record<string,string>={'':'전체 상태',approval:'승인 대기',held:'협업 보류',active:'실행 중',queued:'대기 중',completed:'실행 완료',failed:'실패',stop_requested:'중지 요청',stopped:'중지됨',interrupted:'중단됨',detached:'수신 중지'};
type Props={
  api:Transport;owner:string;room:string;live:Room|null;reviewing:boolean;
  opened:boolean;initial:Task|null;onClose:()=>void;onUpdated:()=>Promise<unknown>;
  onApproval:(id:string)=>void;onProblem:(id:string)=>void;
};
type Run=(fn:()=>Promise<unknown>)=>Promise<void>;
const timestamp=new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const duration=(seconds:number)=>seconds<60?Math.floor(seconds)+'초':seconds<3600?
  Math.floor(seconds/60)+'분 '+Math.floor(seconds%60)+'초':Math.floor(seconds/3600)+'시간 '+Math.floor(seconds/60%60)+'분';
function Meta({task,live}:{task:Task;live:Room}){
  const agent=live.members.find(m=>m.kind==='agent'&&m.participant_id===task.agent_id)?.profile;
  const view=taskCard(task,live);
  return <span className="archive-meta" data-tone={view.color}>
    {agent&&<span className="task-portrait"><img alt="" src={characterImage(agent.character_id)}/></span>}
    <strong>{task.agent_name||agent?.name||'에이전트'}</strong>
    <span className="card-state">{view.label}{task.state==='queued'&&task.queue_position?' · '+task.queue_position+'번':''}</span>
    {task.created&&<time dateTime={new Date(task.created*1000).toISOString()}>{timestamp.format(task.created*1000)}</time>}
  </span>;
}

export function TaskPanel({api,owner,room,live,reviewing,opened,initial,onClose,onUpdated,onApproval,onProblem}:Props){
  const [,render]=useState(0);
  const archive=useMemo(()=>new TaskArchive(api,owner,room,()=>render(v=>v+1)),[api,owner,room,opened]);
  const [browsing,setBrowsing]=useState(!initial);
  const [query,setQuery]=useState(''),[filter,setFilter]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [atBottom,setAtBottom]=useState(false);
  // The overlay and drawer both handle Escape on window. Keep the drawer suspended
  // through the event that dismisses the overlay, even after a synchronous render.
  const [reviewLayer,setReviewLayer]=useState(false);
  const suspended=reviewing||reviewLayer;
  useLayoutEffect(()=>{
    if(reviewing){setReviewLayer(true);return;}
    if(!reviewLayer)return;
    const frame=requestAnimationFrame(()=>setReviewLayer(false));
    return ()=>cancelAnimationFrame(frame);
  },[reviewing,reviewLayer]);
  const area=useRef<HTMLDivElement>(null);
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
    setQuery('');setFilter('');setBrowsing(!initial);setAtBottom(false);
    position.current=0;prior.current='';restoreFocus.current=false;
    void run(()=>initial?archive.select(initial.id):archive.load());
    return ()=>{++ticket.current;};
  },[opened,archive,initial?.id,room]);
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
  },[opened,browsing]);
  useLayoutEffect(()=>{
    if(!opened||!browsing||busy||!area.current||!restoreFocus.current)return;
    restoreFocus.current=false;
    const priorRow=Array.from(area.current.querySelectorAll<HTMLButtonElement>('button[data-task]'))
      .find(b=>b.dataset.task===prior.current);
    (priorRow??area.current).focus({preventScroll:true});
  },[opened,browsing,busy]);
  const task=archive.selected;
  const view=task&&live?taskCard(task,live):null;
  const page=archive.page;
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
    if(!page)await archive.load();
    else if(page.state)await archive.load(page.query,page.state,page.before);
    if(own===ticket.current){restoreFocus.current=true;setBrowsing(true);}
  });
  const refresh=()=>void run(async()=>{await archive.refresh();await onUpdated();});
  const title=<div className="archive-heading">
    {!browsing&&<button aria-label="작업 목록으로" disabled={busy} onClick={back}><IconArrowLeft size={20}/></button>}
    <span>{browsing?'작업 기록':'작업 상세'}</span>
    {busy&&<Loader size={16} aria-label="불러오는 중"/>}
    {!browsing&&!busy&&<button aria-label="상태 새로고침" onClick={refresh}><IconRefresh size={18}/></button>}
  </div>;
  return <Drawer opened={opened} onClose={onClose} closeOnEscape={!suspended} trapFocus={!suspended} closeOnClickOutside={!suspended} title={title} position="right" size={640}
    closeButtonProps={{'aria-label':'작업 기록 닫기'}} classNames={{content:'archive-drawer',body:'task-archive'}}>
    {error&&<Alert color="red" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
    {browsing&&<form role="search" className="archive-search" onSubmit={e=>{e.preventDefault();search(query,filter);}}>
      <TextInput aria-label="제목, 요청 또는 결과 검색" placeholder="작업 검색" maxLength={200} value={query}
        onChange={e=>setQuery(e.currentTarget.value)} enterKeyHint="search"
        rightSection={query?<button type="button" aria-label="작업 검색 지우기" onClick={()=>search('',filter)}><IconX size={16}/></button>:null}/>
      <button type="submit" aria-label="작업 검색" disabled={busy}><IconSearch size={19}/></button>
      <select aria-label="작업 상태" value={filter} disabled={busy} onChange={e=>search(query,e.currentTarget.value)}>
        {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </form>}
    <div className="archive-scroll" ref={area} role="region" aria-label={browsing?'작업 목록':'작업 내용'} tabIndex={0}
      onScroll={e=>{const el=e.currentTarget;setAtBottom(el.scrollHeight-el.scrollTop-el.clientHeight<24);}}>
      {browsing&&page&&live&&<>
        <div className="archive-count" role="status">
          {page.query&&<span title={page.query}>“{page.query}”</span>}
          {archive.cursors.length>1||page.has_more?archive.cursors.length+'페이지 · ':''}{page.tasks.length}건
        </div>
        <div className="task-archive-list">{page.tasks.map(t=>
          <button className="archive-row" key={t.id} data-task={t.id} disabled={busy} onClick={()=>select(t.id)}>
            <Meta task={t} live={live}/>
            <span className="archive-title">{t.title||'제목 없는 작업'}</span><IconChevronRight size={18}/>
          </button>)}</div>
        {!page.tasks.length&&<div className="archive-empty"><IconListCheck/><strong>{page.query||page.state?'조건에 맞는 작업이 없습니다':'아직 작업이 없습니다'}</strong>
          {page.query||page.state?<button onClick={()=>search('','')}>전체 보기</button>:<button onClick={onClose}>대화로 돌아가기</button>}
        </div>}
      </>}
      {!browsing&&task&&live&&view&&<>
        <header className="archive-summary">
          <Meta task={task} live={live}/><h3>{task.title||'제목 없는 작업'}</h3>
          {(task.requester_name||task.elapsed_seconds!=null||task.created)&&<div className="archive-facts">
            {task.created&&<time dateTime={new Date(task.created*1000).toISOString()}>{new Date(task.created*1000).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'})}</time>}
            {task.requester_name&&<span>요청자 {task.requester_name}</span>}
            {task.elapsed_seconds!=null&&<span>경과 {duration(task.elapsed_seconds)}</span>}
          </div>}
        </header>
        <TaskBody key={task.id} task={task} summary={view.summary} archive={archive} busy={busy} run={run} onUpdated={onUpdated}/>
      </>}
    </div>
    {browsing&&page&&(page.has_more||archive.cursors.length>1)&&<footer className="archive-pages">
      <button disabled={busy||archive.cursors.length<2} onClick={()=>void run(async()=>{await archive.previous();resetPosition();})}><IconChevronLeft size={16}/>이전</button>
      <span>{archive.cursors.length}페이지</span>
      <button disabled={busy||!page.has_more} onClick={()=>void run(async()=>{await archive.next();resetPosition();})}>다음<IconChevronRight size={16}/></button>
    </footer>}
    {!browsing&&view&&(view.approvalId||view.flowId)?<footer className="archive-review">
      <Button disabled={busy} onClick={()=>view.approvalId?onApproval(view.approvalId):onProblem(view.flowId)}>{view.action}</Button>
    </footer>:!browsing&&typeof task?.result?.text==='string'&&task.result.text.length>800&&
      <footer className="archive-pages"><button onClick={()=>{
        const el=area.current;if(el)el.scrollTop=atBottom?0:el.scrollHeight;
      }}>{atBottom?'처음으로':'결과 끝으로'}</button></footer>}
  </Drawer>;
}

function TaskBody({task,summary,archive,busy,run,onUpdated}:{
  task:Task;summary:string;archive:TaskArchive;busy:boolean;run:Run;onUpdated:()=>Promise<unknown>
}){
  const result=task.result;
  const text=typeof result?.text==='string'?result.text:'';
  const reason=typeof result?.reason==='string'?result.reason:task.error;
  const [confirmation,setConfirmation]=useState('');
  const confirm=confirmation===task.state;
  const canStop=task.can_stop&&['queued','running'].includes(task.state);
  const stopLabel=task.state==='queued'?'대기 취소':'실행 중지 요청';
  return <section className="archive-body">
    {reason&&<Alert color="orange">{reason}</Alert>}
    {text?<p className="archive-result">{text}</p>:!reason&&<p className="archive-note">{summary}</p>}
    {task.can_recover&&<div>
      <Button disabled={busy||archive.busy} onClick={()=>void run(async()=>{await archive.act('recover');await onUpdated();})}>저장된 실행 결과 복구</Button>
      <p className="archive-note">기존 실행의 결과만 조회합니다. 새 요청은 전송하지 않습니다.</p>
    </div>}
    {canStop&&(confirm?<div className="archive-confirm">
      <strong>{task.state==='queued'?'대기 중인 작업을 취소할까요?':'진행 중인 작업에 중지를 요청할까요?'}</strong>
      <Group gap={8}><Button variant="default" disabled={busy} onClick={()=>setConfirmation('')}>돌아가기</Button>
        <Button color="red" disabled={busy||archive.busy} onClick={()=>void run(async()=>{
          setConfirmation('');await archive.act('stop',confirmation);await onUpdated();
        })}>{stopLabel}</Button></Group>
    </div>:<button className="archive-stop" disabled={busy||archive.busy} onClick={()=>setConfirmation(task.state)}>{stopLabel}</button>)}
      {Array.isArray(result?.execution_checks)&&<details><summary>관측된 명령 실행 상태 · {(result.execution_checks as unknown[]).length}건</summary><Text size="xs" c="dimmed">명령 종료 상태이며 테스트 통과를 뜻하지는 않습니다.</Text><pre className="live-json">{JSON.stringify(result.execution_checks,null,2)}</pre></details>}
      {task.can_inspect_changes&&<Button variant="default" disabled={busy} onClick={()=>void run(()=>archive.inspect())}>Git 변경 파일 검토</Button>}
      {archive.changes&&<><Alert color="gray" title="현재 작업 폴더의 변경 · 읽기 전용"><Text size="xs">이 작업이 만든 변경만을 뜻하지 않습니다. 다른 작업의 변경도 포함될 수 있습니다.</Text><Text size="xs" style={{overflowWrap:'anywhere'}}>{archive.changes.cwd}</Text></Alert>{archive.changes.files.length===0&&<Text size="sm">현재 변경 파일이 없습니다.</Text>}{archive.changes.truncated&&<Text c="orange" size="xs">처음 500개 파일만 표시합니다.</Text>}{archive.changes.files.map(f=><Group key={f.path} justify="space-between"><Text size="sm" style={{overflowWrap:'anywhere',flex:1}}>{f.status} {f.path}</Text>{f.staged&&<Button size="xs" variant="default" disabled={busy} onClick={()=>void run(()=>archive.compare(f.path,true))}>스테이징 비교</Button>}{f.unstaged&&<Button size="xs" variant="default" disabled={busy} onClick={()=>void run(()=>archive.compare(f.path,false))}>작업 파일 비교</Button>}</Group>)}</>}
      {archive.diff&&<section><Text size="sm" fw={600}>{archive.diff.path}</Text>{archive.diff.binary?<Text size="sm">바이너리 파일은 본문을 비교하지 않습니다.</Text>:<pre className="live-json" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:480,overflow:'auto'}}>{archive.diff.diff||'표시할 텍스트 차이가 없습니다.'}</pre>}{archive.diff.truncated&&<Text size="xs" c="orange">크기 제한으로 전체 차이를 표시하지 않았습니다.</Text>}</section>}
  </section>;
}
