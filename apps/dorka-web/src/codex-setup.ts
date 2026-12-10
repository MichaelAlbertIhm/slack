import {ApiError} from './api.ts';
import type {Connection} from './api.ts';
import type {Workspace} from './workspace.ts';
import {Submission} from './draft.ts';

export type Target={id:string;title:string;cwd:string;external_id:string;connection_id:string};
export class CodexSetup {
  model:Workspace;notify:()=>void;busy=false;error='';info='';selected='';
  name='Codex';cwd='';mode='existing';targets:Target[]=[];cursor:string|null=null;target='';
  worker='new';workerName='Codex 작업자';workerRole='구현 담당';deployed='';deployedRoom='';
  checked=false;
  createRequest=new Submission();deployRequest=new Submission();private pendingDeployRoom='';
  uncertainTargets=new Set<string>();
  constructor(model:Workspace,notify=()=>{}){this.model=model;this.notify=notify;}
  get connection():Connection|undefined{return this.model.state?.connections.find(c=>c.id===this.selected);}
  async run(work:()=>Promise<unknown>){
    if(this.busy)return;this.busy=true;this.error='';this.notify();
    try{await work();}catch(e){this.error=e instanceof Error?e.message:'연결을 처리하지 못했습니다.';}
    finally{this.busy=false;this.notify();}
  }
  chooseConnection(id:string){
    if(this.busy||this.createRequest.pending||this.deployRequest.pending)return;
    this.selected=id;this.targets=[];this.target='';this.cursor=null;this.worker='new';this.deployed='';this.checked=false;this.info='';this.error='';this.notify();
  }
  chooseTarget(id:string){
    if(this.deployRequest.pending)return;
    this.target=id;this.deployed='';
    this.worker=this.model.state?.agents.find(a=>a.owner_id===this.model.owner&&a.binding.target_id===id)?.id??'new';
    this.info=id?'대화를 선택했습니다. 연결할 작업자를 확인하고 배치하세요.':'실행할 Codex 대화를 선택하세요.';
    this.notify();
  }
  async create(){
    if(!this.createRequest.pending)this.createRequest.begin('POST','/api/connections',
      {name:this.name,cwd:this.cwd,mode:this.mode},crypto.randomUUID());
    const receipt=await this.createRequest.send(this.model.api);
    this.selected=receipt.id;this.targets=[];this.target='';this.cursor=null;
    await this.model.refresh();await this.checkAccount();
  }
  async checkAccount(){
    if(!this.selected)throw new Error('연결을 선택하세요.');
    this.checked=false;
    await this.model.api.request('POST',`/api/connections/${this.selected}/refresh`);
    await this.model.refresh();
    this.checked=this.connection?.status==='connected';
    this.info=this.connection?.status==='connected'?'계정을 확인했습니다. 실행할 대화를 선택하세요.':'Codex 로그인이 필요합니다.';
  }
  async login(){
    const result=await this.model.api.request<{message:string}>('POST',`/api/connections/${this.selected}/login`);this.info=result.message;
  }
  async loadTargets(more=false){
    const cursor=more?this.cursor:null;
    const result=await this.model.api.request<{targets:Target[];next_cursor:string|null}>('GET',`/api/connections/${this.selected}/targets${cursor?`?cursor=${encodeURIComponent(cursor)}`:''}`);
    this.targets=[...new Map([...(more?this.targets:[]),...result.targets].map(t=>[t.id,t])).values()];this.cursor=result.next_cursor;
  }
  async newTarget(){
    if(this.uncertainTargets.has(this.selected))throw new Error('이전 대화 생성 결과를 확인하지 못했습니다. Codex에서 확인하고 기존 대화를 선택하세요.');
    try{
      const result=await this.model.api.request<{id:string;external_id:string}>('POST',`/api/connections/${this.selected}/targets`);
      this.targets=[{...result,title:'Dorka 새 대화',cwd:this.connection?.cwd??'',connection_id:this.selected},...this.targets];this.chooseTarget(result.id);
    }catch(e){if(!(e instanceof ApiError)||e.status===0||e.status>=500)this.uncertainTargets.add(this.selected);throw e;}
  }
  async deploy(){
    if(!this.deployRequest.pending){
      if(!this.model.selected||!this.target)throw new Error('작업실과 Codex 대화를 선택하세요.');
      const agent=this.model.state?.agents.find(a=>a.id===this.worker);
      if(this.worker!=='new'&&!agent)throw new Error('작업자를 다시 선택하세요.');
      this.pendingDeployRoom=this.model.selected;
      this.deployRequest.begin('POST',`/api/rooms/${this.pendingDeployRoom}/connections/${this.selected}/deploy`,{
        target_id:this.target,agent_id:agent?.id??'',revision:agent?.revision??null,name:this.workerName,role:this.workerRole,
      },crypto.randomUUID());
    }
    const receipt=await this.deployRequest.send(this.model.api);
    this.deployed=receipt.id;this.deployedRoom=this.pendingDeployRoom;await this.model.refresh();
    this.info='작업자를 연결하고 배치했습니다. 실제 응답은 첫 요청을 보낸 뒤 확인합니다.';
  }
  async prepareRequest(){
    if(!this.deployed)throw new Error('작업자를 먼저 배치하세요.');
    await this.model.refresh();
    const agent=this.model.state?.agents.find(a=>a.id===this.deployed);
    if(!this.connection||agent?.binding.connection_id!==this.selected||agent?.binding.target_id!==this.target)
      throw new Error('작업자의 연결이 변경됐습니다. 계정과 대화를 다시 확인하세요.');
    if(!await this.model.selectRoom(this.deployedRoom))throw new Error('현재 초안을 저장한 뒤 다시 시도하세요.');
    this.model.draft!.edit({mode:true,recipient:this.deployed});
    if(!await this.model.draft!.flush())throw new Error('요청 설정을 저장하지 못했습니다. 초안을 확인하세요.');
  }
}
