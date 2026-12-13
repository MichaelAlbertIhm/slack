import type {Message,Transport} from './api.ts';

type MessagePage={messages:Message[];next_seq:number;latest_seq:number;has_more:boolean};
const pageSize=100;
const inconsistent=()=>new Error('메시지 순서가 바뀌었습니다. 대화를 다시 열어 주세요.');

export function mergeMessages(room:string,current:Message[],incoming:Message[]){
  if(!incoming.length)return current;
  const merged=new Map(current.map(m=>[m.seq,m]));
  for(const row of incoming){
    if(row.room_id!==room||!Number.isSafeInteger(row.seq)||row.seq<1||!row.id)throw inconsistent();
    const old=merged.get(row.seq);
    if(old&&old.id!==row.id)throw inconsistent();
    merged.set(row.seq,row);
  }
  const result=[...merged.values()].sort((a,b)=>a.seq-b.seq);
  const ids=new Set<string>();
  for(let i=0;i<result.length;i++){
    if((i>0&&result[i-1].seq+1!==result[i].seq)||ids.has(result[i].id))throw inconsistent();
    ids.add(result[i].id);
  }
  return result;
}

/** Bound catch-up to the room snapshot, even when peers keep posting. */
export async function readRange(api:Transport,room:string,after:number,through:number,active:()=>boolean){
  const messages:Message[]=[];
  let cursor=after;
  while(cursor<through&&active()){
    const limit=Math.min(pageSize,through-cursor);
    const page=await api.request<MessagePage>('GET',`/api/rooms/${encodeURIComponent(room)}/messages?after=${cursor}&limit=${limit}`);
    if(!active())return [];
    if(page.next_seq<=cursor||page.next_seq>through||page.next_seq!==page.messages.at(-1)?.seq||
       page.messages.length>limit||page.messages[0]?.seq!==cursor+1)throw inconsistent();
    messages.push(...page.messages);
    cursor=page.next_seq;
  }
  return messages;
}

export function earlierRange(first:number){
  return first>1?{after:Math.max(0,first-1-pageSize),through:first-1}:null;
}
