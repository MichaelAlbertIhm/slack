import {useLayoutEffect,useRef,useState} from 'react';
import {Button,Loader,TextInput} from '@mantine/core';
import {IconCheck,IconChevronRight,IconDeviceDesktop,IconEyeOff,IconFolder,IconSearch,IconX} from '@tabler/icons-react';
import type {HistoryBrowser} from './history';
import type {Candidate} from './api';
import './history-import.css';

type Props={
  history:HistoryBrowser;
  busy:boolean;
  run:(fn:()=>Promise<unknown>)=>Promise<void>;
  preview:string;
  showPreview:(id:string)=>void;
  change:(id:string,checked:boolean)=>boolean;
  read:(id:string)=>void;
  showLibrary:()=>void;
  onNewRoom?:()=>void;
};
const provider=(id:string)=>({codex:'Codex',claude:'Claude'}[id]??id);
const folder=(path:string)=>path.replaceAll('\\','/').split('/').filter(Boolean).at(-1)||path;
const date=new Intl.DateTimeFormat('sv-SE',{year:'2-digit',month:'2-digit',day:'2-digit'});
function subtitle(candidate:Candidate){
  return provider(candidate.provider)+(candidate.modified?' · '+date.format(candidate.modified*1000):'');
}

export function ImportRecords({history,busy,run,preview,showPreview,change,read,showLibrary,onNewRoom}:Props){
  const [dismissed,setDismissed]=useState('');
  const [query,setQuery]=useState('');
  const [selectedOnly,setSelectedOnly]=useState(false);
  const [notice,setNotice]=useState('');
  const [confirmScan,setConfirmScan]=useState(false);
  const list=useRef<HTMLDivElement>(null);
  const listTop=useRef(0);
  const openedFrom=useRef('');
  const restoreFocus=useRef(false);
  const job=history.job;
  const scanning=job?.kind==='scan';
  const running=job?.status==='running';
  const locked=busy||running||confirmScan;
  const count=history.selected.size;
  const hidden=history.hidden;
  const stale=history.staleSelection;
  const candidate=history.candidates.find(c=>c.id===preview);
  const selected=history.selected.has(preview);
  const result=job?.kind==='preview'&&job.result.candidate_id===preview?job.result:null;
  const filtered=history.candidates.filter(c=>selectedOnly?history.selected.has(c.id):
    [c.title,c.project_path,c.provider].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const groups=new Map<string,Candidate[]>();
  for(const c of filtered){
    if(!groups.has(c.project_path))groups.set(c.project_path,[]);
    groups.get(c.project_path)!.push(c);
  }
  const scan=()=>void run(async()=>{
    setConfirmScan(false);setNotice('');
    await history.start('scan');
    setQuery('');setSelectedOnly(false);
    if(list.current)list.current.scrollTop=0;
  });
  const filter=(q:string)=>{
    setQuery(q);if(list.current)list.current.scrollTop=0;
  };
  const selectFilter=(enabled:boolean)=>{
    setSelectedOnly(enabled);if(list.current)list.current.scrollTop=0;
  };
  const switchList=()=>void run(async()=>{
    await history.showHidden(!hidden);
    setNotice('');setQuery('');selectFilter(false);
  });
  const moveSelection=()=>void run(async()=>{
    await history.changeVisibility();
    setNotice(hidden?count+'개 복원됨':count+'개 숨김 · PC 원본 유지');
    setSelectedOnly(false);
    if(hidden&&!history.hidden)filter('');
  });
  const open=(id:string)=>{
    listTop.current=list.current?.scrollTop??0;
    openedFrom.current=id;
    restoreFocus.current=true;
    setConfirmScan(false);showPreview(id);
    void run(()=>history.start('preview',id));
  };
  useLayoutEffect(()=>{
    const area=list.current;
    if(!area)return;
    area.scrollTop=preview?0:listTop.current;
    if(preview)area.focus({preventScroll:true});
  },[preview]);
  useLayoutEffect(()=>{
    if(preview||!restoreFocus.current||locked||!list.current)return;
    restoreFocus.current=false;
    const prior=Array.from(list.current.querySelectorAll<HTMLButtonElement>('button[data-candidate]'))
      .find(el=>el.dataset.candidate===openedFrom.current&&!el.disabled);
    (prior??list.current).focus({preventScroll:true});
  },[preview,locked]);
  const cancel=<button type="button" disabled={busy} onClick={()=>void run(()=>history.cancel())}>중단</button>;
  const success=job?.kind==='import'&&!!job.result.imported?.length&&!running;
  const status=job&&<div className="history-job" role="status">
    <div className="import-job-title">{running?<><Loader size={16}/><span>{scanning?'PC 기록 찾는 중':job.kind==='preview'?'미리보기 준비 중':'가져오는 중'} · {job.progress?job.progress+'개 처리':'시작'}</span>{cancel}</>:
      job.status==='cancelled'?'중단했습니다. 이미 가져온 대화는 유지됩니다.':
      job.result.message||(job.status==='interrupted'?'앱 종료로 중단됐습니다.':'기록을 확인하지 못했습니다.')}</div>
    {!!job.result.failures?.length&&<details open={job.result.failures.length===1}><summary>확인이 필요한 대화 {job.result.failures.length}개</summary>
      {job.result.failures.map(f=><p key={f.id}>{history.candidates.find(c=>c.id===f.id)?.title??'대화'} · {f.message}</p>)}</details>}
  </div>;

  if(preview){
    const messages=result?.messages??[];
    const ready=!!candidate&&job?.status==='completed'&&messages.length>0;
    const omitted=(result?.preview_omitted??0)+(result?.omitted_messages??0);
    return <>
      <div className="history-scroll import-reader" ref={list} role="region" tabIndex={0} aria-label="가져오기 전 대화 내용" aria-busy={busy||running}>
        {candidate&&<header className="history-reader-title">
          <span>{subtitle(candidate)} · {folder(candidate.project_path)}</span>
          <h3>{candidate.title||'제목 없는 대화'}</h3>
        </header>}
        {busy&&!result?<p role="status">미리보기를 불러오고 있습니다.</p>:
          !ready?(job?.status==='completed'?<p>미리 볼 공개 메시지가 없습니다.</p>:status):<>
            {result?.limited&&<p className="history-partial">읽기 한도로 일부만 표시됩니다.</p>}
            <div className="history-transcript">{messages.map((m,i)=><article key={i} data-role={m.role}>
              {i===1&&omitted>0&&<div className="import-omitted">중간 메시지 {omitted}개 생략</div>}
              <strong>{m.role==='user'?'사용자':'에이전트'}</strong><p>{m.text}</p>
            </article>)}</div>
          </>}
      </div>
      <footer className="history-footer">
        <Button className="history-primary" disabled={locked||!ready} onClick={()=>{if(change(preview,!selected))showPreview('');}}>
          {selected?'선택 해제하고 목록으로':'선택하고 목록으로'}</Button>
      </footer>
    </>;
  }

  if(job&&success&&!hidden&&!count&&job.id!==dismissed&&job.status==='completed'&&!job.result.failures?.length){
    const imported=job.result.imported??[];
    return <>
      <div className="history-scroll" ref={list}>
        <div className="import-done" role="status"><IconCheck size={22}/><strong>대화 {imported.length}개를 가져왔습니다</strong></div>
        <div className="history-chat-list">{imported.map(item=>{
          const source=history.candidates.find(c=>c.id===item.candidate_id);
          return <button className="history-chat" key={item.id} disabled={busy} onClick={()=>read(item.id)}>
            <span className="history-chat-copy"><strong>{source?.title||'가져온 대화 열기'}</strong>
              <small>{source?provider(source.provider)+' · '+folder(source.project_path):'읽기 전용'}</small>
              {history.latest&&source?.latest_text&&<span className="history-latest" dir="auto">{source.latest_text}</span>}
            </span>
            <IconChevronRight size={17}/>
          </button>;
        })}</div>
      </div>
      <footer className="history-footer import-actions">
        <button className="import-count" disabled={busy} onClick={()=>{setDismissed(job.id);filter('');}}>더 가져오기</button>
        <Button className="history-primary" disabled={busy} onClick={showLibrary}>프로젝트 보기</Button>
      </footer>
    </>;
  }
  if(!history.candidates.length&&!history.hiddenTotal&&!hidden&&!success){
    return <div className="history-scroll import-start" ref={list}>
      <div className="import-guide">
        <IconDeviceDesktop size={36} stroke={1.6}/>
        <strong>{scanning&&!running&&job.status==='completed'?'찾은 대화가 없습니다':'PC에서 대화 찾기'}</strong>
        <p>{scanning&&!running&&job.status==='completed'?'PC에 저장된 Codex·Claude 대화를 확인하세요.':'PC의 Codex·Claude 대화를 찾고 선택한 기록만 가져옵니다.'}</p>
        {job&&(!scanning||running||job.status!=='completed')&&status}
        {!running&&<Button disabled={busy} className="history-primary" leftSection={<IconSearch size={17}/>} onClick={scan}>
          {scanning?'다시 찾기':'기록 찾기'}</Button>}
        {onNewRoom&&scanning&&!running&&job.status==='completed'&&<Button variant="subtle" disabled={busy} onClick={onNewRoom}>첫 작업실 만들기</Button>}
        <small>원본 파일은 변경되지 않습니다.</small>
      </div>
    </div>;
  }
  return <>
    <div className="import-filters">
      <div className="import-toolbar">
        <strong>{selectedOnly?'선택한 대화':hidden?'숨긴 기록':query.trim()?'검색 결과':'찾은 대화'} {filtered.length}개</strong>
        {!count&&(hidden||history.hiddenTotal>0)&&<button disabled={locked} onClick={switchList}>
          {hidden?'목록으로':'숨김 '+history.hiddenTotal}</button>}
        {selectedOnly?<button onClick={()=>selectFilter(false)}>{query?'검색으로':'전체 목록'}</button>:
          hidden?null:stale?<small>원본 확인 필요</small>:<button disabled={locked} onClick={()=>count?setConfirmScan(true):scan()}>다시 찾기</button>}
      </div>
      {confirmScan&&<div className="import-confirm" role="alert">
        <span>다시 찾으면 {count}개 선택이 해제됩니다.</span>
        <button onClick={()=>setConfirmScan(false)}>취소</button><button disabled={busy||running} onClick={scan}>계속</button>
      </div>}
      {!selectedOnly&&<TextInput aria-label="후보 검색" placeholder="프로젝트·대화·서비스 검색" value={query} disabled={confirmScan} onChange={e=>filter(e.currentTarget.value)}
        leftSection={<IconSearch size={17}/>} rightSection={query?<button aria-label="후보 검색 지우기" onClick={()=>filter('')}><IconX size={16}/></button>:null}/>}
      {history.scanLimited&&<small>탐색 한도 내 최신 기록만 표시됩니다.</small>}
    </div>
    <div className="history-scroll import-list" role="region" aria-label="PC에서 찾은 대화" tabIndex={-1} ref={list}>
      {job?.kind!=='preview'&&(job?.status!=='completed'||!!job.result.failures?.length)&&status}
      {running&&job?.kind==='preview'&&status}
      {[...groups].map(([path,items])=><section key={path} className="history-candidates" aria-label={path}>
        <details className="import-folder"><summary><IconFolder size={17}/><strong>{folder(path)}</strong><span>{items.length}</span><IconChevronRight size={15}/></summary>
          <div className="history-path">{path}</div>
        </details>
        {items.map(c=><div className="import-row" key={c.id} data-checked={history.selected.has(c.id)} data-invalid={!hidden&&history.invalidCandidates.has(c.id)}>
          <label className="import-check">
            <input type="checkbox" aria-label={c.title+' 선택'} checked={history.selected.has(c.id)} disabled={locked||(!hidden&&history.invalidCandidates.has(c.id)&&!history.selected.has(c.id))} onChange={e=>change(c.id,e.currentTarget.checked)}/>
            <IconCheck size={16} aria-hidden/>
          </label>
          <button data-candidate={c.id} disabled={locked||(!hidden&&history.invalidCandidates.has(c.id))}
            aria-label={c.title+(hidden?' 복원 선택':' 미리보기')} aria-pressed={hidden?history.selected.has(c.id):undefined}
            onClick={()=>hidden?change(c.id,!history.selected.has(c.id)):open(c.id)}>
            <span className="candidate-copy"><strong>{c.title}</strong><small>{!hidden&&history.invalidCandidates.has(c.id)?'원본 확인 필요':subtitle(c)}</small>
              {history.latest&&c.latest_text&&<span className="history-latest" dir="auto">{c.latest_text}</span>}
            </span>{!hidden&&<IconChevronRight size={16}/>}
          </button>
        </div>)}
      </section>)}
      {!filtered.length&&<div className="history-empty" role="status">
        <strong>{selectedOnly?'선택한 대화가 없습니다':query?'검색에 맞는 대화가 없습니다':hidden?'숨긴 기록이 없습니다':'모든 기록을 숨겼습니다'}</strong>
        {(query||selectedOnly)&&<button onClick={()=>{filter('');selectFilter(false);}}>전체 보기</button>}
      </div>}
    </div>
    <footer className="history-footer import-actions">
      {count>0&&!running?<>{!selectedOnly&&<button disabled={locked} className="import-count" onClick={()=>selectFilter(true)}>
        선택 보기 · {count}</button>}
        {hidden?<Button className="history-primary" disabled={locked} onClick={moveSelection}>{count}개 복원</Button>:
        stale?<Button className="history-primary" disabled={locked} onClick={()=>setConfirmScan(true)}>다시 찾기</Button>:<>
        <button className="hide-records" disabled={locked} aria-label={count+'개 목록에서 숨기기'} onClick={moveSelection}><IconEyeOff size={15}/>숨기기</button>
        <Button className="history-primary" disabled={locked} onClick={()=>void run(async()=>{
          if(list.current)list.current.scrollTop=0;
          setConfirmScan(false);setQuery('');selectFilter(false);
          await history.start('import');
        })}>{count}개 가져오기</Button></>}</>:
        success?<Button className="history-primary" disabled={busy} onClick={showLibrary}>가져온 기록 보기</Button>:
        <span className="import-hint" role="status">{running?'다른 화면으로 이동해도 계속 진행됩니다.':notice||(hidden?'복원할 대화를 선택하세요.':'제목을 눌러 미리보기 · 최대 30개 선택')}</span>}
    </footer>
  </>;
}
