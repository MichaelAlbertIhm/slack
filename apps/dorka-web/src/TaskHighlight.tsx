import type {TaskHit} from './api';

export function Highlight({text,hit}:{text:string;hit?:Pick<TaskHit,'offset'|'match'>}){
  if(!hit)return <>{text}</>;
  return <>{text.slice(0,hit.offset)}<mark>{hit.match}</mark>{text.slice(hit.offset+hit.match.length)}</>;
}

const fields={title:'제목',result:'결과',request:'요청',review:'최초 요청'};
const inline=(s:string)=>s.replace(/\s+/g,'\u00a0');

export function MatchExcerpt({hit}:{hit:Pick<TaskHit,'prefix'|'match'|'suffix'>}){
  return <span className="find-copy">
    <span><bdi>{inline(hit.prefix)}</bdi></span><mark>{inline(hit.match)}</mark><span>{inline(hit.suffix)}</span>
  </span>;
}

export function SearchTitle({title,hit}:{title:string;hit?:TaskHit}){
  if(!hit)return <span className="archive-title" title={title}>{title||'제목 없는 작업'}</span>;
  const label=fields[hit.source];
  return <span className="archive-title archive-match" title={title}>
    {hit.source!=='title'&&<small>{label}</small>}
    <MatchExcerpt hit={hit}/>
  </span>;
}
