import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Alert,Button,Checkbox,Drawer,Loader,TextInput} from '@mantine/core';
import {IconArrowLeft,IconArrowRight,IconChevronRight,IconDownload,IconFolder,IconMessages,IconSearch,IconX} from '@tabler/icons-react';
import {HistoryBrowser} from './history';
import type {ChatMatch,ChatSummary} from './history';
import type {Workspace} from './workspace';
import {ProjectCard} from './WorkCards';
import './history.css';

type View='projects'|'chats'|'reader'|'import';
type Run=(fn:()=>Promise<unknown>)=>Promise<void>;
type Props={model:Workspace;opened:boolean;onClose:()=>void;onRequest:()=>void;reference:string};
const provider=(id:string)=>({codex:'Codex',claude:'Claude'}[id]??id);
const headings:Record<View,string>={projects:'프로젝트와 대화',chats:'가져온 대화',reader:'대화 기록',import:'PC 기록 가져오기'};

export function HistoryPanel({model,opened,onClose,onRequest,reference}:Props){
  const [history]=useState(()=>new HistoryBrowser(model));
  const [view,setView]=useState<View>('projects');
  const [excerpt,setExcerpt]=useState(false);
  const [previous,setPrevious]=useState<View>('projects');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [threadQuery,setThreadQuery]=useState('');
  const [localQuery,setLocalQuery]=useState('');
  const scroll=useRef<HTMLDivElement>(null);
  const positions=useRef<Partial<Record<View,number>>>({});
  const session=useRef(0);
  const operation=useRef(0);
  const [,render]=useState(0);
  const run:Run=async fn=>{
    const ticket=++operation.current;
    setBusy(true);setError('');
    try{await fn();}
    catch(e){if(ticket===operation.current)setError(e instanceof Error?e.message:'기록을 읽지 못했습니다.');}
    finally{if(ticket===operation.current){setBusy(false);render(v=>v+1);}}
  };
  const go=(next:View,restore=false)=>{
    positions.current[view]=scroll.current?.scrollTop??0;
    if(!restore)positions.current[next]=0;
    setError('');setView(next);
  };
  useLayoutEffect(()=>{
    if(!opened||!scroll.current)return;
    scroll.current.scrollTop=positions.current[view]??0;
  },[opened,view]);
  useEffect(()=>{
    if(!opened)return;
    const ticket=++session.current;
    positions.current={};
    history.resetView();
    setExcerpt(!!reference);
    setView(reference?'reader':'projects');setQuery('');setThreadQuery('');setLocalQuery('');
    void run(async()=>{
      if(reference){await history.read(reference);return;}
      await history.projectsPage();
      if(ticket===session.current)await history.recover();
    });
    return ()=>{++session.current;++operation.current;};
  },[opened,reference,history]);
  const running=history.job?.status==='running';
  useEffect(()=>{
    if(!opened||!running||busy||error)return;
    const timer=setTimeout(()=>void run(()=>history.poll()),800);
    return()=>clearTimeout(timer);
  });
  const project=history.projects.find(p=>p.id===history.projectId);
  const chat=history.chat;
  const target=model.state?.rooms.find(r=>r.id===chat?.room_id);
  const locked=busy||model.busy;
  const browse=(id:string)=>void run(async()=>{
    const ticket=session.current;
    await history.project(id);
    if(ticket!==session.current)return;
    setThreadQuery('');go('chats');
  });
  const read=(id:string)=>void run(async()=>{
    const ticket=session.current;
    await history.read(id);
    if(ticket!==session.current)return;
    setPrevious(view);setExcerpt(false);go('reader');
  });
  const search=(term:string)=>{
    const value=term.trim();
    if(scroll.current)scroll.current.scrollTop=0;
    if(view==='projects'){setQuery(value);void run(()=>history.projectsPage(value));}
    else if(project){setThreadQuery(value);void run(()=>history.project(project.id,false,value));}
  };
  const confirm=()=>void run(async()=>{
    if(!reference)await history.prepare();
    onClose();onRequest();
  });
  const canGoBack=view!=='projects'&&!reference;
  const back=()=>{
    if(view==='import'&&history.job?.kind==='import'){
      void run(async()=>{await history.projectsPage(history.projectQuery);go('projects',true);});
    }else go(view==='reader'?previous:'projects',true);
  };
  const readerPosition=useRef(0);
  const toggleExcerpt=()=>{
    if(!excerpt)readerPosition.current=scroll.current?.scrollTop??0;
    setExcerpt(!excerpt);
    requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop=excerpt?readerPosition.current:0;});
  };
  const title=<div className="history-heading">
    {canGoBack&&<button className="history-back" aria-label="이전 목록" onClick={back} disabled={busy}><IconArrowLeft size={20}/></button>}
    <span>{headings[view]}</span>
    {busy&&<Loader size={16} aria-label="불러오는 중"/>}
  </div>;
  const matches=history.matches;
  return <Drawer opened={opened} onClose={onClose} title={title} size={552} position="right"
    classNames={{content:'history-sheet',body:'history-panel'}} closeButtonProps={{'aria-label':'기록 닫기'}}>
    {error&&<Alert className="history-error" color="orange" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
    {view==='projects'&&<div className="history-controls">
      <SearchForm label="프로젝트 이름·경로 또는 대화 제목" value={query} setValue={setQuery} search={search} busy={busy}/>
      <button className="history-import-link" disabled={busy} onClick={()=>go('import')}>
        <IconDownload size={18}/>{running?'가져오기 진행 상황':'PC 기록 가져오기'}<IconChevronRight size={16}/>
      </button>
    </div>}
    {view==='chats'&&project&&<div className="history-controls">
      <div className="history-project-title"><IconFolder size={18}/><strong title={project.name}>{project.name}</strong></div>
      <SearchForm label="이 프로젝트의 대화 제목" value={threadQuery} setValue={setThreadQuery} search={search} busy={busy}/>
    </div>}
    <div className="history-scroll" ref={scroll} aria-busy={busy}>
      {view==='projects'&&<>
        {matches.length>0&&<>
          <SectionTitle title="대화" count={history.matchTotal}/>
          <ChatList chats={matches} disabled={busy} read={read}/>
          {matches.length<history.matchTotal&&<More disabled={busy} onClick={()=>void run(()=>history.moreMatches())}>검색 결과 더 보기</More>}
        </>}
        {history.projects.length>0&&<><SectionTitle title="프로젝트" count={history.projectTotal}/>
          <nav aria-label="가져온 프로젝트" className="history-projects">{history.projects.map(p=>
            <ProjectCard key={p.id} project={p} room={model.state?.rooms.find(r=>r.id===p.room_id)} active={false} disabled={locked}
              onBrowse={()=>browse(p.id)} onOpen={()=>void run(async()=>{if(await model.selectRoom(p.room_id)){onClose();onRequest();}})}/>
          )}</nav>
          {history.projects.length<history.projectTotal&&<More disabled={busy} onClick={()=>void run(()=>history.projectsPage(history.projectQuery,true))}>프로젝트 더 보기</More>}
        </>}
        {!busy&&!error&&!matches.length&&!history.projects.length&&<EmptyResult searched={!!history.projectQuery} clear={()=>search('')}/>}
      </>}
      {view==='chats'&&<>
        <SectionTitle title="읽기 전용 대화" count={history.chatTotal}/>
        <ChatList chats={history.chats} disabled={busy} read={read}/>
        {history.chats.length<history.chatTotal&&<More disabled={busy} onClick={()=>void run(()=>history.project(history.projectId,true))}>대화 더 보기</More>}
        {!busy&&!history.chats.length&&<EmptyResult searched={!!history.chatQuery} clear={()=>search('')}/>}
      </>}
      {view==='reader'&&chat&&<>
        <header className="history-reader-title"><span>{provider(chat.provider)} · 읽기 전용 · 메시지 {chat.total}개</span><h3>{chat.title||'제목 없는 대화'}</h3></header>
        {(chat.body.limited||!!chat.body.omitted_messages)&&<p className="history-partial">가져오기 한도로 일부만 저장된 대화입니다.</p>}
        {excerpt&&chat.reference?<div className="history-attachment">
          <strong>작업 요청에 첨부할 내용</strong>
          <pre>{chat.reference}</pre>
        </div>:<>
        <Transcript messages={chat.body.messages}/>
        {chat.body.messages.length<chat.total&&<More disabled={busy} onClick={()=>void run(()=>history.read(chat.id,true))}>메시지 더 보기 ({chat.body.messages.length}/{chat.total})</More>}
        </>}
      </>}
      {view==='import'&&<ImportRecords history={history} busy={busy} run={run} query={localQuery} updateQuery={setLocalQuery}
        change={(id,checked)=>{try{history.choose(id,checked);setError('');}catch(e){setError((e as Error).message);}render(v=>v+1);}}/>}
    </div>
    {view==='reader'&&chat&&<footer className="history-footer">
      <div className="history-destination"><IconArrowRight size={16}/><strong>{target?.name||'연결된 작업실'}</strong>
        {chat.reference&&<button type="button" onClick={toggleExcerpt}>{excerpt?'기록 보기':'첨부 미리보기'}</button>}
      </div>
      <p>{chat.total>6?'첫 메시지와 최근 5개에서 ':'저장된 대화에서 '}최대 4,000자를 새 작업에 첨부합니다. 기존 실행은 재개되지 않습니다.</p>
      <Button className="history-primary" disabled={locked} onClick={confirm}>{reference?'작성 중인 요청으로 돌아가기':'이 맥락으로 요청 작성'}</Button>
    </footer>}
    {view==='import'&&<footer className="history-footer">
      {history.job?.kind==='import'&&history.job.status==='completed'&&!!history.job.result.imported?.length&&!history.selected.size?
        <Button className="history-primary" onClick={()=>{setQuery('');void run(async()=>{await history.projectsPage();go('projects');});}}>가져온 기록 보기</Button>:
        <Button className="history-primary" disabled={busy||running||!history.selected.size} onClick={()=>void run(()=>history.start('import'))}>선택 {history.selected.size}개 가져오기</Button>}
    </footer>}
  </Drawer>;
}

function SearchForm({label,value,setValue,search,busy}:{label:string;value:string;setValue:(v:string)=>void;search:(v:string)=>void;busy:boolean}){
  return <form role="search" className="history-search-form" onSubmit={e=>{e.preventDefault();search(value);}}>
    <TextInput aria-label={label} className="history-search" placeholder={label.startsWith('프로젝트')?'프로젝트·대화 검색':label} maxLength={200} value={value}
      disabled={busy} onChange={e=>setValue(e.currentTarget.value)} enterKeyHint="search"
      rightSection={value?<button type="button" aria-label="검색 지우기" onClick={()=>search('')}><IconX size={16}/></button>:null}/>
    <button type="submit" disabled={busy} aria-label="검색"><IconSearch size={20}/></button>
  </form>;
}
function ChatList({chats,disabled,read}:{chats:(ChatSummary|ChatMatch)[];disabled:boolean;read:(id:string)=>void}){
  return <div className="history-chat-list">{chats.map(c=>
    <button className="history-chat" key={c.id} disabled={disabled} onClick={()=>read(c.id)}>
      <IconMessages size={19}/>
      <span className="history-chat-copy"><strong>{c.title||'제목 없는 대화'}</strong><small>{provider(c.provider)}{'project_name' in c?' · '+c.project_name:''}</small></span>
      <IconChevronRight size={17}/>
    </button>)}</div>;
}
function SectionTitle({title,count}:{title:string;count:number}){
  return <h3 className="history-section-title">{title}<span>{count}</span></h3>;
}
function More({onClick,disabled,children}:{onClick:()=>void;disabled:boolean;children:React.ReactNode}){
  return <button className="history-more" disabled={disabled} onClick={onClick}>{children}</button>;
}
function EmptyResult({searched,clear}:{searched:boolean;clear:()=>void}){
  return <div className="history-empty" role="status">
    {searched?<><IconSearch/><strong>검색 결과가 없습니다</strong><button onClick={clear}>전체 보기</button></>:
      <><IconFolder/><strong>가져온 기록이 없습니다</strong><span>PC에서 Codex와 Claude 대화를 찾을 수 있어요.</span></>}
  </div>;
}
type ImportProps={history:HistoryBrowser;busy:boolean;run:Run;query:string;updateQuery:(q:string)=>void;change:(id:string,checked:boolean)=>void};
function ImportRecords({history,busy,run,query,updateQuery,change}:ImportProps){
  const job=history.job;
  const running=job?.status==='running';
  const locked=busy||running;
  const filtered=history.candidates.filter(c=>`${c.title} ${c.project_path} ${c.provider}`.toLowerCase().includes(query.toLowerCase()));
  const groups=new Map<string,typeof filtered>();
  for(const c of filtered)groups.set(c.project_path,[...(groups.get(c.project_path)??[]),c]);
  return <>
    <div className="history-scan">
      <p>PC에 저장된 Codex·Claude 대화를 찾습니다. 원본 파일은 그대로 유지됩니다.</p>
      <Button variant="light" disabled={locked} leftSection={<IconSearch size={16}/>} onClick={()=>void run(async()=>{await history.start('scan');updateQuery('');})}>{history.candidates.length?'다시 찾기':'기록 찾기'}</Button>
    </div>
    {job&&<div className="history-job" role="status">
      {running?`기록 확인 중 · ${job.progress}개 처리`:job.result.message||({cancelled:'중단됨 · 완료된 가져오기는 유지됩니다.',interrupted:'앱 종료로 중단됨',failed:'기록을 확인하지 못했습니다.'}[job.status]??'기록 확인 완료')}
      {running&&<button disabled={busy} onClick={()=>void run(()=>history.cancel())}>중단</button>}
      {job.result.limited&&<p>탐색 한도 내 최신 기록만 표시합니다.</p>}
      {!!job.result.failures?.length&&<details><summary>가져오지 못한 항목 {job.result.failures.length}개</summary>{job.result.failures.map(f=><p key={f.id}>{history.candidates.find(c=>c.id===f.id)?.title??'대화'} · {f.message}</p>)}</details>}
    </div>}
    {!!history.candidates.length&&<TextInput aria-label="후보 검색" placeholder="프로젝트·대화 검색" value={query} onChange={e=>updateQuery(e.currentTarget.value)} leftSection={<IconSearch size={17}/>}/>}
    {[...groups].map(([path,items])=><section key={path} className="history-candidates">
      <strong>{path.replaceAll('\\','/').split('/').filter(Boolean).at(-1)}</strong>
      <div className="history-path">{path}</div>
      {items.map(c=><div className="history-row" key={c.id}>
        <Checkbox aria-label={`${c.title} 선택`} checked={history.selected.has(c.id)} disabled={locked} onChange={e=>change(c.id,e.currentTarget.checked)}/>
        <button disabled={locked} onClick={()=>void run(()=>history.start('preview',c.id))}>
          <span>{c.title||'제목 없는 대화'}</span><small>{provider(c.provider)}</small>
        </button>
      </div>)}</section>)}
    {!filtered.length&&history.candidates.length>0&&<p>검색에 맞는 대화가 없습니다.</p>}
    {job?.kind==='preview'&&job.status==='completed'&&<details open><summary>읽기 전용 미리보기</summary><Transcript messages={job.result.messages??[]}/>{!!job.result.preview_omitted&&<p>중간 메시지 {job.result.preview_omitted}개 생략</p>}</details>}
  </>;
}
function Transcript({messages}:{messages:{role:string;text:string}[]}){
  return <div className="history-transcript">{messages.map((m,i)=><article key={i} data-role={m.role}>
    <strong>{m.role==='user'?'사용자':'에이전트'}</strong>
    <p>{m.text}</p>
  </article>)}</div>;
}

export function HistoryReference({model,id,active,open,remove}:{model:Workspace;id:string;active:boolean;open:()=>void;remove:()=>void}){
  const [title,setTitle]=useState('이전 대화');
  useEffect(()=>{
    let live=true;
    void model.api.request<ChatSummary>('GET','/api/history/chats/'+encodeURIComponent(id)+'?summary_only=true')
      .then(chat=>{if(live&&chat.id===id)setTitle(chat.title||'제목 없는 대화');})
      .catch(()=>{if(live)setTitle('이전 대화 확인 필요');});
    return ()=>{live=false;};
  },[id,model]);
  return <div className="history-reference history-chip" data-active={active}>
    <button onClick={open} title={title}><IconMessages size={17}/>
      <span><small>{active?'작업에 첨부':'일반 대화에는 첨부되지 않음'}</small><strong>{title}</strong></span>
    </button>
    <button aria-label="과거 대화 참조 해제" onClick={remove}><IconX size={18}/></button>
  </div>;
}
