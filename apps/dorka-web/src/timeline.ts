import {markText,type TextMark} from './reading.ts';
import type {Message,Room,Task,Collaboration} from './api.ts';

export type FeedEntry=
  |{kind:'message';key:string;time:number;message:Message;linked:Task[]}
  |{kind:'answer';key:string;time:number;task:Task;text:string;origin:string;unloaded?:{id:string;text:string;review:boolean}}
  |{kind:'task';key:string;time:number;task:Task};

export function publicAnswer(task:Task){
  return task.state==='completed'&&typeof task.result?.text==='string'&&task.result.text.trim()?task.result.text:'';
}

/** Tie a request to its worker/reviewer by IDs only. Never infer linkage from similar text. */
export function timelineEntries(room:Room):FeedEntry[]{
  const entries:FeedEntry[]=[];
  const messages=new Map<string,Extract<FeedEntry,{kind:'message'}>>();
  for(const message of room.messages){
    if(message.room_id!==room.room.id||messages.has(message.id))continue;
    const entry:Extract<FeedEntry,{kind:'message'}>={kind:'message',time:message.created,key:'m-'+message.id,message,linked:[]};
    messages.set(message.id,entry);entries.push(entry);
  }
  const origins=new Map<string,Collaboration|null>();
  for(const flow of room.collaborations){
    if(!flow.message_id||(flow.room_id&&flow.room_id!==room.room.id))continue;
    for(const id of [flow.worker_task_id,flow.review_task_id]){
      if(id)origins.set(id,origins.has(id)?null:flow);
    }
  }
  const seen=new Set<string>();
  for(const task of room.tasks){
    if((task.room_id&&task.room_id!==room.room.id)||seen.has(task.id))continue;
    seen.add(task.id);
    const flow=origins.get(task.id);
    const source=messages.get(flow?.message_id??'');
    const unloaded=!source&&flow?.room_id===room.room.id&&flow?.message_id&&flow.request_text?.trim()?
      {id:flow.message_id,text:flow.request_text,review:task.id===flow.review_task_id}:undefined;
    source?.linked.push(task);
    const text=publicAnswer(task);
    if(text)entries.push({kind:'answer',key:'a-'+task.id,time:task.ended??task.updated??task.created??source?.time??0,
      task,text,origin:source?.key??'',unloaded});
    else if(!source)entries.push({kind:'task',key:'t-'+task.id,time:task.created??0,task});
  }
  return entries.sort((a,b)=>{
    if(a.time!==b.time)return a.time-b.time;
    if(a.kind==='message'&&b.kind==='message')return a.message.seq-b.message.seq;
    if(a.kind!==b.kind)return a.kind==='message'?-1:b.kind==='message'?1:a.kind==='answer'?1:-1;
    // Preserve host order for legacy rows lacking timestamps.
    return a.time?a.key.localeCompare(b.key):0;
  });
}

export type ReadingPosition={key:string;offset:number;bottom:boolean;scroll:number;tail:string;mark?:TextMark};
export function visibleAnchor(area:HTMLElement,items:NodeListOf<HTMLElement>):ReadingPosition{
  const top=area.getBoundingClientRect().top;
  let low=0,high=items.length;
  while(low<high){
    const i=Math.floor((low+high)/2);
    if(items[i].getBoundingClientRect().bottom<=top)low=i+1;else high=i;
  }
  const item=items[low];
  const bottom=area.scrollHeight-area.clientHeight-area.scrollTop<2;
  return {mark:item&&!bottom?markText(item,top):undefined,key:item?.dataset.entry??'',offset:item?item.getBoundingClientRect().top-top:0,
    scroll:area.scrollTop,bottom,
    tail:items[items.length-1]?.dataset.entry??''};
}
