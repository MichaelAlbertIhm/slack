import type {Task,Transport} from './api.ts';

export type TaskPage={room_id:string;owner_id:string;tasks:Task[];query:string;state:string;before:string;next_cursor:string;has_more:boolean};
export type Change={path:string;original_path:string|null;status:string;staged:boolean;unstaged:boolean};
export type Changes={root:string;cwd:string;files:Change[];truncated:boolean;attribution:string};
export type Diff={path:string;diff:string;binary:boolean;truncated:boolean;staged:boolean};

export class TaskArchive {
  api:Transport;owner:string;room:string;notify:()=>void;
  page:TaskPage|null=null;selected:Task|null=null;changes:Changes|null=null;diff:Diff|null=null;
  cursors:string[]=[];busy=false;private pageEpoch=0;private detailEpoch=0;private diffEpoch=0;private refreshEpoch=0;
  constructor(api:Transport,owner:string,room:string,notify=()=>{}){this.api=api;this.owner=owner;this.room=room;this.notify=notify;}
  async load(query='',state='',before=''){
    const epoch=++this.pageEpoch;
    const page=await this.api.request<TaskPage>('GET',`/api/rooms/${this.room}/tasks?${new URLSearchParams({q:query,state,before,limit:'40'})}`);
    if(epoch!==this.pageEpoch||page.room_id!==this.room||page.owner_id!==this.owner)return;
    if(!before)this.cursors=[];
    else {const index=this.cursors.indexOf(before);if(index>=0)this.cursors.length=index;}
    this.cursors.push(before);this.page=page;this.notify();
  }
  async next(){if(this.page?.has_more)await this.load(this.page.query,this.page.state,this.page.next_cursor);}
  async previous(){if(this.page&&this.cursors.length>1)await this.load(this.page.query,this.page.state,this.cursors[this.cursors.length-2]);}
  async select(id:string){
    const epoch=++this.detailEpoch;++this.diffEpoch;this.selected=null;this.changes=null;this.diff=null;this.notify();
    const task=await this.api.request<Task>('GET',`/api/tasks/${id}`);
    if(epoch===this.detailEpoch&&task.id===id&&task.room_id===this.room){this.selected=task;this.notify();}
  }
  async refresh(){
    const id=this.selected?.id,epoch=this.detailEpoch,refresh=++this.refreshEpoch;if(!id)return;
    const task=await this.api.request<Task>('GET',`/api/tasks/${id}`);
    if(epoch===this.detailEpoch&&refresh===this.refreshEpoch&&this.selected?.id===id&&task.id===id&&task.room_id===this.room){
      this.selected=task;if(this.page)this.page.tasks=this.page.tasks.map(t=>t.id===id?task:t);this.notify();
    }
  }
  async act(action:'recover'|'stop'){
    const task=this.selected;if(!task||this.busy)return;
    if(action==='recover'&&!task.can_recover)return;
    if(action==='stop'&&(!task.can_stop||!['queued','running','stop_requested'].includes(task.state)))return;
    this.busy=true;this.notify();try{await this.api.request('POST',`/api/tasks/${task.id}/${action}`);if(this.selected?.id===task.id)await this.refresh();}finally{this.busy=false;this.notify();}
  }
  async inspect(){
    const id=this.selected?.id,epoch=this.detailEpoch;if(!id||!this.selected?.can_inspect_changes)return;
    const changes=await this.api.request<Changes>('GET',`/api/tasks/${id}/changes`);
    if(epoch===this.detailEpoch&&this.selected?.id===id){this.changes=changes;this.diff=null;this.notify();}
  }
  async compare(path:string,staged=false){
    const id=this.selected?.id,detail=this.detailEpoch,epoch=++this.diffEpoch;if(!id)return;
    this.diff=null;this.notify();const diff=await this.api.request<Diff>('GET',`/api/tasks/${id}/changes/diff?${new URLSearchParams({path,staged:String(staged)})}`);
    if(epoch===this.diffEpoch&&detail===this.detailEpoch&&id===this.selected?.id){this.diff=diff;this.notify();}
  }
}
