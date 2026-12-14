import {tagsFor,fullName} from './identity';
import {detailReading,type DetailPosition} from './reading';
import {usePanelBack} from './useOverlayGuard';
import {onInputEnter} from './enter';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,Button,Drawer,Loader,TextInput} from '@mantine/core';
import {IconArrowLeft,IconArrowRight,IconChevronRight,IconDownload,IconFolder,IconMessages,IconSearch,IconTrash,IconX} from '@tabler/icons-react';
import {HistoryBrowser} from './history';
import type {ChatMatch,ChatSummary} from './history';
import type {Workspace} from './workspace';
import {ProjectCard} from './WorkCards';
import './history.css';
import {ImportRecords} from './ImportRecords';

type View='projects'|'chats'|'reader'|'import';
type Run=(fn:()=>Promise<unknown>)=>Promise<void>;
type Props={model:Workspace;opened:boolean;onClose:()=>void;onRequest:()=>void;reference:string;startImport?:boolean;onNewRoom?:()=>void};
const provider=(id:string)=>({codex:'Codex',claude:'Claude'}[id]??id);
const headings:Record<View,string>={projects:'프로젝트와 대화',chats:'가져온 대화',reader:'대화 기록',import:'PC 기록 가져오기'};

export function HistoryPanel({model,opened,onClose,onRequest,reference,startImport,onNewRoom}:Props){
  const [history]=useState(()=>new HistoryBrowser(model));
  const [view,setView]=useState<View>('projects');
  const [excerpt,setExcerpt]=useState(false);
  const [previous,setPrevious]=useState<View>('projects');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [threadQuery,setThreadQuery]=useState('');
  const [preview,setPreview]=useState('');
  const [deleting,setDeleting]=useState(false);
  const [removed,setRemoved]=useState(false);
  const scroll=useRef<HTMLDivElement>(null);
  const positions=useRef<Partial<Record<View,{y:number;key?:string;offset?:number}>>>({});
  const restoring=useRef(false);
  const rowFor=(key?:string)=>key&&scroll.current?Array.from(scroll.current.querySelectorAll<HTMLButtonElement>('[data-library-key]')).find(el=>el.dataset.libraryKey===key):undefined;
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
  const go=(next:View,restore=false,key?:string)=>{
    const area=scroll.current,row=rowFor(key);
    positions.current[view]={y:area?.scrollTop??0,key,offset:area&&row?row.getBoundingClientRect().top-area.getBoundingClientRect().top:undefined};
    if(!restore)delete positions.current[next];
    restoring.current=restore;
    setError('');setView(next);setDeleting(false);setRemoved(false);
  };
  useLayoutEffect(()=>{
    if(!opened)return;
    const area=scroll.current;
    const saved=restoring.current?positions.current[view]:undefined;
    restoring.current=false;
    if(area)area.scrollTop=saved?.y??0;
    const frame=requestAnimationFrame(()=>{
      const row=rowFor(saved?.key);
      if(!area||!row||row.disabled){
        heading.current?.focus({preventScroll:true});return;
      }
      const bounds=area.getBoundingClientRect(),rect=row.getBoundingClientRect();
      area.scrollTop+=rect.top-bounds.top-Math.max(0,Math.min(saved?.offset??0,area.clientHeight-rect.height));
      row.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[opened,view]);
  useEffect(()=>{
    if(!opened)return;
    const ticket=++session.current;
    positions.current={};restoring.current=false;
    history.resetView();
    setDeleting(false);setRemoved(false);
    setExcerpt(!!reference);
    setView(reference?'reader':startImport?'import':'projects');setQuery('');setThreadQuery('');setPreview('');
    void run(async()=>{
      if(reference){await history.read(reference);return;}
      await history.projectsPage();
      if(ticket===session.current)await history.recover(!!startImport);
    });
    return ()=>{++session.current;++operation.current;history.resetView();};
  },[opened,reference,history,startImport]);
  const running=history.job?.status==='running';
  useEffect(()=>{
    if(!opened||!running||busy||error)return;
    const timer=setTimeout(()=>void run(()=>history.poll()),800);
    return()=>clearTimeout(timer);
  });
  const rooms=model.state?.rooms;
  const roomTags=useMemo(()=>tagsFor(rooms??[]),[rooms]);
  const project=history.projects.find(p=>p.id===history.projectId);
  const chat=history.chat;
  const target=model.state?.rooms.find(r=>r.id===chat?.room_id);
  const locked=busy||model.busy;
  const browse=(id:string)=>void run(async()=>{
    const ticket=session.current;
    await history.project(id);
    if(ticket!==session.current)return;
    setThreadQuery('');go('chats',false,'project:'+id);
  });
  const read=(id:string)=>void run(async()=>{
    const ticket=session.current;
    await history.read(id);
    if(ticket!==session.current)return;
    setPrevious(view);setExcerpt(false);go('reader',false,'chat:'+id);
  });
  const more=(selector:string,load:()=>Promise<unknown>)=>{
    const area=scroll.current;
    const index=area?.querySelectorAll(selector).length??0;
    const ticket=session.current;
    void run(async()=>{
      await load();
      requestAnimationFrame(()=>{
        if(session.current!==ticket||!area||area!==scroll.current)return;
        const next=area.querySelectorAll<HTMLElement>(selector)[index];
        if(!next)return;
        next.focus({preventScroll:true});
        const row=next.getBoundingClientRect(),pane=area.getBoundingClientRect();
        if(row.top<pane.top||row.bottom>pane.bottom)area.scrollTop+=row.top-pane.top-6;
      });
    });
  };
  const search=(term:string)=>{
    const value=term.trim();
    if(scroll.current)scroll.current.scrollTop=0;
    if(view==='projects'){setQuery(value);void run(()=>history.projectsPage(value));}
    else if(project){setThreadQuery(value);void run(()=>history.project(project.id,false,value));}
  };
  const saved=model.draft?.content;
  const moved=!!(reference&&chat&&chat.room_id!==model.selected);
  const changed=!!(reference&&chat&&!moved&&chat.history_version&&saved?.history_version!==chat.history_version);
  const warning=moved?'원본이 다른 작업실로 이동했습니다. 초안에서 첨부를 해제하세요.':
    changed?(saved?.history_version?'첨부 내용이 바뀌었습니다. 새 발췌를 확인하세요.':'보낼 발췌를 확인하세요.'):
    chat&&!chat.history_version?'첨부하려면 서버 업데이트가 필요합니다.':'';
  const confirm=()=>void run(async()=>{
    if(changed&&!excerpt){setExcerpt(true);return;}
    if(!reference)await history.prepare();
    else if(changed)await history.reconfirm(reference);
    onClose();onRequest();
  });
  const removeCopy=()=>void run(async()=>{
    if(!chat||!deleting)return;
    const ticket=session.current;
    const projectId=history.projectId,filter=history.chatQuery;
    await history.deleteCopy(chat);
    if(ticket!==session.current)return;
    go('projects',true);setRemoved(true);
    await history.projectsPage(history.projectQuery);
    if(ticket!==session.current)return;
    if(previous==='chats'&&history.projects.some(p=>p.id===projectId&&p.chat_count)){
      await history.project(projectId,false,filter);
      if(ticket!==session.current)return;
      go('chats',true);setRemoved(true);
    }
    await model.refreshAfterWrite();
  });
  const canGoBack=view!=='projects'&&!reference;
  const back=()=>{
    if(preview){setError('');setPreview('');return;}
    if(view==='import'){
      void run(async()=>{await history.projectsPage(history.projectQuery);go('projects',true);});
    }else go(view==='reader'?previous:'projects',true);
  };
  const readerPosition=useRef<DetailPosition|null>(null);
  const toggleExcerpt=()=>setExcerpt(!excerpt);
  useLayoutEffect(()=>{
    const area=scroll.current;
    if(!area||!opened||view!=='reader'||!chat){readerPosition.current=null;return;}
    if(excerpt)area.scrollTop=0;
    return detailReading(area,excerpt?undefined:readerPosition);
  },[opened,view,excerpt,chat?.id]);
  const attachment=view==='reader'&&excerpt&&!reference;
  const previousStage=()=>{
    if(busy)return;
    if(deleting){setDeleting(false);setError('');}
    else if(attachment)toggleExcerpt();
    else if(canGoBack)back();
    else onClose();
  };
  const stage=deleting?'delete-copy':attachment?'attachment':view==='import'&&preview?'preview':view;
  const heading=usePanelBack(opened,stage,previousStage,!busy);
  const title=<div ref={heading} className="history-heading" tabIndex={-1} data-autofocus>
    {canGoBack&&<button className="history-back" aria-label={attachment?'대화 기록으로':'이전 목록'} onClick={previousStage} disabled={busy}><IconArrowLeft size={20}/></button>}
    <span>{view==='import'&&preview?'대화 미리보기':headings[view]}</span>
    {view==='reader'&&<small>읽기 전용</small>}
    {view!=='reader'&&!preview&&(view==='chats'||(view==='projects'?history.matches.length>0:!!history.candidates.length))&&
      <button className="history-toggle" type="button" aria-pressed={history.latest} disabled={busy||running}
        onClick={()=>void run(()=>history.toggleLatest(view))}><span aria-hidden="true"/>최신 한 줄</button>}
    {view==='reader'&&!reference&&!excerpt&&!deleting&&chat?.imported!=null&&
      <button className="history-trash" type="button" aria-label="Dorka 사본 삭제" title="Dorka 사본 삭제" disabled={locked||running}
        onClick={()=>{setError('');setDeleting(true);}}><IconTrash size={16}/></button>}
    {busy&&<Loader size={16} aria-label="불러오는 중"/>}
  </div>;
  const matches=history.matches;
  return <Drawer opened={opened} closeOnEscape={false} returnFocus={false} onClose={onClose} title={title} size={552} position="right"
    classNames={{content:'history-sheet',body:'history-panel'}} closeButtonProps={{'aria-label':'기록 닫기'}}>
    {error&&<Alert className="history-error" color="orange" role="alert" withCloseButton onClose={()=>setError('')}>{error}</Alert>}
    {removed&&<div role="status" className="history-removed">Dorka에서 대화 사본을 삭제했습니다.<button onClick={()=>setRemoved(false)} aria-label="삭제 알림 닫기"><IconX size={14}/></button></div>}
    {view==='projects'&&<div className="history-controls">
      <SearchForm label="프로젝트 이름·경로 또는 대화 제목" value={query} setValue={setQuery} search={search} busy={busy}/>
      <button className="history-import-link" disabled={busy} onClick={()=>{go('import');if(history.latest&&history.job)void run(()=>history.poll(undefined,true));}}>
        <IconDownload size={18}/>{running?'가져오기 진행 상황':'PC 기록 가져오기'}<IconChevronRight size={16}/>
      </button>
    </div>}
    {view==='chats'&&project&&<div className="history-controls">
      <div className="history-project-title"><IconFolder size={18}/><strong title={project.name}>{project.name}</strong><Tag value={roomTags.get(project.room_id)}/></div>
      <SearchForm label="이 프로젝트의 대화 제목" value={threadQuery} setValue={setThreadQuery} search={search} busy={busy}/>
    </div>}
    {view!=='import'&&<div className="history-scroll" ref={scroll} aria-busy={busy}>
      {view==='projects'&&<>
        {matches.length>0&&<>
          <SectionTitle title="대화" count={history.matchTotal}/>
          <ChatList latest={history.latest} roomTags={roomTags} chats={matches} disabled={busy} read={read}/>
          {matches.length<history.matchTotal&&<More disabled={busy} onClick={()=>more('.history-chat',()=>history.moreMatches())}>검색 결과 더 보기</More>}
        </>}
        {history.projects.length>0&&<><SectionTitle title="프로젝트" count={history.projectTotal}/>
          <nav aria-label="가져온 프로젝트" className="history-projects">{history.projects.map(p=>
            <ProjectCard key={p.id} project={p} tag={roomTags.get(p.room_id)} room={model.state?.rooms.find(r=>r.id===p.room_id)} active={false} disabled={locked}
              onBrowse={()=>browse(p.id)} onOpen={()=>void run(async()=>{if(await model.selectRoom(p.room_id))onClose();})}/>
          )}</nav>
          {history.projects.length<history.projectTotal&&<More disabled={busy} onClick={()=>more('.project-browse',()=>history.projectsPage(history.projectQuery,true))}>프로젝트 더 보기</More>}
        </>}
        {!busy&&!error&&!matches.length&&!history.projects.length&&<EmptyResult searched={!!history.projectQuery} clear={()=>search('')}/>}
      </>}
      {view==='chats'&&<>
        <SectionTitle title="읽기 전용 대화" count={history.chatTotal}/>
        <ChatList latest={history.latest} chats={history.chats} disabled={busy} read={read}/>
        {history.chats.length<history.chatTotal&&<More disabled={busy} onClick={()=>more('.history-chat',()=>history.project(history.projectId,true))}>대화 더 보기</More>}
        {!busy&&!history.chats.length&&<EmptyResult searched={!!history.chatQuery} clear={()=>search('')}/>}
      </>}
      {view==='reader'&&chat&&<>
        <header className="history-reader-title"><span>{provider(chat.provider)} · {chat.total}개</span><h3>{chat.title||'제목 없는 대화'}</h3><Tag value={chat.tag}/></header>
        {warning&&<p role="alert" className="history-partial">{warning}</p>}
        {(chat.body.limited||!!chat.body.omitted_messages)&&<p className="history-partial">가져오기 한도로 일부만 저장된 대화입니다.</p>}
        {excerpt&&chat.reference?<div className="history-attachment">
          <strong>담당자와 지정한 검토자·모더레이터에게 전달됩니다.</strong>
          <pre>{chat.reference}</pre>
        </div>:<>
        <Transcript messages={chat.body.messages}/>
        {chat.body.messages.length<chat.total&&<More disabled={busy} onClick={()=>more('.history-transcript article',()=>history.read(chat.id,true))}>메시지 더 보기 ({chat.body.messages.length}/{chat.total})</More>}
        </>}
      </>}
    </div>}
    {view==='reader'&&chat&&deleting&&<footer className="history-footer history-delete" role="group" aria-label="사본 삭제 확인">
      <strong>{provider(chat.provider)} · {target?.name||'연결된 작업실'} <Tag value={chat.tag}/></strong>
      <p>‘{chat.title||'제목 없는 대화'}’ 사본을 Dorka에서 삭제할까요?</p>
      <small>PC 원본, 작업실, 이미 보낸 발췌는 유지됩니다.</small>
      <div><button disabled={busy} onClick={previousStage}>취소</button>
        <button className="remove-copy" disabled={locked||running} onClick={removeCopy}>사본 삭제</button></div>
    </footer>}
    {view==='reader'&&chat&&!deleting&&<footer className="history-footer history-handoff">
      <div className="history-destination"><IconArrowRight size={14} aria-hidden/><strong title={target?.name}>{target?.name||'연결된 작업실'}</strong><Tag value={roomTags.get(chat.room_id)}/>
        {chat.reference&&<button type="button" onClick={toggleExcerpt}>{excerpt?'기록 보기':'첨부 미리보기'}</button>}
      </div>
      <Button className="history-primary" disabled={locked||(!reference&&!chat.history_version)} onClick={confirm}>{changed?(excerpt?'새 발췌 적용':'발췌 확인'):reference?'초안으로':'새 요청에 첨부'}</Button>
      <p>{excerpt?'답변은 방에 공개됩니다. 민감한 기록은 첨부하지 마세요.':<>{chat.total>6?'첫 글과 최근 5개':'저장된 대화'} 중 최대 4,000자 · 답변은 방에 공개</>}</p>
    </footer>}
    {view==='import'&&<ImportRecords onNewRoom={onNewRoom} history={history} busy={busy} run={run} preview={preview} read={read}
      showPreview={id=>{setPreview(id);setError('');}}
      change={(id,checked)=>{
        try{history.choose(id,checked);setError('');render(v=>v+1);return true;}
        catch(e){setError((e as Error).message);return false;}
      }}
      showLibrary={()=>void run(async()=>{await history.projectsPage();setQuery('');go('projects');})}/>}

  </Drawer>;
}

function SearchForm({label,value,setValue,search,busy}:{label:string;value:string;setValue:(v:string)=>void;search:(v:string)=>void;busy:boolean}){
  return <div role="search" className="history-search-form">
    <TextInput aria-label={label} className="history-search" placeholder={label.startsWith('프로젝트')?'프로젝트·대화 검색':label} maxLength={200} value={value}
      disabled={busy} onChange={e=>setValue(e.currentTarget.value)} enterKeyHint="search" onKeyDown={onInputEnter(()=>search(value),busy)}
      rightSection={value?<button type="button" aria-label="검색 지우기" onClick={()=>search('')}><IconX size={16}/></button>:null}/>
    <button className="apply-search" type="button" onClick={()=>search(value)} disabled={busy} aria-label="검색"><IconSearch size={20}/></button>
  </div>;
}
function Tag({value}:{value?:string}){
  return value?<em className="library-tag">#{value}</em>:null;
}
function ChatList({chats,disabled,read,roomTags,latest}:{latest:boolean;roomTags?:Map<string,string>;chats:(ChatSummary|ChatMatch)[];disabled:boolean;read:(id:string)=>void}){
  return <div className="history-chat-list">{chats.map(c=>
    <button className="history-chat" data-library-key={'chat:'+c.id} key={c.id} title={fullName({name:c.title,tag:c.tag})} disabled={disabled} onClick={()=>read(c.id)}>
      <IconMessages size={14}/>
      <span className="history-chat-copy"><strong>{c.title||'제목 없는 대화'}</strong><Tag value={c.tag}/><small>{provider(c.provider)}{'project_name' in c&&<span> · {c.project_name}</span>}</small>
        {'project_room_id' in c&&roomTags?.has(c.project_room_id??'')&&<span className="match-project" aria-label={'작업실 #'+roomTags.get(c.project_room_id!)}>
          <IconFolder size={12} aria-hidden/><Tag value={roomTags.get(c.project_room_id!)}/></span>}
        {latest&&c.latest_text&&<span className="history-latest" dir="auto">{c.latest_text}</span>}</span>
      <IconChevronRight size={14}/>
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
function Transcript({messages}:{messages:{role:string;text:string}[]}){
  return <div className="history-transcript">{messages.map((m,i)=><article key={i} data-role={m.role} tabIndex={-1}>
    <strong>{m.role==='user'?'사용자':'에이전트'}</strong>
    <p dir="auto">{m.text}</p>
  </article>)}</div>;
}

export function useHistoryTitle(model:Workspace,id:string){
  const [result,setResult]=useState<{id:string;title:string}>();
  useEffect(()=>{
    if(!id)return;
    let live=true;
    void model.api.request<ChatSummary>('GET','/api/history/chats/'+encodeURIComponent(id)+'?summary_only=true')
      .then(chat=>{if(live&&chat.id===id)setResult({id,title:(chat.tag?'#'+chat.tag+' ':'')+(chat.title||'제목 없는 대화')});})
      .catch(()=>{if(live)setResult({id,title:'이전 대화 확인 필요'});});
    return ()=>{live=false;};
  },[id,model]);
  return result?.id===id?result.title:'이전 대화';
}

export function HistoryReference({model,id,active,open,remove}:{model:Workspace;id:string;active:boolean;open:()=>void;remove:()=>void}){
  const title=useHistoryTitle(model,id);
  const draft=model.draft?.content;
  const audience=['담당자',draft?.reviewer&&'검토자',draft?.moderator&&'모더레이터'].filter(Boolean).join('·');
  return <div className="history-reference history-chip" data-active={active}>
    <button onClick={open} title={title}><IconMessages size={17}/>
      <span><small>{active?draft?.history_version?audience+'에게 전달':'발췌 확인 필요':'일반 대화에는 첨부되지 않음'}</small><strong>{title}</strong></span>
    </button>
    <button aria-label="과거 대화 참조 해제" onClick={remove}><IconX size={18}/></button>
  </div>;
}
