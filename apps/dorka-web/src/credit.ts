import type {Workspace} from './workspace.ts';
import type {Room} from './api.ts';
import {decimal,type Scoreboard,type ScoreFlow,type Goal} from './scores.ts';
import {moderatorLimit} from './crew.ts';
import {Submission} from './draft.ts';

export type Assessment={
 id:string;collaboration_id:string;state:'grading'|'auditing'|'ready'|'published'|'blocked'|'expired'|'dismissed';
 created:number;grade_task_id:string;audit_task_id?:string;reason:string;shares:Record<string,number>;
 payload:{metric_id:string;expected_revision:number;value:number;evidence:string;moderator_id:string;auditor_id?:string};
};
export const stages={grading:'평가 중',auditing:'감사 중',ready:'확정 대기',published:'게시됨',blocked:'평가 보류',expired:'목표 변경',dismissed:'반려됨'};
export function ongoing(board:Scoreboard,id:string){
 return board.assessments?.find(a=>a.collaboration_id===id&&['grading','auditing','ready'].includes(a.state));
}
export const available=(board:Scoreboard,id:string)=>board.metrics.filter(g=>!board.evaluations.some(a=>a.collaboration_id===id&&a.metric_id===g.id));
export function creditRoles(room:Room,owner:string){
 return room.members.filter(m=>m.kind==='agent'&&!moderatorLimit(m,owner)).map(m=>m.profile);
}
export function sharesOf(ids:string[],fields:Record<string,string>){
 const values:Record<string,number>={};
 let sum=0;
 for(const id of new Set(ids)){
   const v=(fields[id]??'').trim();
   if(v&&!/^\d{1,3}(?:\.\d{1,2})?$/.test(v))return null;
   const n=Math.round(Number(v)*100);
   if(n>10000)return null;
   values[id]=n/10000;sum+=n;
 }
 return {values,remaining:(10000-sum)/100};
}
export function creditPoints(goal:Goal,value:number){return 100*(value-goal.value)/(goal.target-goal.baseline);}
export type Mode='assess'|'direct';
type Target={owner:string;room:string;id:string;participants:string[]};
export class CreditDraft{
  target:Target;
  goal?:Goal;
  mode:Mode='assess';
  measured='';
  evidence='';
  grader='';
  auditor='';
  split:Record<string,string>={};
  busy=false;
  request=new Submission();
  receipt='';
  error='';
  constructor(owner:string,room:string,flow:ScoreFlow){
    const participants=[...new Set(flow.participants)];
    this.target={owner,room,id:flow.id,participants};
    if(participants.length===1)this.split[participants[0]]='100';
  }
  get locked(){return !!(this.busy||this.request.pending||this.receipt);}
  get dirty(){return !!(this.locked||this.measured||this.evidence||this.grader||this.auditor||this.target.participants.length>1&&Object.keys(this.split).length);}
  check(room:Room,board:Scoreboard){
    const t=this.target;
    if(room.room.id!==t.room||room.room.owner_id!==t.owner)return '작업실 관리자를 확인하세요.';
    const live=board.flows.find(f=>f.id===t.id);
    if(live?.state!=='completed'||t.participants.length!==new Set(live.participants).size||t.participants.some(id=>!live.participants.includes(id)))return '완료된 과업과 참여자를 확인하세요.';
    if(ongoing(board,t.id))return '진행 중인 평가를 먼저 확인하세요.';
    if(!this.goal)return '평가할 목표를 선택하세요.';
    const metric=available(board,t.id).find(g=>g.id===this.goal?.id);
    if(!metric)return '이미 평가한 목표입니다.';
    if(metric.revision!==this.goal.revision)return '목표값이 변경됐습니다. 최신 값을 확인하세요.';
    if(!Number.isFinite(creditPoints(metric,decimal(this.measured))))return '측정값을 숫자로 입력하세요.';
    if(!this.evidence.trim())return '측정 근거를 입력하세요.';
    if(Array.from(this.evidence.trim()).length>3000)return '근거는 3,000자까지 입력하세요.';
    if(this.mode==='direct'){
      const shares=sharesOf(t.participants,this.split);
      if(!shares)return '비율은 0~100, 소수 둘째 자리까지 입력하세요.';
      if(shares.remaining!==0)return '합계를 100%로 맞추세요.';
    }else{
      const ids=creditRoles(room,t.owner).map(a=>a.id);
      if(!ids.includes(this.grader))return '연결된 평가자를 선택하세요.';
      if(this.auditor&&(!ids.includes(this.auditor)||this.auditor===this.grader||t.participants.includes(this.auditor)))return '과업과 평가에 참여하지 않은 오디터를 선택하세요.';
    }
    return '';
  }
  private reviewedExternal='';
  externalKey(room:Room){
    return JSON.stringify(room.members.filter(m=>m.kind==='agent'&&m.profile.owner_only&&[this.grader,this.auditor].includes(m.profile.id))
      .map(m=>[m.profile.id,m.profile.revision,m.profile.binding?.connection_id,m.profile.binding?.model]).sort());
  }
  reviewConnections(room:Room){this.reviewedExternal=this.externalKey(room);}
  async send(model:Workspace){
    const room=model.room,board=room?.scoreboard,t=this.target;
    if(this.busy||!board||!room||model.owner!==t.owner||room.room.owner_id!==t.owner||room.room.id!==t.room)return false;
    this.error='';this.busy=true;
    try{
      if(!this.receipt){
        if(!this.request.pending){
          const issue=this.check(room,board);
          if(issue||!this.goal){this.error=issue;return false;}
          const common={collaboration_id:t.id,value:decimal(this.measured),expected_revision:this.goal.revision,evidence:this.evidence.trim()};
          const direct=this.mode==='direct';
          const external=room.members.filter(m=>m.kind==='agent'&&m.profile.owner_only&&[this.grader,this.auditor].includes(m.profile.id));
          if(!direct&&(external.length||this.reviewedExternal)&&this.reviewedExternal!==this.externalKey(room)){
            this.error='외부 API 설정이 변경됐습니다. 이전 화면에서 다시 확인하세요.';return false;
          }
          const payload=direct?{...common,shares:sharesOf(t.participants,this.split)!.values}:
            {...common,metric_id:this.goal.id,moderator_id:this.grader,auditor_id:this.auditor,
              ...(external.length?{external_revisions:Object.fromEntries(external.map(m=>[m.profile.id,m.profile.revision]))}:{})};
          this.request.begin('POST',direct?'/api/metrics/'+this.goal.id+'/evaluate':'/api/rooms/'+t.room+'/assessments',payload,crypto.randomUUID());
        }
        this.receipt=(await this.request.send(model.api)).id;
      }
      await model.refreshAfterWrite();
      return true;
    }catch(e){
      this.error=this.receipt?'접수됐습니다. 목록을 다시 확인하세요.':this.request.pending?'응답이 없습니다. 같은 요청으로 확인하세요.':e instanceof Error?e.message:'평가 요청에 실패했습니다.';
      return false;
    }finally{this.busy=false;}
  }
}
