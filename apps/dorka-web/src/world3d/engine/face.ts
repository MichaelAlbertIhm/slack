import type {Mesh,Object3D} from 'three';

/** `lids` is how far the eyes close between blinks: low for focus, nearly shut for sleep. */
type Mood={smile?:number;frown?:number;lids?:number};
const MOOD:Record<string,Mood>={idle:{smile:0.3},walk:{smile:0.3},carry:{smile:0.5},wait:{lids:0.25},work:{lids:0.12},desk:{lids:0.12},rest:{smile:0.3},listen:{smile:0.45},greet:{smile:1},clap:{smile:1},play:{smile:0.8},inspect:{lids:0.12},
  talk:{smile:0.8},chat:{smile:0.8},gossip:{smile:0.8},deliver:{smile:1},success:{smile:1},blocked:{frown:1},offline:{lids:0.95},nap:{lids:0.95}};
type Morph='blink'|'mouthOpen'|'smile'|'frown';

/** Blinks, talks and shows a mood on any mesh that has the contract's morph targets. */
export class Face {
  private readonly targets:{influences:number[];index:Partial<Record<Morph,number>>}[]=[];
  private clock:number;
  private nextBlink:number;
  private lids=0;
  private readonly weight:Record<Morph,number>={blink:0,mouthOpen:0,smile:0,frown:0};
  private readonly random:()=>number;
  constructor(root:Object3D,random:()=>number){
    this.random=random;
    this.clock=random()*10;
    this.nextBlink=this.clock+1+random()*3;
    root.traverse(node=>{
      const {morphTargetDictionary:index,morphTargetInfluences:influences}=node as Mesh;
      if(index&&influences)this.targets.push({index,influences});
    });
  }
  update(seconds:number,clip:string,still=false){
    if(!this.targets.length)return;
    this.clock+=seconds;
    const w=this.weight,ease=still?1:1-Math.exp(-10*seconds),mood=MOOD[clip]??{};
    w.smile+=((mood.smile??0)-w.smile)*ease;
    w.frown+=((mood.frown??0)-w.frown)*ease;
    this.lids+=((mood.lids??0)-this.lids)*(still?1:1-Math.exp(-4*seconds));
    const speaking=!still&&(clip==='talk'||clip==='chat'||clip==='gossip'||clip==='deliver');
    const t=this.clock;
    w.mouthOpen+=((speaking?Math.max(0,0.45+0.35*Math.sin(t*17)+0.3*Math.sin(t*7.3)):0)-w.mouthOpen)*(still?1:1-Math.exp(-25*seconds));
    const blink=t-this.nextBlink;
    if(blink>0.16)this.nextBlink=t+(this.random()<0.15?0.1:2+this.random()*3.5);
    w.blink=Math.max(this.lids,!still&&blink>0&&blink<0.16?Math.sin(blink/0.16*Math.PI):0);
    for(const {index,influences} of this.targets)
      for(const key of Object.keys(w) as Morph[]){
        const i=index[key];
        if(i!==undefined)influences[i]=Math.min(1,w[key]);
      }
  }
}
