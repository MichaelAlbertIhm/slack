import {ApiError} from './api.ts';
import type {Agent,Room} from './api.ts';
import type {Workspace} from './workspace.ts';

/** The gals. Saved profiles use these four ids for them, so the pixel characters that had them before are `<id>-px`. */
export const featured=['sora','ari','noah','rin'] as const;
export const faces={
  sora:'쿠파gal',ari:'굼바gal',noah:'샤이gal',rin:'ppgal',
  'sora-px':'소라','ari-px':'아리','noah-px':'노아','rin-px':'린',kai:'카이',
  patch:'패치',echo:'에코',yuna:'유나',index:'인덱스',min:'민',
  orbit:'오빗',jin:'진',muse:'뮤즈',bolt:'볼트',pip:'핍',
  mori:'모리',coral:'코랄',momo:'모모',haru:'하루',dot:'도트'
};
export type Face=keyof typeof faces;
/** How the picker sorts everybody but the gals. */
export const kinds:readonly {name:string;faces:readonly Face[]}[]=[
  {name:'사람',faces:['sora-px','rin-px','kai','yuna','min','jin','haru']},
  {name:'동물',faces:['ari-px','noah-px','patch','index','muse','pip','mori','coral','momo']},
  {name:'로봇',faces:['echo','orbit','bolt','dot']}
];
export const instructions={
  evidence:['근거 표시','판단에 사용한 원문 위치와 근거를 함께 적습니다.'],
  open:['미결 사항','결정하지 않은 일과 확인이 필요한 조건을 분리합니다.'],
  scope:['범위 확인','요청 범위를 벗어나는 변경은 먼저 확인합니다.'],
  steps:['재현 순서','문제를 확인한 순서와 기대 결과를 함께 적습니다.'],
  risk:['위험도','영향이 큰 문제부터 근거와 함께 정리합니다.'],
  handoff:['다음 행동','다음 담당자가 해야 할 일을 한 줄씩 정리합니다.']
};
export type Block=keyof typeof instructions;
type Preset={name:string;role:string;face:Face;persona:string;blocks:Block[]};
export const presets:Preset[]=[
  {name:'다온',role:'문서 검토',face:'sora',persona:'문서의 주장과 근거를 대조하고 빠진 내용을 찾습니다.',blocks:['evidence','open']},
  {name:'하람',role:'품질 점검',face:'noah',persona:'예상 결과와 실제 동작의 차이를 확인하고 재현 조건을 기록합니다.',blocks:['steps','risk']},
  {name:'여울',role:'요구사항 정리',face:'rin',persona:'요구사항을 합의한 범위, 미결정 사항, 다음 행동으로 분류합니다.',blocks:['scope','open','handoff']}
];
export function suggestName(name:string,agents:Agent[]){
  const used=new Set(agents.map(a=>a.name.trim()));
  let next=name;
  for(let i=2;used.has(next);i++)next=name+' '+i;
  return next;
}
export function newProfile(p:Preset){
  return {name:p.name.trim(),role:p.role.trim(),character_id:p.face,
    spec:{persona:p.persona.trim(),skills:p.blocks.map(b=>instructions[b][1])}};
}
export function available(agents:Agent[],room:Room,owner:string){
  const used=new Set(room.members.filter(m=>m.kind==='agent').map(m=>m.participant_id));
  return agents.filter(a=>!used.has(a.id)&&(a.owner_id===owner||!!a.shared));
}
export type Selection=({profile:ReturnType<typeof newProfile>}|{agent_id:string;revision:number})&
  {local_model?:{connection_id:string;model:string;revision:number}};
type Receipt={id:string;room_id:string};

// Keep the exact room and request across retries, including panel dismissal.
export class Placement {
  readonly model:Workspace;
  readonly room:string;
  pending:{payload:Selection&{client_id:string};name:string;receipt?:Receipt}|null=null;
  busy=false;
  error='';
  constructor(model:Workspace,room:string){this.model=model;this.room=room;}
  async send(choice?:Selection){
    const w=this.model;
    if(this.busy||w.selected!==this.room||w.room?.room.id!==this.room||w.room.room.owner_id!==w.owner)return;
    if(choice){
      if(this.pending)return;
      const a='agent_id' in choice?w.state?.agents.find(x=>x.id===choice.agent_id):null;
      if('agent_id' in choice&&(!a||a.revision!==choice.revision))throw new Error('프로필을 다시 선택하세요.');
      this.pending={payload:structuredClone({...choice,client_id:crypto.randomUUID()}),name:'profile' in choice?choice.profile.name:a!.name};
    }
    const attempt=this.pending;
    if(!attempt)return;
    this.error='';this.busy=true;w.notify();
    try{
      if(!attempt.receipt){
        const receipt=await w.api.request<Receipt>('POST','/api/rooms/'+encodeURIComponent(this.room)+'/placements',attempt.payload);
        if(!receipt?.id||receipt.room_id!==this.room)throw new Error('배치 결과를 확인할 수 없습니다.');
        attempt.receipt=receipt;
      }
      await w.refreshAfterWrite();
      if(w.selected!==this.room||w.room?.room.id!==this.room)return;
      const id=attempt.receipt.id;
      this.pending=null;
      if(!w.room.members.some(m=>m.kind==='agent'&&m.participant_id===id))
        throw new Error('배치 후 참여 상태가 바뀌었습니다. 작업자 목록을 확인하세요.');
      return id;
    }catch(e){
      if(!attempt.receipt&&e instanceof ApiError&&e.status>=400&&e.status<500)this.pending=null;
      this.error=e instanceof Error?e.message:'배치 상태를 확인할 수 없습니다.';
      throw e;
    }finally{this.busy=false;w.notify();}
  }
}
