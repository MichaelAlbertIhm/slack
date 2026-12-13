import type {TabRoom} from './tab-room.ts';
import {GoalEntry} from './scores.ts';
import type {Correction} from './correction.ts';
import {ApiError} from './api.ts';
import type {Transport,State,Room,Message} from './api.ts';
import {Placement} from './placement.ts';
import {requestLimit,moderatorLimit} from './crew.ts';
import {earlierRange,mergeMessages,readRange} from './messages.ts';
import {containsImportedText,assignmentError,DraftSession,Submission} from './draft.ts';
import type {DraftContent} from './draft.ts';

type ExternalRoute={id:string;revision:number;role:string;account:string;model:string};
export type PublicReview=Readonly<{
  external?:ExternalRoute[];fileRevision?:number;room:string;owner:string;content:DraftContent;generation:number;client:string;retryId?:string
}>;

type RoomWire=Omit<Room,'tasks'>&{results_unchanged?:boolean;tasks:Array<Partial<Pick<Room['tasks'][number],'result'>>&Omit<Room['tasks'][number],'result'>>};
function unpackRoom(wire:RoomWire,previous?:Room):Room|null{
  const {results_unchanged,tasks,...rest}=wire;
  if(!results_unchanged){
    // Old servers and older test profiles can omit result for a task with no output.
    if(rest.result_digest&&tasks.some(t=>t.result===undefined))return null;
    return {...rest,tasks:tasks as Room['tasks']};
  }
  if(!previous?.result_digest||previous.result_digest!==rest.result_digest||
     previous.room.id!==rest.room.id||previous.tasks.length!==tasks.length)return null;
  const prior=new Map(previous.tasks.map(t=>[t.id,t.result]));
  const restored:Room['tasks']=[];
  for(const t of tasks){
    const result=prior.get(t.id);
    if(result===undefined||Object.hasOwn(t,'result'))return null;
    restored.push({...t,result});
    prior.delete(t.id);
  }
  return prior.size?null:{...rest,tasks:restored};
}

// One instance and transport per authenticated identity. Never retarget its owner.
export class Workspace {
  api:Transport;owner:string;notify:()=>void;
  state:State|null=null;room:Room|null=null;selected='';error='';busy=false;
  drafts=new Map<string,DraftSession>();
  readonly peers=new Map<string,import('./feedback.ts').PeerDesk>();
  readonly credits=new Map<string,import('./credit.ts').CreditDraft>();
  readonly goalEntries=new Map<string,GoalEntry>();
  get goalEntry(){
    if(!this.goalEntries.has(this.selected))this.goalEntries.set(this.selected,new GoalEntry(this.selected));
    return this.goalEntries.get(this.selected)!;
  }
  readonly placements=new Map<string,Placement>();
  get placement(){
    if(!this.selected)throw new Error('작업실을 선택하세요.');
    if(!this.placements.has(this.selected))this.placements.set(this.selected,new Placement(this,this.selected));
    return this.placements.get(this.selected)!;
  }
  creating:{name:string;client_id:string;id?:string}|null=null;
  submissions=new Map<string,{request:Submission;generation:number;sent:DraftContent;external?:ExternalRoute[];revision?:number}>();
  private navigation=0;
  private refreshRequest:Promise<void>|null=null;
  private sending=new Set<string>();
  isSending(room:string){return this.sending.has(room);}
  readonly corrections=new Map<string,Correction>();
  readonly closingFlows=new Map<string,'pending'|'unknown'|'accepted'>();
  readonly approvalAttempts=new Map<string,'sending'|'unknown'|'accepted'>();
  private readonly tab?:TabRoom;
  chooseRoom=false;
  restoreError='';
  private retryRoom='';
  constructor(api:Transport,owner:string,notify=()=>{},tab?:TabRoom){
    this.api=api;this.owner=owner;this.notify=notify;this.tab=tab;
  }
  async openInitial(retry=false){
    if(this.selected||this.busy||this.creating||!this.state)return;
    const rooms=this.state.rooms;
    const remembered=this.retryRoom||this.tab?.read();
    if(remembered&&!rooms.some(r=>r.id===remembered)){
      this.tab?.clear();this.chooseRoom=!!rooms.length;this.retryRoom='';this.restoreError='';this.notify();return;
    }
    if(!rooms.length){this.chooseRoom=false;return;}
    if(this.chooseRoom||this.restoreError&&!retry)return;
    const id=remembered||rooms[0].id;
    this.restoreError='';this.retryRoom='';
    try{await this.selectRoom(id);}
    catch(e){
      if(e instanceof ApiError&&(e.status===403||e.status===404)){
        this.tab?.clear();this.chooseRoom=true;this.notify();return;
      }
      if(!(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))){
        this.restoreError=e instanceof Error&&e.message?e.message:'작업실을 불러오지 못했습니다.';
        this.retryRoom=id;
        this.notify();
      }
      throw e;
    }
  }
  async logout(){
    if(!await this.flushAll())throw new Error('초안을 저장하지 못해 로그아웃을 멈췄습니다. 충돌 또는 연결 상태를 확인하세요.');
    await this.api.request('POST','/api/auth/logout');
    this.navigation++;this.tab?.close();
  }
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
  private windows=new Map<string,Message[]>();
  private loadingEarlier=new Set<string>();
  get olderPending(){return this.loadingEarlier.has(this.selected);}
  get hasEarlier(){return (this.room?.messages[0]?.seq??0)>1;}
  private forget(id:string){
    this.windows.delete(id);
    this.drafts.delete(id);this.placements.delete(id);this.goalEntries.delete(id);
    this.submissions.delete(id);
    for(const [key,desk] of this.peers)if(desk.room===id)this.peers.delete(key);
    for(const [key,draft] of this.credits)if(draft.target.room===id)this.credits.delete(key);
    if(this.selected===id){
      this.navigation++;this.selected='';this.room=null;this.notify();
    }
  }
  private handleReadError(error:unknown,id:string,nav:number):never{
    if(error instanceof ApiError){
      if(error.status===401||error.code==='account_changed'){
        this.windows.clear();this.drafts.clear();this.submissions.clear();this.approvalAttempts.clear();this.placements.clear();this.goalEntries.clear();this.credits.clear();this.peers.clear();this.creating=null;this.state=null;
        this.forget(this.selected);
      }else if(nav===this.navigation&&id&&(error.status===403||error.status===404)){
        if(this.selected===id){this.tab?.clear();this.chooseRoom=true;}
        this.forget(id);
      }
    }
    throw error;
  }
  private async snapshot(id:string,nav:number){
    const previous=this.windows.get(id);
    const path='/api/rooms/'+encodeURIComponent(id)+(previous?'?include_messages=false':'');
    const prior=previous&&this.selected===id&&this.room?.room.id===id?this.room:undefined;
    const digest=prior?.result_digest;
    const validate=digest&&/^[0-9a-f]{64}$/.test(digest);
    const wire=await this.api.request<RoomWire>('GET',path+(validate?'&known_results='+digest:''));
    if(wire.room.id!==id)throw new Error('작업실이 일치하지 않습니다.');
    let room=unpackRoom(wire,validate&&this.room===prior?prior:undefined);
    if(!room&&nav===this.navigation&&validate){
      room=unpackRoom(await this.api.request<RoomWire>('GET',path));
    }
    if(!room||room.room.id!==id)throw new Error('작업 결과를 다시 확인해 주세요.');
    if(room.latest_message_seq==null||nav!==this.navigation)return room;
    const latest=room.latest_message_seq;
    const after=previous?.at(-1)?.seq??0;
    if(previous&&after>latest){
      this.windows.delete(id);
      throw new Error('메시지 순서가 바뀌었습니다. 대화를 다시 열어 주세요.');
    }
    if(previous&&latest>after){
      room.messages=await readRange(this.api,id,after,latest,()=>nav===this.navigation);
    }
    return room;
  }
  private accept(room:Room){
    const id=room.room.id;
    if(room.latest_message_seq!=null){
      room.messages=mergeMessages(id,this.windows.get(id)??[],room.messages);
      if((room.messages.at(-1)?.seq??0)!==room.latest_message_seq)throw new Error('최신 메시지를 모두 읽지 못했습니다.');
      this.windows.set(id,room.messages);
    }
    this.room=room;
  }
  async loadEarlier(){
    const id=this.selected,nav=this.navigation;
    const range=earlierRange(this.room?.messages[0]?.seq??0);
    if(!range||!id||this.olderPending)return;
    const active=()=>this.selected===id&&nav===this.navigation;
    this.loadingEarlier.add(id);this.notify();
    try{
      const older=await readRange(this.api,id,range.after,range.through,active);
      if(!active()||!this.room)return;
      const messages=mergeMessages(id,this.room.messages,older);
      this.windows.set(id,messages);
      this.room={...this.room,messages};
    }catch(e){
      if(active())this.handleReadError(e,id,nav);
    }finally{
      this.loadingEarlier.delete(id);this.notify();
    }
  }
  private async readState(){
    const selected=this.selected,nav=this.navigation;
    try{
      const state=await this.api.request<State>('GET','/api/state');
      if(state.me.id!==this.owner)throw new ApiError(409,'로그인 계정이 바뀌었습니다.','account_changed');
      if(nav!==this.navigation)return;
      this.state=state;
      if(state.rooms){
        const memberships=new Set(state.rooms.map(r=>r.id));
        for(const id of this.windows.keys())if(!memberships.has(id))this.forget(id);
        if(selected&&!memberships.has(selected)){this.tab?.clear();this.chooseRoom=!!memberships.size;this.forget(selected);return;}
      }
      if(selected){
        const room=await this.snapshot(selected,nav);
        if(this.selected===selected&&nav===this.navigation)this.accept(room);
      }
      this.notify();
    }catch(e){
      const sessionError=e instanceof ApiError&&(e.status===401||e.code==='account_changed');
      if(sessionError||(this.selected===selected&&nav===this.navigation))this.handleReadError(e,selected,nav);
    }
  }
  async selectRoom(id:string,beforeSwitch?:(content:Readonly<DraftContent>)=>void){
    if(this.busy)return false;
    this.busy=true;this.notify();
    let nav=this.navigation;
    try{
      if(this.draft?.dirty&&!await this.draft.flush())return false;
      nav=++this.navigation;
      let draft=this.drafts.get(id);
      if(!draft){draft=new DraftSession(this.api,this.owner,id,()=>this.notify());this.drafts.set(id,draft);}
      const [room]=await Promise.all([this.snapshot(id,nav),draft.loaded?Promise.resolve():draft.load()]);
      if(nav!==this.navigation)return false;
      beforeSwitch?.(draft.content);
      this.accept(room);this.selected=id;this.error='';this.chooseRoom=false;this.restoreError='';this.retryRoom='';
      this.tab?.save(id);return true;
    }catch(e){return this.handleReadError(e,id,nav);}
    finally{this.busy=false;this.notify();}
  }
  async createRoom(name:string){
    if(this.busy)return false;
    name=name.trim();
    if(!name||name.length>80)throw new Error('작업실 이름을 확인하세요.');
    if(this.creating&&this.creating.name!==name)throw new Error('이전 작업실 생성 결과를 먼저 확인하세요.');
    this.busy=true;this.notify();
    try{
      if(this.draft?.dirty&&!await this.draft.flush())return false;
      const attempt=this.creating??={name,client_id:crypto.randomUUID()};
      if(!attempt.id){
        const result=await this.api.request<{id:string}>('POST','/api/rooms',{name,client_id:attempt.client_id});
        if(!result?.id)throw new Error('생성 결과를 확인할 수 없습니다.');
        attempt.id=result.id;
      }
      await this.refreshAfterWrite();
      if(!this.state?.rooms.some(r=>r.id===attempt.id))throw new Error('생성된 작업실이 목록에 없습니다. 다시 확인하세요.');
      // Hand off the navigation lock synchronously before notifying subscribers.
      this.busy=false;
      const opened=await this.selectRoom(attempt.id);
      if(opened)this.creating=null;
      return opened;
    }catch(e){
      if(e instanceof ApiError&&[400,401,403,404,409,422].includes(e.status))this.creating=null;
      throw e;
    }finally{this.busy=false;this.notify();}
  }
  async flushAll(){
    for(const draft of this.drafts.values())if(draft.dirty&&!await draft.flush())return false;
    return true;
  }
  // Older desktop drafts embedded a transcript in the shared message body.
  // Review the actual outgoing text, including an immutable retry after edits.
  private reviews=new WeakSet<PublicReview>();
  externalRoutes(content:DraftContent){
    const result:ExternalRoute[]=[];
    if(content.mode)for(const [id,role] of [[content.recipient,'담당'],[content.reviewer,'검토'],[content.moderator,'모더레이션']]){
      const worker=id&&this.room?.members.find(m=>m.kind==='agent'&&m.profile.id===id)?.profile;
      if(!worker||worker.owner_id!==this.owner||!['anthropic','gemini'].includes(worker.binding?.api_kind??''))continue;
      const api=this.state?.local_connections?.find(c=>c.id===worker.binding.connection_id);
      const service=worker.binding.api_kind==='gemini'?'Gemini API':'Claude API';
      const account=api&&api.name!==service?service+' · '+api.name:service;
      result.push({id,role,revision:worker.revision,account,model:(role==='담당'&&content.run_model?.model)||worker.binding.model||''});
    }
    return result;
  }
  reviewPublic(retryId?:string):PublicReview|undefined{
    const draft=this.draft,room=this.selected;
    const previous=retryId?this.submissions.get(room):undefined;
    if(!draft||!room||this.room?.room.id!==room)return;
    if(retryId&&previous?.request.pending?.body.client_id!==retryId)return;
    const content=previous?.sent??draft.content;
    const files=!!(content.mode&&content.files?.length);
    const external=previous?.external??this.externalRoutes(content);
    if(!external.length&&!containsImportedText(content.text)&&!files&&!(content.mode&&content.run_model?.target_id))return;
    const fileRevision=files?(previous?Number(previous.request.pending?.body.file_agent_revision):
      this.room.members.find(m=>m.kind==='agent'&&m.profile.id===content.recipient)?.profile.revision):undefined;
    const review={fileRevision,external,room,owner:this.owner,generation:draft.generation,content,client:retryId??crypto.randomUUID(),retryId};
    this.reviews.add(review);
    return review;
  }
  async submit(retryId?:string,checkOnly=false,review?:PublicReview){
    const selected=this.selected;
    if(this.sending.has(selected))throw new Error('요청을 전송하고 있습니다.');
    const current=retryId?this.submissions.get(selected)?.sent:this.draft?.content;
    if(!checkOnly&&(review||current&&this.externalRoutes(current).length||current?.mode&&(current.files?.length||current.run_model?.target_id)||containsImportedText(current?.text??''))){
      if(!review||!this.reviews.delete(review)||review.content!==current||review.room!==selected||
         review.owner!==this.owner||review.retryId!==retryId||this.draft?.generation!==review.generation)
        throw new Error('본문과 첨부의 공개 범위를 다시 확인하세요.');
      if(!retryId&&current&&JSON.stringify(review.external)!==JSON.stringify(this.externalRoutes(current)))
        throw new Error('외부 연결이 변경되었습니다. 다시 확인하세요.');
      if(!retryId&&current?.mode&&current.files?.length&&(!review.fileRevision||
         review.fileRevision!==this.room?.members.find(m=>m.kind==='agent'&&m.profile.id===current.recipient)?.profile.revision))
        throw new Error('담당자 연결이 변경됐습니다. 첨부 대상을 다시 확인하세요.');
    }
    this.sending.add(selected);
    try{return await this.performSubmit(retryId,checkOnly,review?.client,review?.fileRevision,review?.external);}finally{this.sending.delete(selected);this.notify();}
  }
  private async performSubmit(retryId?:string,checkOnly=false,client?:string,fileRevision?:number,external?:ExternalRoute[]){
    const room=this.selected;const draft=this.draft;
    if(!draft?.loaded||!room)throw new Error('대화를 먼저 선택하세요.');
    let submission=this.submissions.get(room);
    if(submission||retryId!==undefined||checkOnly){
      if(!retryId||submission?.request.pending?.body.client_id!==retryId)
        throw new Error('이전 전송 내용을 먼저 확인하세요.');
    }else{
      const c=draft.content,generation=draft.generation,nav=this.navigation;
      if(!c.text.trim())throw new Error('요청 내용을 입력하세요.');
      if(!await draft.flush())throw new Error(draft.error||'초안을 먼저 저장해 주세요.');
      if(this.draft!==draft||this.navigation!==nav||this.room?.room.id!==room||draft.generation!==generation)
        throw new Error('저장 중 대화나 초안이 바뀌어 보내지 않았습니다. 다시 확인하세요.');
      const issue=assignmentError(c,this.room.members.filter(m=>m.kind==='agent').map(m=>m.profile.id));
      if(issue)throw new Error(issue);
      if(c.mode)for(const member of this.room.members){
        if(member.kind!=='agent'||![c.recipient,c.reviewer,c.moderator].includes(member.profile.id))continue;
        const limit=member.profile.id===c.moderator?moderatorLimit(member,this.owner):requestLimit(member,this.owner);
        if(limit)throw new Error(member.profile.name+' · '+limit);
      }
      if(c.mode&&c.history_chat_id&&!c.history_version)
        throw new ApiError(409,'보낼 첨부를 다시 확인하세요.','history_changed');
      const body=c.mode?{text:c.text,...(external?.length?{external_revisions:Object.fromEntries(external.map(r=>[r.id,r.revision]))}:{}),...(c.files?.length?{file_ids:c.files.map(f=>f.id),file_agent_revision:fileRevision}:{}),...(c.run_model?{run_model:c.run_model}:{}),...(c.run_model?.target_id?{confirm_thread_change:true}:{}),agent_id:c.recipient,reviewer_id:c.reviewer,moderator_id:c.moderator,
        source_message_id:c.source_message,source_task_id:c.source_task,history_chat_id:c.history_chat_id,
        ...(c.history_chat_id?{history_version:c.history_version}:{})}:
        {body:c.text,target_kind:c.recipient?'agent':'all',target_id:c.recipient};
      const revision=draft.atomicSend&&draft.revision>0?draft.revision:undefined;
      const request=new Submission();
      request.begin('POST',`/api/rooms/${room}/${c.mode?'collaborations':'messages'}`,revision?{...body,draft_revision:revision}:body,client??crypto.randomUUID());
      submission={request,generation,sent:c,revision,external};this.submissions.set(room,submission);
    }
    const release=submission.revision?draft.holdSaves():undefined;
    try{
      const request=submission.request;
      const check=async()=>{
        const lookup=request.confirm(this.api,room,this.owner);
        this.notify();
        try{return await lookup;}
        catch(e){
          if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))throw e;
          return false;
        }
      };
      if(checkOnly){
        if(!await check())throw new Error('접수 확인 불가 · 재전송하지 않았습니다.');
      }else{
        try{await request.send(this.api);}
        catch(error){
          if(error instanceof ApiError&&error.code==='draft_changed'){
            draft.conflict=true;
            draft.error=error.message;
          }
          if(!request.pending||this.submissions.get(room)!==submission||!await check())throw error;
        }
      }
      // Consume exactly the sent references independently of later typing.
      if(this.drafts.get(room)===draft)
        draft.consumed(submission.revision,submission.sent,submission.generation);
    }finally{
      release?.();
      if(!submission.request.pending&&this.submissions.get(room)===submission)this.submissions.delete(room);
      this.notify();
    }
    if(this.drafts.get(room)===draft&&draft.dirty)await draft.flush();
    await this.refreshAfterWrite();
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
