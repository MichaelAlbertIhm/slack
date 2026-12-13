import {ApiError,type Agent,type Transport} from './api.ts';

export type Skill={id:string;name:string;instructions:string};
export type CustomSkill=Skill&{enabled:boolean};
export type SkillConfig={disabled:string[];custom:CustomSkill[];deny_tools:string[]};
export type Editable=Agent&{skill_config:SkillConfig};

export function editable(agent:Agent,owner:string):agent is Editable{
  return agent.owner_id===owner&&!!agent.skill_config&&Array.isArray(agent.skill_config.deny_tools);
}
export function countSkills(list:Skill[],config:SkillConfig){
  const n=list.filter(s=>!config.disabled.includes(s.id)).length;
  return '공통 '+n+'/'+list.length+' · 맞춤 '+config.custom.filter(s=>s.enabled).length+'/'+config.custom.length;
}
const key=(s?:CustomSkill)=>s?JSON.stringify([s.name,s.instructions,s.enabled]):'';
const signature=(c:SkillConfig)=>JSON.stringify([c.disabled.slice().sort(),c.custom.map(s=>[s.id,key(s)]),c.deny_tools.slice().sort()]);
export function switchCommon(data:SkillConfig,id:string){
  const disabled=data.disabled;
  return {...data,disabled:disabled.includes(id)?disabled.filter(v=>v!==id):[...disabled,id]};
}
export function putSkill(data:SkillConfig,item:CustomSkill){
  const custom=data.custom;
  return {...data,custom:custom.some(s=>s.id===item.id)?custom.map(s=>s.id===item.id?item:s):[...custom,item]};
}
export function validateCustom(item:CustomSkill){
  if(!item.name.trim())return '이름을 입력하세요.';
  if(!item.instructions.trim())return '지침을 입력하세요.';
  if(Array.from(item.name.trim()).length>80)return '이름은 80자까지 입력하세요.';
  if(Array.from(item.instructions.trim()).length>4000)return '지침은 4,000자까지 입력하세요.';
  return '';
}
export type Difference={id:string;mine?:CustomSkill;other?:CustomSkill};
export function combine(base:SkillConfig,mine:SkillConfig,latest:SkillConfig){
  const conflicts:Difference[]=[];
  let merged=structuredClone(latest);
  for(const id of new Set([...base.disabled,...mine.disabled])){
    const choice=mine.disabled.includes(id);
    if(choice!==base.disabled.includes(id)&&choice!==latest.disabled.includes(id))merged=switchCommon(merged,id);
  }
  const find=(data:SkillConfig,id:string)=>data.custom.find(s=>s.id===id);
  for(const id of new Set([...base.custom,...mine.custom].map(s=>s.id))){
    const original=find(base,id),edit=find(mine,id),other=find(latest,id);
    if(key(original)===key(edit)||key(edit)===key(other))continue;
    if(key(original)!==key(other)){conflicts.push({id,mine:edit,other});continue;}
    if(edit)merged=putSkill(merged,edit);
    else merged.custom=merged.custom.filter(s=>s.id!==id);
  }
  return {merged,conflicts};
}

// A failed response is ambiguous. Read the owner's latest profile before offering another write.
export class SkillDraft{
  id:string;
  owner:string;
  revision:number;
  base:SkillConfig;
  data:SkillConfig;
  busy=false;
  uncertain=false;
  error='';
  constructor(agent:Editable){
    this.id=agent.id;this.owner=agent.owner_id;this.revision=agent.revision;
    this.base=structuredClone(agent.skill_config);this.data=structuredClone(this.base);
  }
  get changed(){return signature(this.data)!==signature(this.base);}
  reconcile(agent:Editable,merged:SkillConfig){
    if(this.owner!==agent.owner_id||this.id!==agent.id||agent.revision<this.revision)throw Error('프로필을 다시 확인하세요.');
    this.revision=agent.revision;this.base=structuredClone(agent.skill_config);this.data=merged;this.error='';
  }
  async save(model:{owner:string;api:Transport;refreshAfterWrite:()=>Promise<void>;room:{members:{profile:Agent}[]}|null}){
    if(this.busy||!this.changed||this.owner!==model.owner||this.data.custom.length>20)return false;
    this.busy=true;this.error='';
    try{
      const current=()=>model.room?.members.find(m=>m.profile.id===this.id)?.profile;
      const agent=current();
      if(!agent||!editable(agent,this.owner))throw Error('소유자만 수정할 수 있습니다.');
      if(!this.uncertain&&agent.revision===this.revision){
        this.uncertain=true;
        try{
          await model.api.request('PUT','/api/agents/'+this.id+'/skills',{revision:this.revision,...this.data});
        }catch(error){
          if(error instanceof ApiError&&error.status>=400&&error.status<500){
            this.uncertain=false;
            if(error.status!==409)throw error;
          }
        }
      }
      await model.refreshAfterWrite();
      const latest=current();
      if(!latest||!editable(latest,this.owner))throw Error('작업자 설정을 확인할 수 없습니다.');
      this.uncertain=false;
      if(signature(latest.skill_config)===signature(this.data)){
        this.reconcile(latest,structuredClone(latest.skill_config));return true;
      }
      if(latest.revision===this.revision)this.error='저장이 확인되지 않았습니다. 다시 저장하세요.';
    }catch(e){
      this.error=this.uncertain?'저장 결과를 확인하지 못했습니다.':e instanceof Error?e.message:'스킬 저장에 실패했습니다.';
    }finally{this.busy=false;}
    return false;
  }
}
