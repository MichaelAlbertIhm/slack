import type {Room,Transport} from './api.ts';
import {Submission} from './draft.ts';
import {roomTags,fullName} from './identity.ts';

export type GoalValues={name:string;criterion:string;baseline:number;target:number;unit:string};
export type Goal=GoalValues&{id:string;value:number;revision:number};
export type Award={publication?:{assessment_id:string;authority:string;moderator_reason:string;audit_reason:string};id:string;metric_id:string;collaboration_id:string;old_value:number;value:number;points:number;evidence:string;shares:Record<string,number>;created:number};
export type ScoreAgent={id:string;name:string;points:number;known_tokens:number;known_usage_tasks?:number;unknown_usage_tasks:number;tasks:number;completed:number};
export type ScoreFlow={title?:string;created?:number;id:string;state:string;participants:string[];tasks:{role?:string;task_id:string;agent_id:string;state:string;tokens:number|null;engine:string}[]};
export type Scoreboard={assessments?:import('./credit.ts').Assessment[];metrics:Goal[];evaluations:Award[];agents:ScoreAgent[];flows:ScoreFlow[]};
export function amount(value:number){
  if(!Number.isFinite(value))return '—';
  if(value===0)return '0';
  if(Math.abs(value)>=1e9||(Math.abs(value)>0&&Math.abs(value)<.01))return value.toExponential(2);
  return value.toLocaleString('ko-KR',{maximumFractionDigits:2});
}
export function signed(value:number){return value>0?'+'+amount(value):amount(value);}
export function progress(goal:Goal){
  return 100*((goal.value-goal.baseline)/(goal.target-goal.baseline));
}
export function tokenLabel(a:ScoreAgent){
  const known=!!a.known_usage_tasks||a.known_tokens>0;
  if(!known)return a.unknown_usage_tasks?'미보고':'—';
  return amount(a.known_tokens)+(a.unknown_usage_tasks?' *':'');
}
export function team(room:Room,board:Scoreboard){
  const people=room.members.filter(m=>m.kind==='agent').map(m=>m.profile);
  const all=new Map(board.agents.map(a=>[a.id,a]));
  for(const p of people){
    const a=all.get(p.id);
    all.set(p.id,a?{...a,name:p.name}:{name:p.name,id:p.id,points:0,known_tokens:0,unknown_usage_tasks:0,known_usage_tasks:0,tasks:0,completed:0});
  }
  const roster=[...all.values()];
  const tags=roomTags(room,[],board);
  const counts=new Map<string,number>();
  for(const e of board.evaluations)for(const id of Object.keys(e.shares))counts.set(id,(counts.get(id)??0)+1);
  return roster.map(a=>({...a,tag:tags.get(a.id),display:fullName({name:a.name,tag:tags.get(a.id)}),
    current:people.some(p=>p.id===a.id),awards:counts.get(a.id)??0})).sort((a,b)=>Number(b.current)-Number(a.current)||a.display.localeCompare(b.display,'ko'));
}
export const emptyGoal=()=>({name:'',criterion:'',baseline:'0',target:'100',unit:'점'});
export type GoalDraft=ReturnType<typeof emptyGoal>;
export function decimal(value:string){
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())?Number(value):NaN;
}
export function goalIssue(d:GoalDraft){
  if(!d.name.trim())return '목표 이름을 입력하세요.';
  if(Array.from(d.name.trim()).length>80)return '이름은 80자 이내로 입력하세요.';
  if(!d.unit.trim()||Array.from(d.unit.trim()).length>20)return '단위는 1~20자로 입력하세요.';
  const first=decimal(d.baseline),last=decimal(d.target);
  if(!Number.isFinite(last-first))return '시작값과 목표값을 숫자로 입력하세요.';
  if(first===last)return '시작값과 목표값을 다르게 입력하세요.';
  if(!d.criterion.trim())return '평가 기준을 입력하세요.';
  if(Array.from(d.criterion.trim()).length>2000)return '평가 기준은 2,000자 이내로 입력하세요.';
  return '';
}
export class GoalEntry{
  readonly room:string;
  values=emptyGoal();
  request=new Submission();
  receipt='';
  error='';
  busy=false;
  constructor(room:string){this.room=room;}
  get dirty(){return this.locked||JSON.stringify(this.values)!==JSON.stringify(emptyGoal());}
  get locked(){return !!(this.busy||this.request.pending||this.receipt);}
  reset(){if(!this.locked){this.values=emptyGoal();this.error='';}}
  async submit(model:{owner:string;api:Transport;room:Room|null;refreshAfterWrite:()=>Promise<void>}){
    if(this.busy)return '';
    this.error='';
    const valid=()=>model.room?.room.id===this.room&&model.room.room.owner_id===model.owner;
    if(!valid()){this.error='현재 작업실 관리자만 설정할 수 있습니다.';return '';}
    this.busy=true;
    try{
      if(!this.receipt){
        if(!this.request.pending){
          const d=this.values;
          const issue=goalIssue(d);if(issue){this.error=issue;return '';}
          this.request.begin('POST','/api/rooms/'+this.room+'/metrics',{name:d.name.trim(),criterion:d.criterion.trim(),
            target:decimal(d.target),baseline:decimal(d.baseline),unit:d.unit.trim()},crypto.randomUUID());
        }
        this.receipt=(await this.request.send(model.api)).id;
      }
      await model.refreshAfterWrite();
      const id=this.receipt;
      if(!valid()||!model.room?.scoreboard?.metrics.some(m=>m.id===id))throw Error();
      this.receipt='';this.values=emptyGoal();return id;
    }catch(e){
      this.error=this.receipt?'추가한 목표를 다시 불러오세요.':this.request.pending?'접수 결과를 확인하지 못했습니다.':e instanceof Error?e.message:'목표를 추가하지 못했습니다.';
      return '';
    }finally{this.busy=false;}
  }
}
