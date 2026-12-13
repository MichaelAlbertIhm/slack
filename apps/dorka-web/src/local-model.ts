import type {ApiKind,Agent,LocalConnection,ModelCheck} from './api.ts';
import type {Workspace} from './workspace.ts';
import {newProfile,suggestName} from './placement.ts';

export const providers={
  openai_compatible:{name:'로컬 API',url:''},
  anthropic:{name:'Claude API',url:'https://api.anthropic.com/v1'},
  gemini:{name:'Gemini API',url:'https://generativelanguage.googleapis.com/v1beta'}
} as const;
export type ConfigEdit={id:string;name:string;base_url:string;revision:number;hasKey:boolean;original:string;
  models:string[];clear:boolean;client:string};
type Probe=Pick<ModelCheck,'id'|'connection_id'|'revision'|'kind'|'model'>;
export const uniqueModels=(value:string)=>[...new Set(value.split(/\r?\n/).map(m=>m.trim()).filter(Boolean))];
export const endpoint=(value:string)=>value.trim().replace(/\/+$/,'');
export function host(value:string){
  try{
    const url=new URL(value);
    return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!url.search&&!url.hash&&
      /^https?:\/\//i.test(value)&&!/[\\\s?#]/.test(value)?url.host:'';
  }catch{return '';}
}
export function matchesProbe(check:ModelCheck|null,c:LocalConnection,wanted?:Probe){
  return !!check&&!!check.current&&check.revision===c.revision&&check.connection_id===c.id&&
    (!wanted||(check.kind===wanted.kind&&check.model===wanted.model&&check.id===wanted.id&&
      check.revision===wanted.revision&&check.connection_id===wanted.connection_id));
}
export function newEdit(connection?:LocalConnection):ConfigEdit{
  const url=connection?.base_url??'';
  return {id:connection?.id??'',name:connection?.name??'로컬 LLM',base_url:url,original:url,revision:connection?.revision??0,
    hasKey:!!connection?.has_key,models:[...(connection?.models??[])],clear:false,client:crypto.randomUUID()};
}
export class LocalSetup {
  kind:ApiKind;
  workspace:Workspace;demo:boolean;notify:()=>void;
  selected='';selectedRevision=0;model='';busy=false;error='';notice='';
  editing:ConfigEdit|null=null;
  worker='new';workerName='';workerRevision?:number;
  private explicitWorker=false;
  private expected=new Map<string,Probe>();
  constructor(workspace:Workspace,demo=false,notify=()=>{},kind:ApiKind='openai_compatible'){
    this.kind=kind;
    this.workspace=workspace;this.demo=demo;this.notify=notify;
  }
  get cloud(){return this.kind!=='openai_compatible';}
  get provider(){return providers[this.kind];}
  get list(){return (this.workspace.state?.local_connections??[]).filter(c=>(c.api_kind??'openai_compatible')===this.kind);}
  get current(){return this.list.find(c=>c.id===this.selected);}
  get stale(){return !!this.selected&&this.current?.revision!==this.selectedRevision;}
  get workers(){return this.workspace.state?.agents.filter(a=>a.owner_id===this.workspace.owner&&!a.chat_paused&&a.binding?.provider!=='claude_code')??[];}
  get affected(){return this.workers.filter(a=>a.binding.provider==='local_api'&&a.binding.connection_id===this.selected);}
  get check(){
    const c=this.current;
    return c&&matchesProbe(c.check,c,this.expected.get(c.id))?c.check:null;
  }
  get verified(){
    const p=this.check;
    return !!this.model&&this.current?.models.includes(this.model)&&p?.kind==='test'&&p.status==='completed'&&p.model===this.model&&p.result.ok===true;
  }
  get running(){return this.current?.check?.status==='running';}
  get workerAgent(){return this.workers.find(a=>a.id===this.worker);}
  get staleWorker(){return this.worker!=='new'&&(!this.workerAgent||this.workerAgent.revision!==this.workerRevision);}
  get bound(){return this.workerAgent?.binding.provider==='local_api'&&this.workerAgent.binding.connection_id===this.selected&&this.workerAgent.binding.model===this.model;}
  get member(){return this.workspace.room?.members.find(m=>m.kind==='agent'&&m.participant_id===this.worker);}
  get canPlace(){const w=this.workspace;return w.room?.room.owner_id===w.owner&&w.selected===w.room?.room.id;}
  get placing(){return this.workspace.selected?this.workspace.placement.pending:null;}
  get selectedModel(){return this.current?.models.includes(this.model)?this.model:'';}
  get staleEdit(){return !!this.editing?.id&&this.current?.revision!==this.editing.revision;}
  select(id:string){
    this.explicitWorker=false;this.workerName='';
    this.selected=id;this.editing=null;this.notice='';this.error='';
    const c=this.current;this.selectedRevision=c?.revision??0;
    this.chooseModel(c?.models.length===1?c.models[0]:'');
    this.notify();
  }
  chooseModel(model:string){
    this.model=model;this.error='';this.notice='';
    // Once a person has chosen a destination or named a new worker, changing
    // the model alone must not switch to an existing profile.
    if(this.explicitWorker){this.notify();return;}
    this.chooseWorker(this.affected.find(a=>a.binding.model===model),false);
  }
  nameWorker(name:string){
    this.workerName=name;this.explicitWorker=true;this.error='';this.notify();
  }
  chooseWorker(a?:Agent,explicit=true){
    this.explicitWorker=explicit;
    this.worker=a?.id??'new';this.workerRevision=a?.revision;
    if(!this.workerName)this.workerName=suggestName(this.cloud?this.provider.name.split(' ')[0]:'로컬 작업자',this.workers);
    this.error='';this.notify();
  }
  edit(){
    this.editing=newEdit(this.current);
    if(!this.selected&&this.cloud){
      this.editing.name=this.provider.name;
      this.editing.base_url=this.provider.url;
    }else if(!this.selected&&this.demo)this.editing.base_url='http://localhost:11434/v1';
    this.notice='';this.error='';this.notify();
  }
  async run(action:()=>Promise<unknown>){
    if(this.busy)return;
    this.busy=true;this.error='';this.notice='';this.notify();
    try{await action();}
    catch(e){this.error=e instanceof Error?e.message:'처리할 수 없습니다.';}
    finally{this.busy=false;this.notify();}
  }
  // The secret exists only in the input and the single request. Neither settings
  // drafts nor replay metadata hold credentials.
  async save(key:string){
    const f=this.editing;
    if(!f||this.staleEdit)throw new Error('설정이 변경되었습니다. 저장된 연결을 다시 여세요.');
    const url=endpoint(f.base_url);
    if(this.cloud&&url!==this.provider.url)throw new Error('공식 API 주소를 확인하세요.');
    if(this.cloud&&!this.demo&&!f.hasKey&&!key.trim())throw new Error('API 키를 입력하세요.');
    if(this.cloud&&f.clear)throw new Error('키를 교체하거나 연결을 삭제하세요.');
    if(!host(url))throw new Error('키와 쿼리를 제외한 HTTP(S) 기본 URL을 입력하세요.');
    if(!f.name.trim())throw new Error('연결 이름을 입력하세요.');
    if(this.demo&&key)throw new Error('체험판에서는 키를 입력할 수 없습니다.');
    if(f.hasKey&&!key&&!f.clear&&url!==f.original)throw new Error('URL을 바꾸려면 키를 다시 입력하거나 삭제하세요.');
    if(f.models.length>200||f.models.some(m=>!m.trim()||[...m].length>200||/[\u0000-\u001f]/.test(m)))
      throw new Error('모델은 최대 200개, ID는 한 줄에 200자까지 입력하세요.');
    if(this.affected.some(a=>a.binding.model&&this.current?.models.includes(a.binding.model)&&!f.models.includes(a.binding.model)))
      throw new Error('작업자가 사용하는 모델은 연결을 변경한 뒤 제외하세요.');
    const body={...(this.cloud?{api_kind:this.kind}:{}),name:f.name.trim(),base_url:url,api_key:key,clear_key:f.clear,models:f.models,revision:f.revision,
      ...(!f.id?{client_id:f.client}:{})};
    const w=this.workspace;
    const result=await w.api.request<{id:string}>(f.id?'PUT':'POST',f.id?'/api/local-api/'+f.id:'/api/local-api',body);
    if(!result?.id||f.id&&result.id!==f.id)throw new Error('설정 저장 결과를 확인하세요.');
    const model=this.model;
    this.editing=null;this.selected=result.id;this.expected.delete(result.id);
    this.notify();
    await w.refreshAfterWrite();
    this.select(result.id);
    if(this.current?.models.includes(model))this.chooseModel(model);
    this.notice=this.selectedModel?'':'설정을 저장했습니다.';
  }
  async probe(kind:Probe['kind']){
    const c=this.current;
    if(this.stale)throw new Error('연결 설정이 변경되었습니다. 다시 선택하세요.');
    if(!c||this.editing)throw new Error('연결을 먼저 저장하세요.');
    const model=kind==='test'?this.selectedModel:'';
    if(kind==='test'&&!model)throw new Error('저장된 모델을 선택하세요.');
    const result=await this.workspace.api.request<{id:string}>('POST','/api/local-api/'+c.id+'/'+kind,
      {revision:c.revision,...(kind==='test'?{model}:{})});
    this.expected.set(c.id,{id:result.id,connection_id:c.id,kind,model,revision:c.revision});
    await this.workspace.refreshAfterWrite();
    if(this.current?.revision!==c.revision||!this.check)throw new Error('이전 확인 결과는 적용하지 않았습니다. 설정을 다시 확인하세요.');
  }
  get rebindKey(){
    if(this.worker==='new'||this.bound||!this.workerAgent)return '';
    return JSON.stringify([this.workspace.selected,this.worker,this.workerRevision,this.selected,this.selectedRevision,this.model]);
  }
  async place(confirmation=''){
    const w=this.workspace,c=this.current,pending=this.placing;
    if(!this.canPlace)throw new Error('작업실 관리자만 배치할 수 있습니다.');
    if(pending){
      if(!pending.payload.local_model)throw new Error('작업자 배치에서 이전 요청을 먼저 확인하세요.');
      return w.placement.send();
    }
    if(this.stale)throw new Error('연결 설정이 변경되었습니다. 다시 선택하세요.');
    if(!c||!this.selectedModel||this.editing)throw new Error('저장된 연결과 모델을 선택하세요.');
    if(this.staleWorker)throw new Error('작업자 설정이 변경되었습니다. 다시 선택하세요.');
    const a=this.workerAgent;
    if(a&&this.bound&&this.member)return a.id;
    if(this.rebindKey&&confirmation!==this.rebindKey)throw new Error('이 작업자가 참여한 모든 방의 연결 변경을 확인하세요.');
    if(!a&&!this.workerName.trim())throw new Error('작업자 이름을 입력하세요.');
    const local_model={model:this.model,connection_id:c.id,revision:c.revision};
    return w.placement.send(a?{local_model,agent_id:a.id,revision:a.revision}:{local_model,
      profile:newProfile({name:this.workerName,role:this.cloud?'대화':'로컬 모델',face:'echo',blocks:[],persona:''})});
  }
}
