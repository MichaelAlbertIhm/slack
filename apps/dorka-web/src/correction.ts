import type {Collaboration,Room,Transport} from './api.ts';
import {Submission} from './draft.ts';
import {requestLimit,moderatorLimit} from './crew.ts';

export const roles=['agent_id','reviewer_id','moderator_id'] as const;
export type Role=typeof roles[number];
export const roleNames:Record<Role,string>={agent_id:'담당자',reviewer_id:'검토자',moderator_id:'모더레이터'};
export function choices(room:Room,owner:string,role:Role){
  return room.members.filter(m=>m.kind==='agent'&&!(role==='moderator_id'?moderatorLimit(m,owner):requestLimit(m,owner)))
    .map(m=>m.profile);
}

export class Correction {
  readonly flow:string;
  readonly room:string;
  readonly owner:string;
  readonly request=new Submission();
  readonly selection:Record<Role,string>;
  readonly versions:Record<Role,number|undefined>;
  text='';
  sending=false;
  error='';
  sent='';
  changed=false;
  constructor(flow:Collaboration,room:Room,owner:string){
    this.flow=flow.id;this.room=room.room.id;this.owner=owner;
    // Keep missing roles visible until explicitly reassigned or removed.
    this.selection={agent_id:flow.agent_id||'',reviewer_id:flow.reviewer_id||'',moderator_id:flow.moderator_id||''};
    this.versions={agent_id:undefined,reviewer_id:undefined,moderator_id:undefined};
    for(const role of roles)this.pick(role,this.selection[role],room);
    this.changed=false;
  }
  pick(role:Role,id:string,room:Room){
    if(this.locked)return;
    this.selection[role]=id;
    this.versions[role]=choices(room,this.owner,role).find(a=>a.id===id)?.revision;
    this.changed=true;this.error='';
  }
  get locked(){return !!(this.sending||this.request.pending||this.sent);}
  write(text:string){
    if(this.locked)return;
    this.text=text;this.changed=true;this.error='';
  }
  add(value:string){
    const next=this.text.trim()?this.text+'\n\n'+value:value;
    if(next.length>6000){this.error='합치면 6,000자를 넘습니다. 필요한 부분만 직접 넣어 주세요.';return;}
    this.write(next);
  }
  reason(flow:Collaboration,room:Room){
    if(room.room.id!==this.room||flow.room_id!==this.room||flow.id!==this.flow||!flow.can_stop
       ||!['held','blocked'].includes(flow.state))return '원 협업의 상태와 권한을 다시 확인하세요.';
    if(!flow.settled)return '원 작업의 실행 종료를 확인한 뒤 보낼 수 있습니다.';
    const assigned=new Set<string>();
    for(const role of roles){
      const id=this.selection[role];
      if(!id&&role!=='agent_id')continue;
      if(!id)return '담당자를 선택하세요.';
      if(assigned.has(id))return '역할마다 다른 에이전트를 선택하세요.';
      const profile=choices(room,this.owner,role).find(a=>a.id===id);
      if(!profile||profile.revision==null||profile.revision!==this.versions[role])
        return roleNames[role]+' 설정이나 참여 상태가 바뀌었습니다. 다시 선택하세요.';
      assigned.add(id);
    }
    if(!this.text.trim())return '수정할 내용을 입력하세요.';
    if(this.text.length>6000)return '수정 요청은 6,000자까지 보낼 수 있습니다.';
    return '';
  }
  async send(api:Transport,flow:Collaboration,room:Room,notify:()=>void){
    if(this.sending||this.sent)return;
    if(flow.id!==this.flow||room.room.id!==this.room||flow.room_id!==this.room)return;
    if(!this.request.pending){
      const reason=this.reason(flow,room);
      if(reason){this.error=reason;notify();return;}
      const revisions=Object.fromEntries(roles.filter(r=>this.selection[r]).map(r=>[this.selection[r],this.versions[r]]));
      const path='/api/rooms/'+encodeURIComponent(this.room)+'/collaborations/'+encodeURIComponent(this.flow)+'/correction';
      const external=room.members.filter(m=>m.kind==='agent'&&m.profile.owner_only&&Object.hasOwn(revisions,m.profile.id));
      this.request.begin('POST',path,{text:this.text.trim(),...this.selection,revisions,
        ...(external.length?{external_revisions:Object.fromEntries(external.map(m=>[m.profile.id,revisions[m.profile.id]]))}:{})},crypto.randomUUID());
    }
    this.sending=true;this.error='';notify();
    try{
      const result=await this.request.send(api) as {id:string;task_id?:string};
      if(!result?.task_id)throw new Error('접수 기록을 확인하세요.');
      this.sent=result.task_id;
    }catch(e){
      this.error=this.request.pending?'접수 응답이 없습니다. 같은 요청으로만 확인할 수 있습니다.':
        e instanceof Error?e.message:'수정 요청을 보내지 못했습니다.';
    }finally{this.sending=false;notify();}
  }
}
