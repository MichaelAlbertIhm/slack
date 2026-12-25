import type {Mesh,Object3D} from 'three';

/** `lids` is how far the eyes close between blinks: low for focus, nearly shut for sleep. */
type Mood={smile?:number;frown?:number;lids?:number;/** An open mouth without words. */gape?:number};
const MOOD:Record<string,Mood>={idle:{smile:0.3},walk:{smile:0.3},carry:{smile:0.5},wait:{lids:0.25},work:{lids:0.12},desk:{lids:0.12},rest:{smile:0.3},listen:{smile:0.45},greet:{smile:1},clap:{smile:1},play:{smile:0.8},pingpong:{smile:0.8},exercise:{smile:0.8},rps:{smile:0.5},high_five:{smile:1},photo:{smile:1},huddle:{smile:1},inspect:{lids:0.12},
  talk:{smile:0.8},chat:{smile:0.8},gossip:{smile:0.8},deliver:{smile:1},success:{smile:1},blocked:{frown:1},offline:{lids:0.95},nap:{lids:0.95},
  present:{smile:0.8},pet:{smile:1},music:{smile:0.8},dance:{smile:1},phone:{smile:0.5},snack:{smile:0.8},water:{smile:0.5},drink:{smile:0.3},workout:{smile:0.3},repair:{lids:0.12},read:{lids:0.12},yawn:{lids:0.8,gape:0.9},stretch:{lids:0.6}};
const SPEAKING:readonly string[]=['talk','chat','gossip','deliver','present'];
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
    const speaking=!still&&SPEAKING.includes(clip);
    const t=this.clock;
    w.mouthOpen+=((speaking?Math.max(0,0.45+0.35*Math.sin(t*17)+0.3*Math.sin(t*7.3)):mood.gape??0)-w.mouthOpen)*(still?1:1-Math.exp(-(mood.gape?3:25)*seconds));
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
