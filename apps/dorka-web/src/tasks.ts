import type {Task,Transport,TaskHit} from './api.ts';

export type TaskPage={room_id:string;owner_id:string;tasks:Task[];query:string;state:string;before:string;next_cursor:string;has_more:boolean};
export type Change={path:string;original_path:string|null;status:string;staged:boolean;unstaged:boolean};
type ReviewScope={task_id:string;read_only:true;attribution:"current_worktree"};
export type Changes=ReviewScope & {root:string;cwd:string;files:Change[];truncated:boolean};
export type Diff=ReviewScope & {path:string;diff:string;binary:boolean;truncated:boolean;staged:boolean};

export class TaskArchive {
  api:Transport;owner:string;room:string;notify:()=>void;
  hits=new Map<string,TaskHit>();
  page:TaskPage|null=null;selected:Task|null=null;changes:Changes|null=null;diff:Diff|null=null;
  cursors:string[]=[];busy=false;private pageEpoch=0;private detailEpoch=0;private diffEpoch=0;private listEpoch=0;private refreshEpoch=0;
  constructor(api:Transport,owner:string,room:string,notify=()=>{}){this.api=api;this.owner=owner;this.room=room;this.notify=notify;}
  async load(query='',state='',before=''){
    const epoch=++this.pageEpoch;
    const path='/api/rooms/'+this.room+'/tasks';
    const page=query?await this.api.request<TaskPage>('POST',path+'/search',{q:query,state,before,limit:40}):
      await this.api.request<TaskPage>('GET',path+'?'+new URLSearchParams({state,before,limit:'40'}));
    if(epoch!==this.pageEpoch||page.room_id!==this.room||page.owner_id!==this.owner)return;
    this.hits.clear();
    if(query)for(const t of page.tasks)if(t.search_hit)this.hits.set(t.id,t.search_hit);
    if(!before)this.cursors=[];
    else {const index=this.cursors.indexOf(before);if(index>=0)this.cursors.length=index;}
    this.cursors.push(before);this.page=page;this.notify();
  }
  async next(){if(this.page?.has_more)await this.load(this.page.query,this.page.state,this.page.next_cursor);}
  async previous(){if(this.page&&this.cursors.length>1)await this.load(this.page.query,this.page.state,this.cursors[this.cursors.length-2]);}
  async select(id:string){
    const epoch=++this.detailEpoch;this.resetReview();this.selected=null;this.notify();
    const task=await this.api.request<Task>('GET',`/api/tasks/${id}`);
    if(epoch===this.detailEpoch&&task.id===id&&task.room_id===this.room){this.selected=task;this.notify();}
  }
  async refresh(){
    const id=this.selected?.id,epoch=this.detailEpoch,refresh=++this.refreshEpoch;if(!id)return;
    const task=await this.api.request<Task>('GET',`/api/tasks/${id}`);
    if(epoch===this.detailEpoch&&refresh===this.refreshEpoch&&this.selected?.id===id&&task.id===id&&task.room_id===this.room){
      if(!task.can_inspect_changes)this.resetReview();
      this.selected=task;
      const {history_attachment:privateReference,input_route,file_kinds,...row}=task;
      if(this.page)this.page.tasks=this.page.tasks.map(t=>t.id===id?row:t);
      this.notify();
    }
  }
  sync(tasks:Task[]){
    // The workspace already polls active tasks. Ignore older snapshots and other rooms.
    const map=new Map(tasks.filter(t=>t.room_id===this.room).map(t=>[t.id,t]));
    const current=(previous:Task)=>{
      const latest=map.get(previous.id);
      if(!latest||(latest.updated??0)<(previous.updated??0))return previous;
      return previous.stopped_flow_id||previous.corrects_flow_id||previous.original_request||previous.history_attachment||previous.input_route||previous.file_kinds?
        {...latest,input_route:previous.input_route,file_kinds:previous.file_kinds,history_attachment:previous.history_attachment,original_request:previous.original_request,stopped_flow_id:previous.stopped_flow_id,corrects_flow_id:previous.corrects_flow_id}:latest;
    };
    if(this.selected){
      const next=current(this.selected);
      if(next!==this.selected){++this.refreshEpoch;if(!next.can_inspect_changes)this.resetReview();this.selected=next;}
    }
    if(this.page)this.page.tasks=this.page.tasks.map(current);
  }
  async act(action:'recover'|'stop',expectedState?:string){
    const task=this.selected;if(!task||this.busy)return;
    if(expectedState&&task.state!==expectedState)throw new Error('작업 상태가 바뀌었습니다. 현재 상태를 확인하세요.');
    if(action==='recover'&&!task.can_recover)return;
    if(action==='stop'&&(!task.can_stop||!['queued','running'].includes(task.state)))return;
    const guard=action==='stop'?'?expected_state='+encodeURIComponent(task.state):'';
    this.busy=true;this.notify();
    try{
      await this.api.request('POST',`/api/tasks/${task.id}/${action}${guard}`);
      if(this.selected?.id===task.id)await this.refresh();
    }catch(e){
      if(this.selected?.id===task.id)await this.refresh().catch(()=>{});
      throw e;
    }finally{this.busy=false;this.notify();}
  }
  resetReview(){
    ++this.listEpoch;++this.diffEpoch;
    this.changes=null;this.diff=null;
  }
  closeComparison(){
    ++this.diffEpoch;this.diff=null;this.notify();
  }
  async inspect(){
    this.resetReview();this.notify();
    const id=this.selected?.id,epoch=this.listEpoch;
    if(!id||!this.selected?.can_inspect_changes)return;
    const changes=await this.api.request<Changes>('GET',`/api/tasks/${id}/changes`);
    if(epoch!==this.listEpoch||this.selected?.id!==id||!this.selected.can_inspect_changes)return;
    if(changes.task_id!==id||changes.read_only!==true||changes.attribution!=='current_worktree'||!Array.isArray(changes.files))
      throw new Error('변경 목록이 현재 작업과 일치하지 않습니다.');
    this.changes=changes;this.notify();
  }
  async compare(path:string,staged=false){
    this.closeComparison();
    const id=this.selected?.id,epoch=this.diffEpoch;
    const file=this.changes?.files.find(f=>f.path===path);
    if(!id||!this.selected?.can_inspect_changes||this.changes?.task_id!==id||!file||!(staged?file.staged:file.unstaged))
      throw new Error('선택한 비교를 찾지 못했습니다. 변경 목록을 새로고침하세요.');
    let diff:Diff;
    try{
      diff=await this.api.request<Diff>('GET',`/api/tasks/${id}/changes/diff?${new URLSearchParams({path,staged:String(staged)})}`);
    }catch(error){
      if(epoch===this.diffEpoch&&error instanceof Error&&'status' in error&&[403,404,409].includes(Number(error.status))){
        this.resetReview();this.notify();
      }
      throw error;
    }
    if(epoch!==this.diffEpoch||id!==this.selected?.id||!this.selected.can_inspect_changes)return;
    if(diff.task_id!==id||diff.read_only!==true||diff.attribution!=='current_worktree'||diff.path!==path||diff.staged!==staged)
      throw new Error('선택한 파일과 비교 기준을 확인할 수 없습니다.');
    this.diff=diff;this.notify();
  }
}

export function taskOriginal(task:Task,room:string){
  const value=task.original_request;
  if(!value||task.room_id!==room||value.room_id!==room||!value.message_id||
     !Number.isSafeInteger(value.seq)||value.seq<1||!value.text?.trim()||
     (value.role!=='reviewer'&&value.role!=='worker'))return;
  return value;
}

export function matchFor(task:Task,hit:TaskHit|undefined){
  if(!hit||!hit.match||!Number.isSafeInteger(hit.offset)||hit.offset<0)return;
  const original=taskOriginal(task,task.room_id??'');
  const text=hit.source==='title'?task.title:hit.source==='result'?task.result?.text:
    original&&(original.role==='reviewer'?'review':'request')===hit.source?original.text:undefined;
  if(typeof text!=='string'||!text.startsWith(hit.match,hit.offset))return;
  return hit;
}
