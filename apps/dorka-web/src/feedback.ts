import {Submission} from './draft.ts';
import type {Workspace} from './workspace.ts';

export const dimensions={delegation:'지시',execution:'수행',review:'검토',cooperation:'협업'};
export type Kind='human'|'agent';
export type Peer={
 id:string;author_kind:Kind;author_name:string;author_id:string;subject_kind:Kind;subject_id:string;
 rating:number;dimension:keyof typeof dimensions;evidence:string;improvement:string;source_task_id?:string;
 source:'request'|'result'|'';created:number;disputes:{id:string;author_id:string;author_name:string;text:string}[];
};
export type PeerPage={task_id:string;owner_id:string;room_id:string;requester_id:string;agent_id:string;
 request:string;result:string;total:number;items:Peer[];next_cursor:string};
export type Source='request'|'result';
export const length=(s:string)=>Array.from(s).length;

// Pick a literal slice so Korean spacing, punctuation and line endings match the source.
export function excerpts(source:string,query:string,offset=0){
  const found:{start:number;end:number}[]=[];
  const needle=query.trim();
  const pieces=/[^\r\n。！？!?]+(?:[。！？!?]+|(?=\r|\n|$))|[。！？!?]+/gu;
  pieces.lastIndex=offset;
  let m:RegExpExecArray|null;
  while((m=pieces.exec(source))){
    let pos=m.index;
    const stop=pos+m[0].length;
    while(pos<stop){
      const relative=needle?m[0].indexOf(needle,pos-m.index):0;
      if(relative<0)break;
      const match=needle?m.index+relative:pos;
      let start=Math.max(pos,match-50),end=Math.min(stop,Math.max(start+220,match+needle.length));
      if(start>0&&/[\uDC00-\uDFFF]/.test(source[start]))start--;
      if(end<stop&&/[\uDC00-\uDFFF]/.test(source[end]))end++;
      const chunk=source.slice(start,end);
      if(chunk.trim()){
        const left=start+chunk.length-chunk.trimStart().length;
        if(found.length===8)return {found,next:left};
        found.push({start:left,end:start+chunk.trimEnd().length});
      }
      pos=end;
    }
  }
  return {found,next:0};
}
export function adjust(source:string,point:number,step:-1|1){
  if(step>0)return Math.min(source.length,point+((source.codePointAt(point)??0)>65535?2:1));
  return Math.max(0,point-(point>=2&&(source.codePointAt(point-2)??0)>65535?2:1));
}
export type FeedbackMode='list'|'give'|'dispute'|'quote';
export class PeerDesk{
  task:string;room:string;owner:string;
  page:PeerPage|null=null;
  request=new Submission();
  busy=false;loading=false;error='';notice='';epoch=0;
  mode:FeedbackMode='list';
  subject:Kind='agent';
  dimension:keyof typeof dimensions='execution';
  rating=0;
  source:Source='result';quote='';
  suggestion='';
  dispute:Peer|null=null;response='';
  receipt='';
  constructor(task:string,room:string,owner:string){
    this.task=task;this.room=room;this.owner=owner;
  }
  get path(){return '/api/tasks/'+this.task+'/feedback';}
  get dirty(){return !!(this.locked||this.suggestion||this.quote||this.rating||this.response);}
  get locked(){return !!(this.request.pending||this.receipt||this.busy);}
  private valid(model:Workspace){return this.room===model.selected&&this.owner===model.owner&&model.room?.room.id===this.room;}
  async read(model:Workspace,more=false){
    if(!this.valid(model))return false;
    const epoch=++this.epoch;
    const before=more&&this.page?.next_cursor;
    this.loading=true;this.error='';
    try{
      const data=await model.api.request<PeerPage>('GET',this.path+(before?'?before='+encodeURIComponent(before):''));
      if(this.epoch!==epoch||!this.valid(model))return false;
      if(data.task_id!==this.task||data.room_id!==this.room||data.owner_id!==this.owner)throw Error('작업을 다시 확인하세요.');
      if(before&&this.page){
        const ids=new Set(this.page.items.map(i=>i.id));
        data.items=[...this.page.items,...data.items.filter(i=>!ids.has(i.id))];
      }
      this.page=data;
      if(!this.quote)this.source=data.result?'result':'request';
      return true;
    }catch(e){
      if(epoch===this.epoch)this.error=e instanceof Error?e.message:'피드백을 읽지 못했습니다.';
      return false;
    }finally{if(epoch===this.epoch)this.loading=false;}
  }
  issue(){
    if(this.mode==='dispute'){
      if(!this.dispute||!this.response.trim())return '이의 의견을 입력하세요.';
      return length(this.response.trim())>2000?'2,000자까지 입력하세요.':'';
    }
    if(!this.rating)return '1~5점을 선택하세요.';
    if(!this.quote.trim()||!this.page?.[this.source].includes(this.quote.trim()))return '공개 원문을 인용하세요.';
    if(!this.suggestion.trim())return '개선안을 작성하세요.';
    if(Math.max(length(this.suggestion.trim()),length(this.quote.trim()))>2000)return '각 항목은 2,000자까지 입력하세요.';
    return '';
  }
  async submit(model:Workspace){
    if(!this.valid(model)||!this.page||this.busy||!['give','dispute'].includes(this.mode))return;
    const dispute=this.mode==='dispute';
    this.busy=true;this.error='';
    try{
      if(!this.receipt){
        if(!this.request.pending){
          const issue=this.issue();if(issue){this.error=issue;return;}
          const body=dispute?{text:this.response.trim()}:{subject_kind:this.subject,
            subject_id:this.subject==='agent'?this.page.agent_id:this.page.requester_id,dimension:this.dimension,
            rating:this.rating,evidence:this.quote.trim(),improvement:this.suggestion.trim()};
          this.request.begin('POST',dispute?'/api/feedback/'+this.dispute!.id+'/disputes':this.path,body,crypto.randomUUID());
        }
        this.receipt=(await this.request.send(model.api)).id;
      }
      if(!await this.read(model))return;
      this.receipt='';
      this.notice=dispute?'이의 의견을 추가했습니다.':'이 작업에 피드백을 남겼습니다.';
      if(dispute){this.response='';this.dispute=null;}
      else{this.rating=0;this.quote='';this.suggestion='';}
      this.mode='list';
    }catch(e){
      this.error=this.request.pending?'응답이 없습니다. 같은 요청으로 확인하세요.':e instanceof Error?e.message:'공유하지 못했습니다.';
    }finally{this.busy=false;}
  }
}

export async function addImprovement(model:Workspace,desk:PeerDesk,item:Peer){
 const draft=model.draft;
 if(!draft?.loaded||draft.conflict||model.submissions.has(desk.room)||desk.room!==model.selected||desk.owner!==model.owner)
   throw Error('현재 작업실의 초안을 확인하세요.');
 const c=draft.content;
 const line='[이전 작업 개선안] '+item.improvement;
 const text=c.text?c.text+(c.text.endsWith('\n')?'':'\n')+line:line;
 if(length(text)>6000)throw Error('초안이 길어 추가할 수 없습니다.');
 if(('\n'+c.text+'\n').includes('\n'+line+'\n'))throw Error('이미 초안에 있는 개선안입니다.');
 const end=new TextEncoder().encode(text).length;
 draft.edit({text,selection_start:end,selection_end:end,reversed:false});
 if(!await draft.flush())throw Error('초안에 추가했지만 저장하지 못했습니다. 초안을 확인하세요.');
 return model.draft===draft&&model.selected===desk.room;
}
