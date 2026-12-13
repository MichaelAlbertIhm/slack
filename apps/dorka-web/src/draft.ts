import { ApiError } from './api.ts';
import type { Transport } from './api.ts';

export type FileRef = {id:string;name:string;kind:string;size:number};
export type RunModel = {agent_id:string;agent_revision:number;connection_id:string;model:string}&(
  {connection_revision:number;target_id?:never;effort?:never}|{target_id:string;effort:string;connection_revision?:never});
export type DraftContent = {inactive_recipient?:string;files_for?:string;files?:FileRef[];run_model?:RunModel;text:string;mode:boolean;recipient:string;reviewer:string;moderator:string;
  source_message:string;source_task:string;history_chat_id:string;history_version?:string;selection_start:number;selection_end:number;reversed:boolean;scroll:number};
export type DraftRecord = {mode_recipients?:boolean;codex_models?:boolean;task_files?:boolean;request_options?:boolean;consume_on_send?:boolean;content:DraftContent;revision:number;updated:number|null};
export const emptyDraft = ():DraftContent=>({text:'',mode:true,recipient:'',reviewer:'',moderator:'',
  source_message:'',source_task:'',history_chat_id:'',selection_start:0,selection_end:0,reversed:false,scroll:0});

export function containsImportedText(body:string){
  const text=body.trimStart();
  return text.includes('[가져온 과거 대화 · 실행 재개 아님 ·')||
    (/^\[user\][ \t]/m.test(text)&&/^\[assistant\][ \t]/m.test(text)&&/^다음 요청[ \t]*:/m.test(text));
}

export function assignmentError(c:DraftContent,members:string[]){
  if(c.mode&&!c.recipient)return '담당자를 선택하세요.';
  const ids=[c.recipient,...(c.mode?[c.reviewer,c.moderator]:[])].filter(Boolean);
  if(ids.some(id=>!members.includes(id)))return '참여가 끝난 에이전트를 변경하세요.';
  if(new Set(ids).size!==ids.length)return '역할마다 다른 에이전트를 선택하세요.';
  return '';
}

/** Serializes saves without losing edits made while a request is in flight. */
export class DraftSession {
  api:Transport; owner:string; room:string; notify:()=>void;
  content = emptyDraft(); revision=0; loaded=false; dirty=false; saving=false;
  saveStatus=0;
  error=''; conflict=false; remote:DraftRecord|null=null; generation=0;
  private modeRecipients=false;
  get taskRecipient(){return this.content.mode?this.content.recipient:this.content.inactive_recipient??this.legacyRecipient;}
  private legacyRecipient='';
  atomicSend=false;
  requestOptions=false;
  taskFiles=false;
  codexModels=false;
  private sending:Promise<void>|null=null;
  // Serialize saves only until a send settles. Never block the editor itself.
  holdSaves(){
    if(this.sending)throw new Error('이전 전송을 확인하고 있습니다.');
    let release!:()=>void;
    this.sending=new Promise<void>(resolve=>{release=resolve;});
    return ()=>{this.sending=null;release();};
  }
  // An explicit reattachment is new intent even if both ID and version match.
  private referenceEdits={run_model:0,history_chat_id:0,source_task:0,source_message:0};
  consumed(revision:number|undefined,sent:DraftContent,generation:number){
    if(this.conflict||(revision!==undefined&&this.revision!==revision)){
      if(sent.mode&&sent.files?.length){
        const used=new Set(sent.files.map(f=>f.id));
        const kept=this.content.files?.filter(f=>!used.has(f.id));
        if(kept&&kept.length!==this.content.files?.length)this.edit({files:kept});
      }
      return;
    }
    if(revision!==undefined)this.revision=revision+1;
    const patch:Partial<DraftContent>={};
    let reselected=false;
    if(sent.mode){
      if(sent.files?.length){
        const ids=new Set(sent.files.map(f=>f.id));
        patch.files=this.content.files?.filter(f=>!ids.has(f.id));
      }
      if(this.referenceEdits.run_model>generation)reselected=true;
      else if(sent.run_model&&sent.run_model===this.content.run_model)patch.run_model=undefined;
      for(const key of ['history_chat_id','source_task','source_message'] as const){
        if(this.referenceEdits[key]>generation){reselected=true;continue;}
        if(sent[key]&&sent[key]===this.content[key]&&
            (key!=='history_chat_id'||sent.history_version===this.content.history_version))patch[key]='';
      }
    }
    const fields=['inactive_recipient','files_for','files','run_model','text','mode','recipient','reviewer','moderator','source_message','source_task','history_chat_id','history_version'] as const;
    const unchanged=!reselected&&fields.every(key=>sent[key]===this.content[key]);
    if(unchanged)Object.assign(patch,{text:'',selection_start:0,selection_end:0,reversed:false,scroll:0});
    if(Object.keys(patch).length)this.edit(patch);
    if(unchanged&&revision!==undefined){
      this.dirty=false;
      this.error='';
    }
  }
  private restore(record:DraftRecord) {
    this.modeRecipients=record.mode_recipients===true;
    const c={...emptyDraft(),...record.content};
    // Older chat drafts can only identify a worker if an override was saved.
    this.legacyRecipient=c.mode?'':c.run_model?.agent_id??'';
    if(this.modeRecipients)c.inactive_recipient??=this.legacyRecipient;
    if(c.files?.length&&!c.files_for)c.files_for=c.mode?c.recipient:c.inactive_recipient;
    this.content=c;
  }
  private serialize() {
    const {inactive_recipient,files_for,...content}=this.content;
    return {...content,...(this.modeRecipients?{inactive_recipient,files_for}:{}),
      ...(this.taskFiles?{files:content.files??[]}:{}),...(this.requestOptions?{run_model:content.run_model??null}:{})};
  }
  private inFlight:Promise<boolean>|null=null;
  constructor(api:Transport,owner:string,room:string,notify=()=>{}) {
    this.api=api;this.owner=owner;this.room=room;this.notify=notify;
  }
  get path(){return `/api/rooms/${this.room}/draft`;}
  async load() {
    const record=await this.api.request<DraftRecord>('GET',this.path);
    this.atomicSend=record.consume_on_send===true;
    this.requestOptions=record.request_options===true;
    this.taskFiles=record.task_files===true;
    this.codexModels=record.codex_models===true;
    this.restore(record);this.revision=record.revision;this.loaded=true;this.notify();
  }
  edit(change:Partial<DraftContent>) {
    if(!this.loaded)throw new Error('Draft has not loaded');
    if(change.mode!==undefined&&change.mode!==this.content.mode){
      if(this.modeRecipients)change={recipient:this.content.inactive_recipient??'',...change,inactive_recipient:this.content.recipient};
      else {
        change={recipient:this.legacyRecipient,...change};
        this.legacyRecipient=this.content.recipient;
      }
    }
    const previous=this.content;
    this.content={...previous,...change};
    if(!this.content.files?.length)delete this.content.files_for;
    else if(this.content.mode&&this.content.recipient&&!this.content.files_for)this.content.files_for=this.content.recipient;
    if(!this.content.history_chat_id||(previous.history_chat_id!==this.content.history_chat_id&&!change.history_version))
      delete this.content.history_version;
    if(this.content.mode&&this.content.run_model?.agent_id!==this.content.recipient)delete this.content.run_model;
    this.generation++;
    if('run_model' in change)this.referenceEdits.run_model=this.generation;
    for(const key of ['history_chat_id','source_task','source_message'] as const){
      if(key in change||(key==='history_chat_id'&&'history_version' in change))this.referenceEdits[key]=this.generation;
    }
    this.dirty=true;this.notify();
  }
  flush():Promise<boolean> {
    if(this.sending&&this.dirty)return this.sending.then(()=>this.flush());
    if(this.inFlight)return this.inFlight;
    if(!this.loaded||this.conflict)return Promise.resolve(false);
    this.inFlight=this.saveLoop().finally(()=>{this.inFlight=null;});
    return this.inFlight;
  }
  private async saveLoop() {
    this.saveStatus=0;this.error='';this.saving=true;this.notify();
    try {
      while(this.dirty) {
        const generation=this.generation;
        const result=await this.api.request<{revision:number}>('PUT',this.path,
          {owner_id:this.owner,revision:this.revision,content:this.serialize()});
        this.revision=result.revision;
        if(generation===this.generation)this.dirty=false;
      }
      return true;
    } catch(error) {
      this.saveStatus=error instanceof ApiError?error.status:0;
      this.error=error instanceof Error?error.message:'초안을 저장하지 못했습니다.';
      this.conflict=error instanceof ApiError&&error.status===409&&error.code!=='account_changed';
      return false;
    } finally {this.saving=false;this.notify();}
  }
  async inspectConflict() {
    this.remote=await this.api.request<DraftRecord>('GET',this.path);this.notify();
  }
  useRemote() {
    if(!this.remote)throw new Error('Read saved draft before resolving');
    this.restore(this.remote);this.revision=this.remote.revision;
    this.remote=null;this.dirty=false;this.conflict=false;this.error='';this.generation++;
    this.referenceEdits={run_model:this.generation,history_chat_id:this.generation,source_task:this.generation,source_message:this.generation};
    this.notify();
  }
  async keepLocal() {
    if(!this.remote)throw new Error('Read saved draft before resolving');
    this.revision=this.remote.revision;this.remote=null;this.conflict=false;this.error='';
    this.dirty=true;return this.flush();
  }
}

/** Retains an idempotency key across ambiguous failures, including later retries. */
type Receipt={room_id:string;owner_id:string;client_id:string;kind:string;
  receipt:{id:string;task_id?:string;message_id?:string;seq?:number}|null};
export class Submission {
  checking=false;
  async confirm(api:Transport,room:string,owner:string){
    const pending=this.pending;
    if(!pending||this.checking)return false;
    const kind=pending.path.endsWith('/collaborations')?'collaborations':'messages';
    const id=pending.body.client_id;
    if(typeof id!=='string'||!id||pending.path!=='/api/rooms/'+room+'/'+kind)return false;
    this.checking=true;
    try{
      const query=new URLSearchParams({client_id:id,kind});
      const result=await api.request<Receipt>('GET','/api/rooms/'+encodeURIComponent(room)+'/receipts?'+query);
      const entry=result?.receipt;
      if(this.pending!==pending||result?.room_id!==room||result.owner_id!==owner||result.client_id!==id||
          result.kind!==kind||!entry?.id||!(kind==='collaborations'?entry.task_id&&entry.message_id:
          Number.isSafeInteger(entry.seq)&&(entry.seq??0)>0))return false;
      this.pending=null;return true;
    }finally{this.checking=false;}
  }
  pending:{method:string;path:string;body:Record<string,unknown>}|null=null;
  begin(method:string,path:string,body:Record<string,unknown>,id:string) {
    if(this.pending)throw new Error('이전 요청의 결과를 먼저 확인하세요.');
    this.pending={method,path,body:{...body,client_id:id}};
  }
  async send(api:Transport) {
    if(!this.pending)throw new Error('No pending request');
    const {method,path,body}=this.pending;
    try {
      const result=await api.request<{id:string}>(method,path,body);this.pending=null;return result;
    } catch(error) {
      // An explicit domain 4xx means it was rejected. Network/5xx remains uncertain.
      if(error instanceof ApiError&&error.status>=400&&error.status<500)this.pending=null;
      throw error;
    }
  }
}
