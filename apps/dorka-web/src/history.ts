import type {Workspace} from './workspace.ts';
import type {HistoryChat,Candidate,Project} from './api.ts';

export type ChatSummary={id:string;title:string;provider:string};
export type HistoryJob={id:string;kind:string;status:string;progress:number;result:{message?:string;candidates?:Candidate[];limited?:boolean;messages?:{role:string;text:string}[];preview_omitted?:number;imported?:{id:string}[];failures?:{id:string;message:string}[]}};

/** Public, owner-scoped history only. Job receipts survive closing the panel. */
export class HistoryBrowser {
  workspace:Workspace;
  constructor(workspace:Workspace){this.workspace=workspace;}
  projects:Project[]=[];projectTotal=0;projectQuery='';projectId='';
  chats:ChatSummary[]=[];chatTotal=0;chat:HistoryChat|null=null;
  candidates:Candidate[]=[];selected=new Set<string>();job:HistoryJob|null=null;
  private chatRead=0;
  async projectsPage(query='',more=false){
    const offset=more?this.projects.length:0;
    const data=await this.workspace.api.request<{projects:Project[];total:number}>('GET',`/api/history/projects?q=${encodeURIComponent(query)}&offset=${offset}`);
    this.projectQuery=query;this.projects=more?[...this.projects,...data.projects]:data.projects;this.projectTotal=data.total;
  }
  async project(id:string,more=false){
    const offset=more?this.chats.length:0;
    const data=await this.workspace.api.request<{chats:ChatSummary[];total:number}>('GET',`/api/history/projects/${id}?offset=${offset}`);
    this.projectId=id;this.chats=more?[...this.chats,...data.chats]:data.chats;this.chatTotal=data.total;
    if(!more){this.chatRead++;this.chat=null;}
  }
  async read(id:string,more=false){
    const generation=++this.chatRead;
    const old=more&&this.chat?.id===id?this.chat:null;
    const data=await this.workspace.api.request<HistoryChat>('GET',`/api/history/chats/${id}?offset=${old?.body.messages.length??0}`);
    if(generation!==this.chatRead)return;
    this.chat=old?{...data,body:{...data.body,messages:[...old.body.messages,...data.body.messages]}}:data;
  }
  choose(id:string,checked:boolean){
    if(checked&&this.selected.size>=30)throw new Error('한 번에 대화 30개까지 가져올 수 있습니다.');
    if(checked)this.selected.add(id);else this.selected.delete(id);
  }
  async recover(){
    await this.workspace.refresh();
    const job=this.workspace.state?.history.job;
    if(job)await this.poll(job.id);
  }
  async start(kind:'scan'|'preview'|'import',id=''){
    if(this.job?.status==='running')throw new Error('진행 중인 작업을 완료하거나 중단하세요.');
    const path=kind==='preview'?`/api/history/candidates/${id}/preview`:`/api/history/${kind}`;
    const body=kind==='scan'?{provider:'all'}:kind==='import'?{candidate_ids:[...this.selected]}:undefined;
    try{
      const receipt=await this.workspace.api.request<{id:string}>('POST',path,body);
      if(kind==='scan'){this.selected.clear();this.candidates=[];}
      await this.poll(receipt.id);
    }catch(error){
      // Never automatically repeat an uncertain scan/import. Inspect its durable job first.
      await this.recover().catch(()=>{});throw error;
    }
  }
  async poll(id=this.job?.id){
    if(!id)return;
    const job=await this.workspace.api.request<HistoryJob>('GET',`/api/history/jobs/${id}?limit=500`);
    this.job=job;
    if(job.kind==='scan')this.candidates=job.result.candidates??[];
    if(job.kind==='import'&&job.status!=='running'){
      await this.projectsPage();await this.workspace.refresh();
    }
  }
  async cancel(){
    if(!this.job)return;
    await this.workspace.api.request('POST',`/api/history/jobs/${this.job.id}/cancel`);await this.poll();
  }
  async prepare(){
    const chat=this.chat;if(!chat)throw new Error('참조할 대화를 먼저 선택하세요.');
    const w=this.workspace;
    if(w.submissions.has(chat.room_id))throw new Error('이 작업실에서 결과가 확인되지 않은 요청을 먼저 재시도하세요.');
    if(!await w.selectRoom(chat.room_id))throw new Error('기존 초안을 저장한 후 다시 시도하세요.');
    const draft=w.draft!;const c=draft.content;
    if(c.source_message||c.source_task||(c.history_chat_id&&c.history_chat_id!==chat.id))
      throw new Error('이 작업실의 초안에 다른 참조가 있습니다. 작성창에서 참조를 해제한 뒤 다시 선택하세요.');
    draft.edit({history_chat_id:chat.id,mode:true});
    if(!await draft.flush())throw new Error(draft.error||'참조를 저장하지 못했습니다.');
  }
}
