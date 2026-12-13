import {roomLabel} from './identity.ts';
import type {Task} from './api.ts';
import type {Workspace} from './workspace.ts';

type Block={kind:'text'|'heading';value:string}|{kind:'code';language:string;value:string}|
  {kind:'table';headers:string[];rows:string[][];align:('left'|'right'|'center')[]};
const border=(s:string)=>/^:?-{3,}:?$/.test(s);
function cells(line:string){
  const s=line.trim();
  if(!s.includes('|')||s.includes('\\|')||s.length>4096)return [];
  const parts=s.replace(/^\||\|$/g,'').split('|');
  return parts.length>=2&&parts.length<=20?parts.map(v=>v.trim()):[];
}

// Read-only subset. No HTML injection, external embeds, clickable URLs or commands.
export function resultBlocks(text:string):Block[]{
  const plain:Block[]=[{kind:'text',value:text}];
  if(text.length>80000)return plain;
  const lines=text.split('\n');
  if(lines.length>3000)return plain;
  const blocks:Block[]=[];
  let paragraph:string[]=[];
  const flush=()=>{
    if(paragraph.length)blocks.push({kind:'text',value:paragraph.join('\n')});
    paragraph=[];
  };
  for(let i=0;i<lines.length;i++){
    if(blocks.length>160)return plain;
    const line=lines[i].replace(/\r$/,'');
    const fence=/^ {0,3}(`{3,}|~{3,})([^\s`~]{0,32})\s*$/.exec(line);
    if(fence){
      let end=i+1;
      while(end<lines.length){
        const test=lines[end].trim();
        if(test.length>=fence[1].length&&test[0]===fence[1][0]&&test===test[0].repeat(test.length))break;
        end++;
      }
      if(end===lines.length){paragraph.push(...lines.slice(i));break;}
      flush();blocks.push({kind:'code',language:fence[2],value:end===i+1?'':lines.slice(i+1,end).join('\n')+'\n'});
      i=end;continue;
    }
    const title=/^#{1,6}[ \t]+(.+)$/.exec(line);
    if(title){flush();blocks.push({kind:'heading',value:title[1]});continue;}
    if(line.includes('|')&&lines[i+1]?.includes('---')){
      const headers=cells(line),divider=cells(lines[i+1]);
      if(headers.length&&divider.length===headers.length&&divider.every(border)){
        const rows:string[][]=[];
        let end=i+2;
        for(;end<lines.length;end++){
          const row=cells(lines[end]);
          if(row.length!==headers.length)break;
          rows.push(row);
        }
        if(rows.length>200)return plain;
        if(rows.length){
          flush();blocks.push({kind:'table',headers,rows,align:divider.map(s=>s.endsWith(':')?s.startsWith(':')?'center':'right':'left')});
          i=end-1;continue;
        }
      }
    }
    if(!line.trim())flush();else paragraph.push(line);
  }
  flush();return blocks.length?blocks:plain;
}

export function collapsedText(text:string,limit=720){
  let value=text.slice(0,limit);
  if(/[\ud800-\udbff]$/.test(value))value=value.slice(0,-1);
  const lines=value.split('\n',11);
  return lines.slice(0,10).join('\n')+(lines.length>10||value.length<text.length?'…':'');
}

export function answerPreview(text:string){
  const lines=collapsedText(text,420).split('\n');
  const body:string[]=[];
  for(const line of lines){
    if(/^\s*(`{3,}|~{3,})/.test(line)||line.trim().startsWith('|'))break;
    if(line.trim())body.push(line.replace(/^#{1,6}\s+/,''));
    if(body.length===3)break;
  }
  if(!body.length){
    const first=lines.find(v=>v.trim())?.trim()??'';
    return first.startsWith('|')?'표가 포함된 결과':/^(`{3,}|~{3,})/.test(first)?'코드가 포함된 결과':'전체 결과 보기';
  }
  return body.join('\n');
}
export async function copyResult(value:string,clipboard?:Pick<Clipboard,'writeText'>|(()=>Clipboard|undefined)){
  try{
    const target=typeof clipboard==='function'?clipboard():clipboard;
    if(!target)return false;
    await target.writeText(value);
    return true;
  }catch{return false;}
}

export function resultPlan(w:Workspace,task:Task){
  const c=w.draft?.content;
  const text=task.result?.text;
  const reason=task.state!=='completed'||typeof text!=='string'||!text.trim()?'완료된 결과만 참조할 수 있습니다.':
    !w.selected||task.room_id!==w.selected||w.room?.room.id!==w.selected?'이 작업실의 결과만 참조할 수 있습니다.':
    !c||!w.draft?.loaded?'작업실을 불러오는 중입니다.':w.draft.conflict?'먼저 초안 충돌을 해결하세요.':
    (w.isSending?.(w.selected)||w.submissions.has(w.selected))?'이전 전송을 먼저 확인하세요.':'';
  const long=typeof text==='string'&&text.length>12000&&(text.length>24000||Array.from(text).length>12000);
  const previous=c?.history_chat_id?'지난 대화':c?.source_message?'메시지':c?.source_task&&c.source_task!==task.id?'작업 결과':'';
  const switchMode=!!c&&!c.mode&&!!c.text.trim();
  const target=w.draft?.taskRecipient;
  const member=(id?:string)=>w.room?.members?.find(m=>m.kind==='agent'&&m.profile.id===id)?.profile;
  const label=(id?:string,fallback?:string)=>{
    const name=fallback||member(id)?.name;
    return id&&name&&w.room?.members?roomLabel(w.room,id,name):'이전 작업자';
  };
  const roles=[c?.reviewer,c?.moderator].filter(Boolean);
  const already=c?.source_task===task.id&&c.mode;
  const changes=[previous&&previous+' 참조 교체',switchMode&&'일반 대화를 작업 요청으로 전환',
    target&&target!==task.agent_id&&label(task.agent_id,task.agent_name)+'의 답변 → '+label(target),
    c?.files?.length&&'현재 첨부 '+c.files.length+'개 유지',
    roles.length&&'검토·관리 역할 유지 · '+roles.map(id=>label(id)).join(', ')].filter(Boolean).join(' · ');
  const key=JSON.stringify([w.selected,task.id,c?.mode,c?.history_chat_id,c?.source_message,c?.source_task,
    c?.files?.map(f=>f.id),c?.run_model,[target,c?.reviewer,c?.moderator].map(id=>[id,member(id)?.revision]),changes]);
  return {reason,long,previous,switchMode,key,already,changes:already?'':changes};
}
export async function attachResult(w:Workspace,task:Task,confirmed=''){
  const plan=resultPlan(w,task);
  if(plan.reason)throw new Error(plan.reason);
  if(plan.long)throw new Error('12,000자를 넘습니다. 필요한 부분을 직접 선택하세요.');
  if(plan.changes&&plan.key!==confirmed)throw new Error('초안의 참조 변경을 먼저 확인하세요.');
  const draft=w.draft!;
  if(!plan.already)draft.edit({mode:true,source_task:task.id,source_message:'',history_chat_id:''});
  if(!await draft.flush())throw new Error('참조를 저장하지 못했습니다. 초안을 확인하세요.');
  return w.draft===draft&&w.selected===task.room_id&&draft.content.source_task===task.id&&draft.content.mode;
}

export function foldAnswer(text:string){
  // Do not create a node for a very large answer until the reader asks.
  return text.length>240||text.split(/\r\n|\n|\r/,5).length>4;
}

export function answerTitleParts(value:string){
  const title=value.trim().replace(/\s+/g,' ');
  const suffix=title.match(/(?:\s+·)?\s+(?:v|#)?\d[\d._-]{0,8}$/i)?.[0]??'';
  return suffix?[title.slice(0,-suffix.length),suffix]:[title,''];
}
