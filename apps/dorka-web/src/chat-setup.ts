import type {Workspace} from './workspace.ts';
import type {Agent} from './api.ts';
import {Submission} from './draft.ts';
import {roomCrew,assignmentPlan} from './crew.ts';
import {suggestName} from './placement.ts';

export type Service='claude'|'orca';
type ClaudeTarget={room_id?:string;id:string;title:string;agent_id:string;revision:number;model?:string;state:'ready'|'new'|'blocked'|'busy'};
type Account={status:'connected'|'login_required';account:{email?:string;planType?:string};targets:ClaudeTarget[]};
type Session={orcaSessionId:string;title?:string;agent?:string;state?:string;workspace?:unknown};
type Chat={id:string;title:string;info:string;reason:string;provider?:string;agent?:string;revision?:number;model?:string};
export const aliases={default:'계정 기본',sonnet:'Sonnet',opus:'Opus',haiku:'Haiku'};
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
export function orcaChats(sessions:Session[],agents:Agent[],owner:string):Chat[]{
  const seen=new Set<string>();
  const duplicates=new Set<string>();
  for(const {orcaSessionId:id} of sessions){
    if(seen.has(id))duplicates.add(id);
    seen.add(id);
  }
  return sessions.flatMap(s=>{
    const id=clean(s.orcaSessionId);
    if(!/^[a-zA-Z0-9-]{1,80}$/.test(id)||duplicates.has(id))return [];
    const agent=agents.find(a=>a.owner_id===owner&&a.binding?.provider==='orca'&&a.binding.orca_session_id===id);
    const folder=clean(s.workspace)||clean((s.workspace as {name?:string}|null)?.name);
    const info=[clean(s.agent),folder.split(/[\\/]/).filter(Boolean).at(-1),'#'+id.slice(-6)].filter(Boolean).join(' · ');
    const state=clean(s.state).toLowerCase();
    const reason=['active','busy','running','waiting','working','queued','starting'].includes(state)?'진행 중':
      ['failed','closed','error','offline','disconnected'].includes(state)?'확인 필요':'';
    return [{id,provider:clean(s.agent),title:clean(s.title)||'제목 없는 대화',info,agent:agent?.id,revision:agent?.revision,reason}];
  });
}

export class ChatSetup {
  w:Workspace;service:Service;notify:()=>void;
  busy=false;error='';info='';email='';planType='';checked=false;
  chats:Chat[]=[];selected='';name='';title='';alias:keyof typeof aliases='default';
  deployment=new Submission();room='';posted='';
  constructor(w:Workspace,service:Service,notify:()=>void){this.w=w;this.service=service;this.notify=notify;}
  get selectedChat(){return this.chats.find(t=>t.id===this.selected);}
  get creating(){return this.service==='claude'&&this.selected==='@new';}
  get agent(){return this.w.state?.agents.find(a=>a.id===this.selectedChat?.agent&&a.owner_id===this.w.owner);}
  get placed(){
    return this.agent&&this.w.room?.members.some(m=>m.kind==='agent'&&m.participant_id===this.agent?.id&&!m.draining);
  }
  get plan(){
    const w=this.w;
    return assignmentPlan(this.agent?.id??'',w.room?roomCrew(w.room,w.owner):[],w.draft?.content,
      w.submissions.has(w.selected),!!w.draft?.conflict);
  }
  matches(a?:Agent){
    if(!a||a.id!==this.selectedChat?.agent||a.owner_id!==this.w.owner||a.revision!==this.selectedChat?.revision)return false;
    return this.service==='orca'?a.binding.provider==='orca'&&a.binding.orca_session_id===this.selected:
      a.binding.provider==='claude_code'&&a.binding.claude_target_id===this.selected;
  }
  get reason(){
    if(!this.w.selected||this.w.room?.room.id!==this.w.selected||this.room!==this.w.selected)return '작업실을 선택한 뒤 다시 열어 주세요.';
    if(!this.checked)return '계정을 먼저 확인하세요.';
    if(this.selectedChat?.reason)return this.selectedChat.reason;
    if(this.selectedChat?.agent&&!this.matches(this.agent))return '연결이 변경됐습니다. 다시 확인하세요.';
    if(this.placed){
      if(this.w.draft?.content.files?.some(f=>this.service==='orca'||!['text','pdf'].includes(f.kind)))return '지원하지 않는 첨부가 있습니다. 파일을 정리한 뒤 선택하세요.';
      return this.plan.reason;
    }
    if(this.w.room.room.owner_id!==this.w.owner)return '작업실 관리자만 배치할 수 있습니다.';
    if(!this.selectedChat&&!this.creating)return '대화를 선택하세요.';
    if(!this.agent&&!this.name.trim())return '작업자 이름을 입력하세요.';
    if(this.creating&&!this.title.trim())return '대화 제목을 입력하세요.';
    return '';
  }
  async run(fn:()=>Promise<void>){
    if(this.busy)return;
    this.busy=true;this.error='';this.notify();
    try{await fn();}catch(e){this.error=e instanceof Error?e.message:'연결을 확인해 주세요.';}
    finally{this.busy=false;this.notify();}
  }
  select(id:string){
    if(this.deployment.pending)return;
    this.selected=id;this.info='';this.error='';this.posted='';
    this.name=suggestName(this.service==='orca'?'Orca 작업자':'Claude 작업자',this.w.state?.agents??[]);
    this.title='';this.alias='default';this.notify();
  }
  async refresh(login:boolean|'reauth'=false){
    if(this.deployment.pending)return;
    this.chats=[];this.checked=false;this.email='';this.planType='';this.room=this.w.selected;
    this.select('');
    if(this.service==='orca'){
      if(!this.w.state?.can_connect_orca)throw new Error('이 PC의 Orca 소유자만 연결할 수 있습니다.');
      const r=await this.w.api.request<{sessions:Session[]}>('GET','/api/orca/sessions');
      this.chats=orcaChats(r.sessions,this.w.state.agents,this.w.owner);this.checked=true;
    }else{
      const r=await this.w.api.request<Account>('POST','/api/claude/'+(login==='reauth'?'reauth':login?'login':'refresh'));
      if(r.status!=='connected'||!r.account?.email){
        this.info=login?'PC 브라우저에서 승인한 뒤 계정을 확인하세요.':'';
        return;
      }
      this.email=r.account.email;this.planType=r.account.planType??'';this.checked=true;
      this.chats=r.targets.map(t=>({id:t.id,title:t.title,agent:t.agent_id,revision:t.revision,model:t.model,
        info:[t.model||'계정 기본',t.state==='new'?'첫 요청 전':''].filter(Boolean).join(' · '),
        reason:t.room_id&&t.room_id!==this.w.selected?'다른 방 전용':t.state==='busy'?'진행 중':t.state==='blocked'?'연결 확인 필요':''}));
    }
  }
  async deploy(){
    if(!this.deployment.pending){
      if(this.reason||this.placed)throw new Error(this.reason||'이미 배치된 작업자입니다.');
      const body=this.service==='orca'?{orca_session_id:this.selected,expected_agent:this.selectedChat?.provider,name:this.agent?.name||this.name.trim(),
        ...(this.agent?{agent_id:this.agent.id,revision:this.agent.revision}:{})}:
        this.creating?{name:this.name.trim(),title:this.title.trim(),model:this.alias==='default'?'':this.alias}:
        {target_id:this.selected};
      this.deployment.begin('POST','/api/rooms/'+this.room+'/'+this.service+'/deploy',body,crypto.randomUUID());
    }
    const room=this.room;
    const result=await this.deployment.send(this.w.api);
    this.posted=result.id;
    await this.w.refreshAfterWrite();
    if(this.w.selected!==room)throw new Error('배치한 작업실에서 다시 확인하세요.');
    const worker=this.w.state?.agents.find(a=>a.id===result.id&&a.owner_id===this.w.owner);
    const target=this.creating?worker?.binding.claude_target_id:this.selected;
    if(!worker||!target)throw new Error('작업자 연결을 확인하세요.');
    if(this.creating)this.chats.unshift({id:target,title:this.title.trim(),info:worker.binding.model||'계정 기본',reason:''});
    this.selected=target;
    const chat=this.selectedChat;
    if(!chat)throw new Error('대화를 다시 확인하세요.');
    chat.agent=result.id;chat.revision=worker.revision;
    if(!this.matches(worker)||!this.placed)throw new Error('작업실에서 배치 상태를 확인하세요.');
    this.info='작업실에 연결했습니다.';
  }
  async compose(){
    if(!this.placed||this.reason)throw new Error(this.reason||'먼저 연결하세요.');
    const w=this.w,d=w.draft,agent=this.agent!;
    const context=JSON.stringify(d?.content);
    await w.refreshAfterWrite();
    const profile=w.room?.members.find(m=>m.kind==='agent'&&m.participant_id===agent.id&&!m.draining)?.profile;
    if(!this.matches(profile)||this.reason||!d?.loaded||d!==w.draft||JSON.stringify(d.content)!==context)
      throw new Error('연결 또는 초안이 바뀌었습니다. 다시 확인하세요.');
    const release=this.plan.release;
    d.edit({mode:true,recipient:agent.id,...(release?{[release]:''}:{})});
    if(!await d.flush())throw new Error('작업 초안을 확인하세요.');
  }
}
