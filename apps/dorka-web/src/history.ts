import type {Workspace} from './workspace.ts';
import type {HistoryChat,Candidate,Project} from './api.ts';

export type ChatSummary={id:string;tag?:string;title:string;provider:string;latest_text?:string};
export type ChatMatch=ChatSummary & {project_id:string;project_room_id?:string;project_name:string};
type LibraryPage={projects:Project[];total:number;matches?:ChatMatch[];match_total?:number};
export type HistoryJob={id:string;scan_id?:string|null;kind:string;status:string;progress:number;result:{candidate_id?:string;omitted_messages?:number;message?:string;candidates?:Candidate[];hidden_total?:number;limited?:boolean;messages?:{role:string;text:string}[];preview_omitted?:number;imported?:{id:string;candidate_id?:string}[];failures?:{id:string;message:string}[]}};

/** Public, owner-scoped history only. Job receipts survive closing the panel. */
export class HistoryBrowser {
  workspace:Workspace;
  constructor(workspace:Workspace){
    this.workspace=workspace;
    try{this.latest=localStorage.getItem(this.preference)==='1';}catch{/* Sandboxed preview. */}
  }
  private get preference(){return 'dorka.history.latest.'+this.workspace.owner;}
  latest=false;
  hidden=false;
  hiddenTotal=0;
  private get snippets(){return this.latest?'&include_latest=true':'';}
  projects:Project[]=[];projectTotal=0;projectQuery='';projectId='';
  matches:ChatMatch[]=[];matchTotal=0;
  chats:ChatSummary[]=[];chatTotal=0;chatQuery='';chat:HistoryChat|null=null;
  candidates:Candidate[]=[];selected=new Set<string>();job:HistoryJob|null=null;
  scanLimited=false;
  invalidCandidates=new Set<string>();
  get staleSelection(){return [...this.selected].some(id=>this.invalidCandidates.has(id));}
  private scanId='';
  private jobRead=0;
  private completedImport='';
  private chatRead=0;
  private libraryRead=0;
  private projectRead=0;
  resetView(){
    ++this.libraryRead;
    ++this.projectRead;
    ++this.chatRead;
    this.projects=[];this.projectTotal=0;this.projectQuery='';
    this.matches=[];this.matchTotal=0;this.projectId='';
    this.chats=[];this.chatTotal=0;this.chatQuery='';this.chat=null;
  }
  async projectsPage(query='',more=false){
    const generation=++this.libraryRead;
    const offset=more?this.projects.length:0;
    const params=new URLSearchParams({q:query,offset:String(offset)});
    if(query&&!more){params.set('search_chats','true');params.set('room_links','true');}
    const data=await this.workspace.api.request<LibraryPage>('GET','/api/history/projects?'+params+this.snippets);
    if(generation!==this.libraryRead)return;
    if(!more){
      this.matches=data.matches??[];this.matchTotal=data.match_total??0;
      ++this.chatRead;++this.projectRead;
      this.projectId='';this.chat=null;this.chats=[];this.chatTotal=0;this.chatQuery='';
    }
    this.projectQuery=query;this.projects=more?[...this.projects,...data.projects]:data.projects;this.projectTotal=data.total;
  }
  async moreMatches(reload=false){
    if(!this.projectQuery||(!reload&&this.matches.length>=this.matchTotal))return;
    const generation=++this.libraryRead;
    const params=new URLSearchParams({q:this.projectQuery,search_chats:'true',room_links:'true',chat_offset:String(reload?0:this.matches.length)});
    const data=await this.workspace.api.request<LibraryPage>('GET','/api/history/projects?'+params+this.snippets);
    if(generation!==this.libraryRead)return;
    if(reload)this.matches=[];
    this.matches.push(...(data.matches??[]));this.matchTotal=data.match_total??this.matches.length;
  }
  async project(id:string,more=false,query=more?this.chatQuery:''){
    const generation=++this.projectRead;
    const params=new URLSearchParams({offset:String(more?this.chats.length:0)});
    if(query)params.set('q',query);
    const data=await this.workspace.api.request<{chats:ChatSummary[];total:number}>('GET',`/api/history/projects/${id}?${params}`+this.snippets);
    if(generation!==this.projectRead)return;
    this.projectId=id;this.chatQuery=query;
    this.chats=more?[...this.chats,...data.chats]:data.chats;this.chatTotal=data.total;
    if(!more){this.chatRead++;this.chat=null;}
  }
  async read(id:string,more=false){
    const generation=++this.chatRead;
    const old=more&&this.chat?.id===id?this.chat:null;
    const data=await this.workspace.api.request<HistoryChat>('GET',`/api/history/chats/${id}?offset=${old?.body.messages.length??0}`);
    if(generation!==this.chatRead)return;
    if((old&&old.imported!==data.imported)||data.id!==id||data.offset!==(old?.body.messages.length??0))
      throw new Error('대화가 변경되었습니다. 기록을 다시 열어 주세요.');
    this.chat=old?{...data,body:{...data.body,messages:[...old.body.messages,...data.body.messages]}}:data;
  }
  choose(id:string,checked:boolean){
    if(!this.hidden&&checked&&this.invalidCandidates.has(id))throw new Error('원본이 바뀌었거나 읽을 수 없습니다. PC 기록을 다시 찾으세요.');
    if(checked&&this.selected.size>=30)throw new Error('한 번에 대화 30개까지 선택할 수 있습니다.');
    if(checked)this.selected.add(id);else this.selected.delete(id);
  }
  async recover(loadLatest=true){
    await this.workspace.refresh();
    const job=this.workspace.state?.history.job;
    if(job)await this.poll(job.id,true,loadLatest);
  }
  async toggleLatest(view:'import'|'projects'|'chats'){
    this.latest=!this.latest;
    try{localStorage.setItem(this.preference,this.latest?'1':'0');}catch{/* This view still works without storage. */}
    if(!this.latest)return;
    if(view==='import')await this.poll(undefined,true);
    if(view==='projects')await this.projectsPage(this.projectQuery);
    if(view==='chats'){
      const id=this.projectId, query=this.chatQuery;
      await this.project(id,false,query);
      if(this.matches.length)await this.moreMatches(true);
    }
  }
  async showHidden(hidden:boolean){
    if(this.selected.size)throw new Error('선택을 해제한 후 목록을 전환하세요.');
    const previous=this.hidden;
    this.hidden=hidden;
    try{await this.poll(undefined,true);}catch(e){this.hidden=previous;throw e;}
  }
  async changeVisibility(){
    const ids=[...this.selected], hidden=!this.hidden;
    if(!this.scanId||!ids.length||ids.some(id=>!this.candidates.some(c=>c.id===id)))
      throw new Error('PC 기록을 다시 확인하세요.');
    await this.workspace.api.request('POST','/api/history/candidates/visibility',
      {scan_id:this.scanId,candidate_ids:ids,hidden});
    this.selected.clear();
    this.candidates=this.candidates.filter(c=>!ids.includes(c.id));
    this.hiddenTotal=Math.max(0,this.hiddenTotal+(hidden?ids.length:-ids.length));
    if(!this.hiddenTotal)this.hidden=false;
    await this.poll(undefined,true);
  }
  async deleteCopy(chat:HistoryChat){
    if(this.chat!==chat||chat.imported==null)throw new Error('대화를 다시 열고 삭제하세요.');
    const w=this.workspace;
    if([...w.drafts.values()].some(d=>d.content.history_chat_id===chat.id))
      throw new Error('먼저 작성창에서 이 대화의 참조를 해제하세요.');
    await w.api.request('DELETE','/api/history/chats/'+encodeURIComponent(chat.id)+'?imported='+encodeURIComponent(chat.imported));
    if(this.chat!==chat)return;
    ++this.chatRead;
    this.chat=null;
    this.chats=this.chats.filter(c=>c.id!==chat.id);
    this.matches=this.matches.filter(c=>c.id!==chat.id);
    if(this.job?.result.imported)this.job.result.imported=this.job.result.imported.filter(r=>r.id!==chat.id);
  }
  async start(kind:'scan'|'preview'|'import',id=''){
    if(this.hidden&&kind!=='scan')throw new Error('숨긴 대화를 먼저 복원하세요.');
    if(this.job?.status==='running')throw new Error('진행 중인 작업을 완료하거나 중단하세요.');
    if(kind==='import'&&this.staleSelection)throw new Error('선택한 대화의 원본을 다시 확인하세요. PC 기록을 다시 찾거나 해당 대화를 선택 해제하세요.');
    const path=kind==='preview'?`/api/history/candidates/${id}/preview`:`/api/history/${kind}`;
    const body=kind==='scan'?{provider:'all'}:kind==='import'?{candidate_ids:[...this.selected]}:undefined;
    try{
      const receipt=await this.workspace.api.request<{id:string}>('POST',path,body);
      if(kind==='scan'){this.hidden=false;this.hiddenTotal=0;this.selected.clear();this.candidates=[];this.scanLimited=false;this.scanId='';}
      await this.poll(receipt.id);
    }catch(error){
      // Never automatically repeat an uncertain scan/import. Inspect its durable job first.
      await this.recover().catch(()=>{});throw error;
    }
  }
  async poll(id=this.job?.id,reloadScan=false,loadLatest=true){
    if(!id)return;
    const generation=++this.jobRead;
    const read=(jid:string)=>this.workspace.api.request<HistoryJob>('GET',`/api/history/jobs/${encodeURIComponent(jid)}?limit=500`+
      (loadLatest?this.snippets:'')+(this.hidden?'&hidden=true':''));
    const job=await read(id);
    if(generation!==this.jobRead)return;
    // Reload the last scan only when its identity changes, never by starting another scan.
    const scan=job.kind==='scan'?job:job.scan_id&&(reloadScan||job.scan_id!==this.scanId)?await read(job.scan_id):null;
    if(generation!==this.jobRead)return;
    this.job=job;
    if(scan?.kind==='scan'){
      if(this.scanId!==scan.id){this.selected.clear();this.invalidCandidates.clear();}
      this.scanId=scan.id;
      this.scanLimited=!!scan.result.limited;
      this.candidates=scan.result.candidates??[];
      this.hiddenTotal=scan.result.hidden_total??0;
      for(const id of this.selected)if(!this.candidates.some(c=>c.id===id))this.selected.delete(id);
    }
    if(job.kind==='import'&&job.status!=='running'&&job.id!==this.completedImport){
      for(const failure of job.result.failures??[])this.invalidCandidates.add(failure.id);
      const receipts=job.result.imported??[];
      for(const receipt of receipts)if(receipt.candidate_id)this.selected.delete(receipt.candidate_id);
      if(job.status==='completed'&&(!receipts.length||receipts.some(r=>!r.candidate_id))){
        // Earlier hosts only identify the failed candidates.
        const failed=new Set(job.result.failures?.map(f=>f.id));
        for(const id of this.selected)if(!failed.has(id))this.selected.delete(id);
      }
      // An import may finish while a different transcript is open.
      await this.workspace.refreshAfterWrite();
      this.completedImport=job.id;
    }
  }
  async cancel(){
    if(!this.job)return;
    await this.workspace.api.request('POST',`/api/history/jobs/${this.job.id}/cancel`);await this.poll();
  }
  async reconfirm(id:string){
    const chat=this.chat,w=this.workspace,draft=w.draft;
    if(!chat?.history_version||!draft||draft.content.history_chat_id!==id||chat.id!==id||
       chat.room_id!==draft.room||w.selected!==draft.room||w.submissions.has(draft.room))
      throw new Error('대상 작업실 또는 첨부가 달라졌습니다. 초안을 확인하세요.');
    draft.edit({history_version:chat.history_version});
    if(!await draft.flush())throw new Error(draft.error||'참조를 저장하지 못했습니다.');
  }
  async prepare(){
    const chat=this.chat;if(!chat)throw new Error('참조할 대화를 먼저 선택하세요.');
    if(!chat.history_version)throw new Error('서버를 업데이트한 뒤 과거 대화를 첨부하세요.');
    const w=this.workspace;
    if(w.submissions.has(chat.room_id))throw new Error('이 작업실에서 결과가 확인되지 않은 요청을 먼저 재시도하세요.');
    const switched=await w.selectRoom(chat.room_id,c=>{
      if(c.source_message||c.source_task||(c.history_chat_id&&c.history_chat_id!==chat.id))
        throw new Error('이 작업실의 초안에 다른 참조가 있습니다. 작성창에서 참조를 해제한 뒤 다시 선택하세요.');
    });
    if(!switched)throw new Error('기존 초안을 저장한 후 다시 시도하세요.');
    const draft=w.draft!;
    draft.edit({history_chat_id:chat.id,history_version:chat.history_version,mode:true});
    if(!await draft.flush())throw new Error(draft.error||'참조를 저장하지 못했습니다.');
  }
}
