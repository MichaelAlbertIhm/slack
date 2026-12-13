import { ApiError } from './api.ts';
import type { Transport } from './api.ts';

export type DraftContent = {text:string;mode:boolean;recipient:string;reviewer:string;moderator:string;
  source_message:string;source_task:string;history_chat_id:string;history_version?:string;selection_start:number;selection_end:number;reversed:boolean;scroll:number};
export type DraftRecord = {content:DraftContent;revision:number;updated:number|null};
export const emptyDraft = ():DraftContent=>({text:'',mode:true,recipient:'',reviewer:'',moderator:'',
  source_message:'',source_task:'',history_chat_id:'',selection_start:0,selection_end:0,reversed:false,scroll:0});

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
  error=''; conflict=false; remote:DraftRecord|null=null; generation=0;
  // The desktop draft format stores only the active addressee. Keep the
  // other mode's choice private to this room and signed-in session.
  private inactiveRecipient='';
  private inFlight:Promise<boolean>|null=null;
  constructor(api:Transport,owner:string,room:string,notify=()=>{}) {
    this.api=api;this.owner=owner;this.room=room;this.notify=notify;
  }
  get path(){return `/api/rooms/${this.room}/draft`;}
  async load() {
    const record=await this.api.request<DraftRecord>('GET',this.path);
    this.inactiveRecipient='';
    this.content={...emptyDraft(),...record.content};this.revision=record.revision;this.loaded=true;this.notify();
  }
  edit(change:Partial<DraftContent>) {
    if(!this.loaded)throw new Error('Draft has not loaded');
    if(change.mode!==undefined&&change.mode!==this.content.mode){
      change={recipient:this.inactiveRecipient,...change};
      this.inactiveRecipient=this.content.recipient;
    }
    const previous=this.content;
    this.content={...previous,...change};
    if(!this.content.history_chat_id||(previous.history_chat_id!==this.content.history_chat_id&&!change.history_version))
      delete this.content.history_version;
    this.generation++;this.dirty=true;this.notify();
  }
  flush():Promise<boolean> {
    if(this.inFlight)return this.inFlight;
    if(!this.loaded||this.conflict)return Promise.resolve(false);
    this.inFlight=this.saveLoop().finally(()=>{this.inFlight=null;});
    return this.inFlight;
  }
  private async saveLoop() {
    this.error='';this.saving=true;this.notify();
    try {
      while(this.dirty) {
        const generation=this.generation;
        const result=await this.api.request<{revision:number}>('PUT',this.path,
          {owner_id:this.owner,revision:this.revision,content:{...this.content}});
        this.revision=result.revision;
        if(generation===this.generation)this.dirty=false;
      }
      return true;
    } catch(error) {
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
    this.inactiveRecipient='';
    this.content={...emptyDraft(),...this.remote.content};this.revision=this.remote.revision;
    this.remote=null;this.dirty=false;this.conflict=false;this.error='';this.generation++;this.notify();
  }
  async keepLocal() {
    if(!this.remote)throw new Error('Read saved draft before resolving');
    this.revision=this.remote.revision;this.remote=null;this.conflict=false;this.error='';
    this.dirty=true;return this.flush();
  }
}

/** Retains an idempotency key across ambiguous failures, including later retries. */
export class Submission {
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
