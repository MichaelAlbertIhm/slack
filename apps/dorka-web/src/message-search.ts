import {ApiError,type Message,type Transport} from './api.ts';
import {mergeMessages} from './messages.ts';

export type Hit=Pick<Message,'id'|'seq'|'sender_id'|'sender_name'|'created'>&{
  prefix:string;match:string;suffix:string
};
type Results={room_id:string;results:Hit[];next_before:number};
type Window={hit:Hit;rows:Message[]};
const changed=()=>new Error('메시지를 다시 검색해 주세요.');
const validSeq=(n:number)=>Number.isSafeInteger(n)&&n>0;

// No interaction with the room's timeline window, cursor, or private draft.
export class MessageSearch{
  private epoch=0;
  private api:Transport;
  private room:string;
  private cursors=[0];
  private notify:()=>void;
  input='';
  results:Results|null=null;
  context:Window|null=null;
  busy=false;
  error='';
  get offset(){return (this.cursors.length-1)*24;}
  constructor(api:Transport,room:string,notify=()=>{}){
    this.api=api;this.room=room;this.notify=notify;
  }
  change(value:string){
    this.epoch++;
    this.results=null;this.context=null;this.cursors=[0];this.busy=false;this.error='';this.input=value;
    this.notify();
  }
  cancel(){this.epoch++;this.busy=false;}
  back(){this.context=null;this.error='';this.notify();}
  private async run(load:(active:()=>boolean)=>Promise<void>){
    const epoch=++this.epoch,active=()=>this.epoch===epoch;
    this.busy=true;this.error='';this.notify();
    try{await load(active);}
    catch(error){
      if(!active())return;
      if(error instanceof ApiError&&([401,403,404].includes(error.status)||error.code==='account_changed')){
        this.results=null;this.context=null;this.cursors=[0];
        if(error.status===401||error.code==='account_changed')throw error;
      }
      this.error=error instanceof Error?error.message:'조회에 실패했습니다.';
    }finally{if(active()){this.busy=false;this.notify();}}
  }
  search(direction:'new'|'older'|'newer'='new'){
    const query=this.input.trim();
    if(!query||this.busy||direction==='older'&&!this.results?.next_before||direction==='newer'&&!this.offset)return;
    const cursors=direction==='new'?[0]:direction==='older'?[...this.cursors,this.results!.next_before]:this.cursors.slice(0,-1);
    const before=cursors.at(-1)!;
    return this.run(async active=>{
      const page=await this.api.request<Results>('POST','/api/rooms/'+encodeURIComponent(this.room)+'/messages/search',{query,before});
      if(!active())return;
      const rows=page.results;
      if(page.room_id!==this.room||!Array.isArray(rows)||rows.length>24||
        rows.some((h,i)=>!h.id||!validSeq(h.seq)||!h.match||h.match.toLowerCase()!==query.toLowerCase()||
          (before&&h.seq>=before)||(i&&h.seq>=rows[i-1].seq))||
        new Set(rows.map(h=>h.id)).size!==rows.length||
        (page.next_before!==0&&(rows.length!==24||page.next_before!==rows.at(-1)?.seq)))throw changed();
      this.results=page;this.cursors=cursors;this.context=null;
    });
  }
  open(hit:Hit){
    if(this.busy||!this.results?.results.includes(hit))return;
    return this.run(async active=>{
      const after=Math.max(0,hit.seq-3);
      const page=await this.api.request<{messages:Message[]}>('GET',
        '/api/rooms/'+encodeURIComponent(this.room)+'/messages?after='+after+'&limit=5');
      if(!active())return;
      const rows=mergeMessages(this.room,[],page.messages).filter(m=>Math.abs(m.seq-hit.seq)<=2);
      const target=rows.find(m=>m.seq===hit.seq);
      if(!target||target.id!==hit.id||target.sender_id!==hit.sender_id||!target.body.includes(hit.match))throw changed();
      this.context={hit,rows};
    });
  }
}
