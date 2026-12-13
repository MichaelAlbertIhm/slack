import {memo,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {IconChevronLeft,IconChevronRight,IconRefresh,IconX} from '@tabler/icons-react';
import type {Change,Diff,TaskArchive} from './tasks';
import {changeLabel,commandReport,diffGroups,filterFiles,foldersFor} from './review';
import './task-review.css';

export function CommandChecks({checks}:{checks:unknown[]}){
  const {rows,failed,unknown}=commandReport(checks);
  if(!rows.length)return null;
  return <details className="command-checks">
    <summary>명령 {rows.length}건{failed>0&&<b> · 실패 {failed}</b>}{unknown>0&&<em> · 확인 필요 {unknown}</em>}{!failed&&!unknown&&' · 모두 정상 종료'}</summary>
    <p>최근 최대 100건의 종료 기록입니다. 테스트 통과 여부는 결과에서 확인하세요.</p>
    {rows.map(r=><details key={r.n}>
      <summary><span>#{r.n}</span><strong data-rank={r.rank}>{r.label}</strong><span>{r.code===null?'코드 미보고':'종료 코드 '+r.code}</span>
        <time>{r.duration===null?'시간 미보고':r.duration<1000?r.duration+'ms':(r.duration/1000).toFixed(2)+'초'}</time></summary>
      <code>{[r.id,r.state].filter(Boolean).join(' · ')||'추가 기록 없음'}</code>
    </details>)}
  </details>;
}

const Patch=memo(function Patch({diff}:{diff:Diff}){
  const groups=useMemo(()=>diffGroups(diff.diff),[diff.diff]);
  if(diff.binary)return <p>바이너리 파일은 본문을 비교할 수 없습니다.</p>;
  if(!diff.diff)return <p>{diff.truncated?'파일 크기가 256,000바이트를 넘어 본문을 생략했습니다.':'표시할 텍스트 차이가 없습니다.'}</p>;
  return <>
    {diff.truncated&&<p role="status">비교 내용이 길어 앞부분 120,000자만 표시합니다.</p>}
    <pre aria-label="변경 내용" tabIndex={0} dir="ltr" className="git-patch">{groups.map((g,i)=><span key={i} data-kind={g.kind}>{g.text}</span>)}</pre>
  </>;
});
const basis=(stage:boolean)=>stage?'커밋 → 스테이징':'스테이징 → 작업 파일';
const side=(stage:boolean)=>stage?'스테이징':'작업 파일';
function Path({name,folder}:{name:string;folder?:string}){
  const i=name.lastIndexOf('/')+1;
  return <span className="git-path" title={name} dir="ltr">
    {(folder||i>0)&&<span>{folder??name.slice(0,i)}</span>}<bdi>{name.slice(i)}</bdi>
  </span>;
}
function FileRow({file,open,folder,selected}:{file:Change;selected?:boolean;folder?:string;open:(path:string,staged:boolean)=>void}){
  const both=file.unstaged&&file.staged;
  const name=<Path name={file.path} folder={folder}/>;
  const compare=(staged:boolean)=><button aria-current={selected===staged||undefined} data-name={file.path} data-stage={staged}
    aria-label={side(staged)+' 비교 · '+file.path} onClick={()=>open(file.path,staged)}>
    {!both&&name}<span>{side(staged)}</span></button>;
  return <div className="git-file" data-both={both}>
    <small>{changeLabel(file,file.staged)}</small>
    {both&&name}{file.staged&&compare(true)}{file.unstaged&&compare(false)}
  </div>;
}

export function GitReview({archive}:{archive:TaskArchive}){
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const search=useRef<HTMLInputElement>(null);
  const filesRef=useRef<HTMLDivElement>(null),header=useRef<HTMLDivElement>(null);
  const position=useRef({path:'',staged:false,y:0});
  const ticket=useRef(0);
  const {diff,changes}=archive;
  const files=useMemo(()=>filterFiles(changes?.files??[],query),[changes,query]);
  const folders=useMemo(()=>foldersFor(files),[files]);
  const sequence=diff?files.filter(f=>diff.staged?f.staged:f.unstaged):[];
  const index=sequence.findIndex(f=>f.path===diff?.path);
  const current=sequence[index];

  const read=async(path?:string,staged=false)=>{
    const now=++ticket.current;
    if(path)position.current={path,staged,y:filesRef.current?.scrollTop??position.current.y};
    else position.current={path:'',staged:false,y:0};
    setBusy(true);setError('');
    try{
      if(path)await archive.compare(path,staged);
      else await archive.inspect();
    }catch(e){
      if(now===ticket.current)setError(e instanceof Error?e.message:'변경을 읽지 못했습니다. 다시 불러오세요.');
    }finally{if(now===ticket.current)setBusy(false);}
  };
  useLayoutEffect(()=>{
    void read();
    return ()=>{++ticket.current;archive.resetReview();};
  },[archive]);
  useLayoutEffect(()=>{
    if(busy||error||diff||!position.current.path){header.current?.focus({preventScroll:true});return;}
    const list=filesRef.current,p=position.current;
    if(!list||!p.path)return;
    list.scrollTop=p.y;
    const row=[...list.querySelectorAll<HTMLButtonElement>('button[data-name]')].find(b=>b.dataset.name===p.path&&b.dataset.stage===String(p.staged));
    if(row){row.focus({preventScroll:true});row.scrollIntoView({block:'nearest'});}
  },[busy,error,diff]);

  return <section className="git-review" aria-label="현재 작업 폴더의 Git 변경">
    <div className="git-header" ref={header} tabIndex={-1}>
      {diff&&current?<div className="git-controls">
        <button aria-label="같은 기준 이전 파일" disabled={index===0} onClick={()=>void read(sequence[index-1].path,diff.staged)}><IconChevronLeft size={16}/></button>
        <span aria-live="polite">{index+1}/{sequence.length}</span>
        <button aria-label="같은 기준 다음 파일" disabled={index===sequence.length-1} onClick={()=>void read(sequence[index+1].path,diff.staged)}><IconChevronRight size={16}/></button>
        <strong>{basis(diff.staged)}</strong>
        {current.staged&&current.unstaged&&<button aria-label={side(!diff.staged)+' 비교로 전환'} onClick={()=>void read(diff.path,!diff.staged)}>{side(!diff.staged)} 보기</button>}
      </div>:<div className="git-controls">
        <strong>현재 작업 폴더 · 읽기 전용</strong>
        <button disabled={busy} onClick={()=>void read()} aria-label="변경 목록 새로고침"><IconRefresh size={16}/></button>
      </div>}
      {busy?<p role="status">변경을 읽고 있습니다.</p>:error?<p role="alert">{error}</p>:diff&&current?
        <details className="git-filename" key={diff.path}><summary><span>{changeLabel(current,diff.staged)}</span><Path name={diff.path} folder={folders.get(diff.path)}/></summary>
          <p>{current.original_path&&current.original_path+' → '}{diff.path}</p></details>:
        changes&&<>
          <details className="git-scope"><summary>다른 작업의 변경도 포함됩니다.</summary><p>{changes.cwd}</p></details>
          <div className="git-search" role="search">
            <input ref={search} type="text" aria-label="변경 파일 검색" placeholder="경로 또는 파일명" value={query} onChange={e=>{setQuery(e.target.value);if(filesRef.current)filesRef.current.scrollTop=0;}}/>
            {query&&<button aria-label="파일 검색 지우기" onClick={()=>{setQuery('');if(filesRef.current)filesRef.current.scrollTop=0;search.current?.focus();}}><IconX size={16}/></button>}
            <span role="status">{files.length}개{changes.truncated?' · 처음 500개 중':''}</span>
          </div>
        </>}
    </div>
    {!busy&&diff&&current?<Patch diff={diff}/>:!busy&&changes&&<div className="git-files" ref={filesRef}>
      {files.map(file=><FileRow key={file.path} file={file} selected={file.path===position.current.path?position.current.staged:undefined} folder={folders.get(file.path)} open={read}/>)}
      {!files.length&&<p>{query?'검색과 일치하는 파일이 없습니다.':'현재 변경 파일이 없습니다.'}</p>}
    </div>}
  </section>;
}
