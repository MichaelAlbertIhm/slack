import type {Change} from './tasks.ts';

export function commandReport(values:unknown[]){
  const rows=values.slice(-100).map((raw,n)=>{
    const c=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
    const code=typeof c.exitCode==='number'&&Number.isInteger(c.exitCode)?c.exitCode:null;
    const duration=typeof c.durationMs==='number'&&Number.isFinite(c.durationMs)&&c.durationMs>=0?c.durationMs:null;
    const state=typeof c.status==='string'?c.status:'';
    const failed=state==='failed'||code!==null&&code!==0;
    const ok=!failed&&code===0&&(!state||state==='completed');
    const rank=failed?0:ok?2:1;
    return {n:n+1,id:typeof c.id==='string'?c.id:'',state,code,duration,rank,
      label:failed?'실패':ok?'정상 종료':state==='declined'?'거절됨':'미확인'};
  }).sort((a,b)=>a.rank-b.rank);
  return {rows,failed:rows.filter(r=>r.rank===0).length,unknown:rows.filter(r=>r.rank===1).length};
}

export function changeLabel(file:Change,staged:boolean){
  if(['DD','AU','UD','UA','DU','AA','UU'].includes(file.status))return '충돌';
  const status=file.status[staged?0:1];
  return ({M:'수정',D:'삭제',R:'이름 변경',C:'복사',A:'추가','?':'미추적',T:'형식 변경'} as Record<string,string>)[status]||'변경';
}
export function filterFiles(files:Change[],query:string){
  const q=query.trim().toLowerCase();
  return q?files.filter(f=>f.path.toLowerCase().includes(q)||f.original_path?.toLowerCase().includes(q)):files;
}

export function diffGroups(text:string){
  const groups:{kind:string;text:string}[]=[];
  let started=false;
  for(const line of text.match(/[^\n]*\n|[^\n]+$/g)??[]){
    if(line.startsWith('@@'))started=true;
    const kind=!started?'path':line.startsWith('@@')?'range':line[0]==='+'?'add':line[0]==='-'?'remove':'line';
    const last=groups.at(-1);
    if(last?.kind===kind)last.text+=line;
    else groups.push({kind,text:line});
    if(groups.length>4000)return [{kind:'line',text}];
  }
  return groups;
}

// Among matching basenames, show enough parent segments to distinguish each result.
export function foldersFor(files:Change[]){
  const groups=new Map<string,string[][]>();
  for(const {path} of files){
    const parts=path.split('/'),file=parts.at(-1)!;
    const group=groups.get(file)??[];
    group.push(parts);
    groups.set(file,group);
  }
  const folders=new Map<string,string>();
  for(const group of groups.values()){
    for(const parts of group){
      let needed=0;
      for(const other of group){
        if(other===parts)continue;
        let common=1;
        while(common<Math.min(parts.length,other.length)&&parts.at(-1-common)===other.at(-1-common))common++;
        needed=Math.max(needed,common);
      }
      const index=needed?Math.max(0,parts.length-1-needed):0;
      const name=parts.slice(index,-1).join('/');
      folders.set(parts.join('/'),name?(index?'…/':'')+name+'/':group.length>1?'./':'');
    }
  }
  return folders;
}
