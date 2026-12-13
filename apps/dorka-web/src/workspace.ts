import {ApiError} from './api.ts';
import type {Transport,State,Room} from './api.ts';
import {DraftSession,Submission} from './draft.ts';
import type {DraftContent} from './draft.ts';

// One instance and transport per authenticated identity. Never retarget its owner.
export class Workspace {
  api:Transport;owner:string;notify:()=>void;
  state:State|null=null;room:Room|null=null;selected='';error='';busy=false;
  drafts=new Map<string,DraftSession>();
  submissions=new Map<string,{request:Submission;generation:number}>();
  private navigation=0;
  private refreshRequest:Promise<void>|null=null;
  private sending=new Set<string>();
  readonly approvalAttempts=new Map<string,'sending'|'unknown'|'accepted'>();
  constructor(api:Transport,owner:string,notify=()=>{}){this.api=api;this.owner=owner;this.notify=notify;}
  get draft(){return this.drafts.get(this.selected);}
  async refresh(){
    if(this.refreshRequest)return this.refreshRequest;
    this.refreshRequest=this.readState().finally(()=>{this.refreshRequest=null;});
    return this.refreshRequest;
  }
  async refreshAfterWrite(){
    // A poll that started before the mutation may still be reading the old room.
    if(this.refreshRequest)await this.refreshRequest.catch(()=>{});
    await this.refresh();
  }
  async decideApproval(id:string,decision:'approve'|'deny'){
    const room=this.room;
    const item=room?.approvals.find(a=>a.id===id);
    if(!room||!item||room.room.id!==this.selected||this.approvalAttempts.has(id)||
      !room.tasks.some(t=>t.id===item.task_id&&t.state==='running')||
      (item.expires!=null&&room.server_time!=null&&item.expires<=room.server_time))
      throw new Error('현재 검토할 수 없는 요청입니다.');
    this.approvalAttempts.set(id,'sending');
    try{
      await this.api.request('POST','/api/approvals/'+encodeURIComponent(id),{decision});
      this.approvalAttempts.set(id,'accepted');
      await this.refreshAfterWrite();
      if(this.room?.room.id===room.room.id&&!this.room.approvals.some(a=>a.id===id))this.approvalAttempts.delete(id);
    }catch(e){
      if(this.approvalAttempts.get(id)==='sending')this.approvalAttempts.set(id,'unknown');
      throw e;
    }finally{this.notify();}
  }
  async inspectApproval(id:string){
    const roomId=this.selected;
    if(this.approvalAttempts.get(id)==='sending')throw new Error('결정을 처리하고 있습니다.');
    await this.refreshAfterWrite();
    if(!roomId||this.selected!==roomId||this.room?.room.id!==roomId)throw new Error('작업실이 변경되었습니다.');
    const pending=this.room.approvals.some(a=>a.id===id);
    const accepted=this.approvalAttempts.get(id)==='accepted';
    if(!pending||!accepted)this.approvalAttempts.delete(id);
    this.notify();
    return {pending,accepted};
  }
  private async readState(){
    const state=await this.api.request<State>('GET','/api/state');
    if(state.me.id!==this.owner)throw new ApiError(409,'로그인 계정이 바뀌었습니다.','account_changed');
    this.state=state;
    const selected=this.selected;const nav=this.navigation;
    if(selected){
      const room=await this.api.request<Room>('GET',`/api/rooms/${selected}`);
      if(this.selected===selected&&this.navigation===nav)this.room=room;
    }
    this.notify();
  }
  async selectRoom(id:string,beforeSwitch?:(content:Readonly<DraftContent>)=>void){
    if(this.busy)return false;
    this.busy=true;this.notify();
    try{
      if(this.draft?.dirty&&!await this.draft.flush())return false;
      const nav=++this.navigation;
      let draft=this.drafts.get(id);
      if(!draft){draft=new DraftSession(this.api,this.owner,id,()=>this.notify());this.drafts.set(id,draft);}
      const [room]=await Promise.all([this.api.request<Room>('GET',`/api/rooms/${id}`),draft.loaded?Promise.resolve():draft.load()]);
      if(nav!==this.navigation)return false;
      beforeSwitch?.(draft.content);
      this.selected=id;this.room=room;this.error='';return true;
    }finally{this.busy=false;this.notify();}
  }
  async createRoom(name:string){
    if(this.busy)return false;
    this.busy=true;this.notify();let id='';
    try{
      if(this.draft?.dirty&&!await this.draft.flush())return false;
      id=(await this.api.request<{id:string}>('POST','/api/rooms',{name})).id;
      await this.refresh();
    }finally{this.busy=false;this.notify();}
    return this.selectRoom(id);
  }
  async flushAll(){
    for(const draft of this.drafts.values())if(draft.dirty&&!await draft.flush())return false;
    return true;
  }
  async submit(){
    const selected=this.selected;
    if(this.sending.has(selected))throw new Error('요청을 전송하고 있습니다.');
    this.sending.add(selected);
    try{return await this.performSubmit();}finally{this.sending.delete(selected);}
  }
  private async performSubmit(){
    const room=this.selected;const draft=this.draft;
    if(!draft?.loaded||!room)throw new Error('대화를 먼저 선택하세요.');
    let submission=this.submissions.get(room);
    if(!submission){
      if(!draft.content.text.trim())throw new Error('요청 내용을 입력하세요.');
      if(!await draft.flush())throw new Error(draft.error||'초안을 먼저 저장해 주세요.');
      const c=draft.content;
      if(c.mode&&!c.recipient)throw new Error('담당자를 선택하세요.');
      const body=c.mode?{text:c.text,agent_id:c.recipient,reviewer_id:c.reviewer,moderator_id:c.moderator,
        source_message_id:c.source_message,source_task_id:c.source_task,history_chat_id:c.history_chat_id}:
        {body:c.text,target_kind:c.recipient?'agent':'all',target_id:c.recipient};
      const request=new Submission();
      request.begin('POST',`/api/rooms/${room}/${c.mode?'collaborations':'messages'}`,body,crypto.randomUUID());
      submission={request,generation:draft.generation};this.submissions.set(room,submission);
    }
    try{
      await submission.request.send(this.api);
      // A late receipt may clear only the exact draft that was sent, never later edits.
      if(draft.generation===submission.generation){
        draft.edit({text:'',selection_start:0,selection_end:0,reversed:false,scroll:0,source_message:'',source_task:'',history_chat_id:''});
        await draft.flush();
      }
    }finally{
      if(!submission.request.pending)this.submissions.delete(room);
      this.notify();
    }
    await this.refresh();
  }
}

// Native drafts store UTF-8 byte offsets; textarea selections use UTF-16 code units.
export function selectionFromInput(input:HTMLTextAreaElement):Partial<DraftContent>{
  const encode=new TextEncoder();
  return {text:input.value,selection_start:encode.encode(input.value.slice(0,input.selectionStart)).length,
    selection_end:encode.encode(input.value.slice(0,input.selectionEnd)).length,
    reversed:input.selectionDirection==='backward',scroll:input.scrollTop};
}
export function restoreSelection(input:HTMLTextAreaElement,content:DraftContent){
  const bytes=new TextEncoder().encode(content.text),decode=new TextDecoder();
  input.setSelectionRange(decode.decode(bytes.slice(0,content.selection_start)).length,
    decode.decode(bytes.slice(0,content.selection_end)).length,content.reversed?'backward':'forward');
  input.scrollTop=content.scroll;
}
