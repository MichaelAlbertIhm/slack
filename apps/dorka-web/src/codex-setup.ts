import {ApiError} from './api.ts';
import {assignmentPlan,roomCrew} from './crew.ts';
import type {Connection} from './api.ts';
import type {Workspace} from './workspace.ts';
import {suggestName} from './placement.ts';
import {Submission} from './draft.ts';

const identity=(account:Connection['account'])=>JSON.stringify([account?.type??'',account?.email??'']);
export type Target={id:string;title:string;cwd:string;external_id:string;connection_id:string;status?:{type?:string}};
type DeviceCode={attempt:string;verification_url:string;user_code:string;ttl_seconds:number};
export function validDeviceCode(v:DeviceCode){
  return !!v&&['https://auth.openai.com/codex/device','https://chatgpt.com/activate'].includes(v.verification_url)&&
    typeof v.attempt==='string'&&/^[a-f0-9]{32}$/.test(v.attempt)&&
    typeof v.user_code==='string'&&v.user_code.length>=4&&v.user_code.length<=32&&/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(v.user_code)&&
    Number.isInteger(v.ttl_seconds)&&v.ttl_seconds>0&&v.ttl_seconds<=300;
}
export class CodexSetup {
  device?:DeviceCode&{cid:string;expires:number};
  private deviceEpoch=0;
  cancelling=false;
  private cancellationErrors=new Set<string>();
  get requiresCheck(){return this.cancellationErrors.has(this.selected);}
  private async discard(cid:string,attempt:string){
    await this.model.api.request('POST','/api/connections/'+cid+'/device-cancel',{attempt});
  }
  async cancelDevice(){
    const device=this.device;
    this.device=undefined;this.deviceEpoch++;
    if(!device)return;
    this.cancelling=true;this.info='';this.notify();
    try{await this.discard(device.cid,device.attempt);}
    catch{this.cancellationErrors.add(device.cid);this.error='취소 여부를 확인하지 못했습니다. 코드 사용을 멈추고 계정을 확인하세요.';}
    finally{this.cancelling=false;this.notify();}
  }
  async beginDevice(){
    if(this.device||this.cancelling||this.requiresCheck||this.createRequest.pending||(!this.selected&&this.mode!=='isolated'))
      throw new Error('새 계정에서 기기 로그인을 선택하세요.');
    const epoch=++this.deviceEpoch;
    if(!this.selected)await this.create();
    else await this.checkAccount();
    if(epoch!==this.deviceEpoch)return;
    if(this.checked){await this.loadTargets();return;}
    if(this.connection?.mode!=='isolated'||this.connection.status!=='login_required')
      throw new Error('새 계정에서만 기기로 로그인할 수 있습니다.');
    const cid=this.selected;
    const ticket=await this.model.api.request<DeviceCode>('POST','/api/connections/'+cid+'/device');
    if(!validDeviceCode(ticket)||epoch!==this.deviceEpoch||this.selected!==cid){
      if(typeof ticket?.attempt==='string'&&/^[a-f0-9]{32}$/.test(ticket.attempt))await this.discard(cid,ticket.attempt);
      throw new Error('인증 안내를 확인하지 못했습니다. 다시 시작하세요.');
    }
    this.device={...ticket,cid,expires:Date.now()+ticket.ttl_seconds*1000};this.info='';
  }
  model:Workspace;notify:()=>void;busy=false;error='';info='';selected='';
  name='Codex';cwd='';mode='isolated';targets:Target[]=[];cursor:string|null=null;target='';
  worker='new';workerName='Codex 작업자';workerRole='구현 담당';deployed='';deployedRoom='';
  private verifiedAccount:string|null=null;
  private workerRevision?:number;
  listed=false;
  get checked(){
    const c=this.connection;
    return c?.status==='connected'&&this.verifiedAccount!==null&&this.verifiedAccount===identity(c.account);
  }
  get selectedTarget(){return this.targets.find(t=>t.id===this.target&&t.connection_id===this.selected);}
  get bound(){return this.model.state?.agents.find(a=>a.owner_id===this.model.owner&&this.target&&a.binding?.target_id===this.target&&a.binding?.connection_id===this.selected);}
  get agent(){return this.model.state?.agents.find(a=>a.owner_id===this.model.owner&&a.id===this.worker);}
  get changed(){return this.worker!=='new'&&(!this.agent||this.agent.revision!==this.workerRevision);}
  get participant(){
    return this.model.room?.members.find(m=>m.kind==='agent'&&m.participant_id===this.bound?.id);
  }
  get readyWorker(){return this.participant&&!this.participant.draining&&this.bound?.id===this.worker&&!this.changed?this.bound?.id:undefined;}
  get plan(){
    const w=this.model;
    return assignmentPlan(this.deployed||this.readyWorker||'',w.room?roomCrew(w.room,w.owner):[],w.draft?.content,
      w.submissions.has(w.selected),!!w.draft?.conflict);
  }
  get expectedRoom(){return this.pendingDeployRoom;}
  private resetTargets(){
    this.targets=[];this.cursor=null;this.target='';this.worker='new';this.workerRevision=undefined;
    this.deployed='';this.deployedRoom='';this.verifiedAccount=null;this.listed=false;
  }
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
    if(this.device||this.cancelling||this.busy||this.createRequest.pending||this.deployRequest.pending)return;
    this.selected=id;this.resetTargets();this.info='';this.error='';this.notify();
  }
  chooseTarget(id:string){
    if(this.deployRequest.pending)return;
    if(id!==this.target){
      this.workerName=suggestName('Codex 작업자',this.model.state?.agents??[]);
      this.workerRole='구현 담당';
    }
    this.target=id;this.deployed='';this.deployedRoom='';
    this.chooseWorker(this.bound?.id??'new');
  }
  chooseWorker(id:string){
    if(this.deployRequest.pending)return;
    this.worker=id;this.workerRevision=this.agent?.revision;this.deployed='';this.deployedRoom='';
    this.error='';this.info='';this.notify();
  }
  async create(){
    if(!this.createRequest.pending)this.createRequest.begin('POST','/api/connections',
      {name:this.name,cwd:this.cwd,mode:this.mode},crypto.randomUUID());
    const receipt=await this.createRequest.send(this.model.api);
    this.selected=receipt.id;this.resetTargets();
    await this.checkAccount();
  }
  async startLogin(){
    if(this.selected||this.mode!=='isolated'||this.createRequest.pending)throw new Error('새 로그인만 시작할 수 있습니다.');
    await this.create();
    if(!this.checked&&this.connection?.status==='login_required')await this.login();
  }
  async checkAccount(){
    if(!this.selected)throw new Error('연결을 선택하세요.');
    const id=this.selected,epoch=this.deviceEpoch;
    this.resetTargets();this.info='';this.notify();
    let status:Pick<Connection,'status'|'account'>;
    try{status=await this.model.api.request<typeof status>('POST',`/api/connections/${id}/refresh`);}
    catch(e){await this.model.refreshAfterWrite();throw e;}
    await this.model.refreshAfterWrite();
    if(id!==this.selected||epoch!==this.deviceEpoch)return;
    this.cancellationErrors.delete(id);
    if(status.status==='connected'&&this.connection?.status==='connected'&&identity(this.connection.account)===identity(status.account)){
      this.verifiedAccount=identity(status.account);
      this.device=undefined;
    }else this.info=status.status==='login_required'?'Codex 로그인이 필요합니다.':'계정 정보가 바뀌었습니다. 다시 확인하세요.';
  }
  async login(){
    if(!this.selected||this.connection?.mode!=='isolated')throw new Error('별도 로그인을 선택하세요.');
    this.resetTargets();this.info='';
    const result=await this.model.api.request<{message:string}>('POST',`/api/connections/${this.selected}/login`);this.info=result.message;
  }
  async loadTargets(more=false){
    if(!this.checked)throw new Error('계정을 먼저 확인하세요.');
    const id=this.selected;
    const cursor=more?this.cursor:null;
    const result=await this.model.api.request<{targets:Target[];next_cursor:string|null}>('GET',`/api/connections/${this.selected}/targets${cursor?`?cursor=${encodeURIComponent(cursor)}`:''}`);
    if(!this.checked||id!==this.selected)return;
    if(result.targets.some(t=>t.connection_id!==id))throw new Error('대화의 연결 정보가 일치하지 않습니다.');
    this.listed=true;
    this.targets=[...new Map([...(more?this.targets:[]),...result.targets].map(t=>[t.id,t])).values()];this.cursor=result.next_cursor;
  }
  async newTarget(){
    if(!this.checked)throw new Error('계정을 먼저 확인하세요.');
    const id=this.selected;
    if(this.uncertainTargets.has(this.selected))throw new Error('이전 대화 생성 결과를 확인하지 못했습니다. Codex에서 확인하고 기존 대화를 선택하세요.');
    try{
      const result=await this.model.api.request<{id:string;external_id:string}>('POST',`/api/connections/${this.selected}/targets`);
      if(id!==this.selected||!this.checked)throw new Error('연결 상태가 바뀌었습니다. 기존 대화 목록을 확인하세요.');
      this.targets=[{...result,title:'Dorka 새 대화',cwd:this.connection?.cwd??'',connection_id:this.selected},...this.targets];this.chooseTarget(result.id);
    }catch(e){if(!(e instanceof ApiError)||e.status===0||e.status>=500)this.uncertainTargets.add(id);throw e;}
  }
  async deploy(){
    if(!this.deployRequest.pending){
      const w=this.model;
      if(!w.selected||w.selected!==w.room?.room.id||!this.selectedTarget)throw new Error('작업실과 Codex 대화를 선택하세요.');
      if(!this.checked)throw new Error('계정을 먼저 확인하세요.');
      if(this.selectedTarget.status?.type==='active')throw new Error('다른 곳에서 실행 중입니다.');
      if(w.room.room.owner_id!==w.owner)throw new Error('작업실 관리자만 배치할 수 있습니다.');
      const agent=this.agent;
      if(this.changed)throw new Error('작업자 설정이 바뀌었습니다. 다시 선택하세요.');
      if(this.bound&&this.bound.id!==this.worker)throw new Error('이 대화에 연결된 작업자를 다시 확인하세요.');
      if(this.participant)throw new Error('이미 참여 중입니다. 작업자 상태를 확인하세요.');
      this.pendingDeployRoom=this.model.selected;
      this.deployRequest.begin('POST',`/api/rooms/${this.pendingDeployRoom}/connections/${this.selected}/deploy`,{
        target_id:this.target,agent_id:agent?.id??'',revision:this.workerRevision??null,name:agent?.name??this.workerName.trim(),role:agent?.role??this.workerRole.trim(),
      },crypto.randomUUID());
    }
    const receipt=await this.deployRequest.send(this.model.api);
    if(!receipt?.id)throw new Error('배치 결과를 확인하세요.');
    this.deployed=receipt.id;this.deployedRoom=this.pendingDeployRoom;
    await this.model.refreshAfterWrite();
    this.info='';
  }
  async prepareRequest(confirmed=false){
    const w=this.model,id=this.deployed||this.readyWorker;
    if(!id)throw new Error('작업자를 먼저 배치하세요.');
    const room=this.deployed?this.deployedRoom:w.selected;
    const before=w.draft?.content;
    const recipients=before&&[before.mode,before.recipient,before.reviewer,before.moderator];
    await w.refreshAfterWrite();
    if(!this.checked||this.bound?.id!==id)
      throw new Error('작업자의 연결이 변경됐습니다. 계정과 대화를 다시 확인하세요.');
    if(w.selected!==room||w.room?.room.id!==room||!w.draft?.loaded)
      throw new Error('배치한 작업실에서 다시 열어 주세요.');
    const current=w.draft.content;
    if(!recipients||[current.mode,current.recipient,current.reviewer,current.moderator].some((v,i)=>v!==recipients[i]))
      throw new Error('초안의 참여자가 바뀌었습니다. 다시 확인하세요.');
    const plan=this.plan;
    if(plan.reason)throw new Error(plan.reason);
    if(!confirmed&&(plan.change||plan.release))throw new Error('기존 초안의 담당자 변경을 확인하세요.');
    w.draft.edit({mode:true,recipient:id,...(plan.release?{[plan.release]:''}:{})});
    if(!await w.draft.flush())throw new Error('요청 설정을 저장하지 못했습니다. 초안을 확인하세요.');
  }
}
