import {AnimationMixer,LoopOnce,LoopRepeat} from 'three';
import type {AnimationAction,AnimationClip,Object3D} from 'three';
import {resolveClip} from './contract.ts';
import type {ClipInfo} from './contract.ts';

export type ClipSet=Map<string,{clip:AnimationClip;info:ClipInfo}>;
type Layer={name:string;action:AnimationAction;info:ClipInfo;from:number};

const FADE:Record<string,number>={walk:0.18,success:0.14,blocked:0.32};
const fadeTime=(from:string,to:string)=>FADE[to]??(from==='walk'?0.2:0.28);
const smooth=(t:number)=>t*t*(3-2*t);

/**
 * Plays one requested state at a time and cross-fades between states. A fade can be
 * interrupted at any point: the next one starts from the weights on screen, and the
 * weights always add up to 1, so a pose never snaps or sinks towards the T-pose.
 */
export class Animator {
  readonly mixer:AnimationMixer;
  /** The clip on screen, after fallbacks and finished one-shots. */
  current='';
  props:readonly string[]=[];
  private readonly clips:ClipSet;
  private readonly phase:number;
  private layers:Layer[]=[];
  private requested='';
  private elapsed=0;
  private duration=0;
  private rate=1;
  private frozen=false;

  /** `phase` in [0,1) offsets loops, so a crowd does not move in step. */
  constructor(root:Object3D,clips:ClipSet,phase=0){
    if(!clips.has('idle'))throw new Error('A 3D character needs an idle clip');
    this.mixer=new AnimationMixer(root);
    this.clips=clips;
    this.phase=phase;
  }

  play(name:string){
    if(name===this.requested)return;
    const first=!this.requested;
    this.requested=name;
    const clip=resolveClip(name,key=>this.clips.has(key))!;
    // A worker that finished long ago should not celebrate again when the view opens.
    this.show(first&&!this.clips.get(clip)!.info.loop?'idle':clip,first);
  }
  /** Playback rate of the walk clip, to match the feet to the ground speed. */
  setWalkSpeed(speed:number,scale:number){
    const natural=(this.clips.get('walk')?.info.speed??0)*scale;
    this.rate=natural>0?Math.min(2.5,Math.max(0.3,speed/natural)):1;
  }
  /** Reduced motion: hold the first pose of each state, without fades. */
  freeze(value:boolean){
    if(value===this.frozen)return;
    this.frozen=value;
    if(value)this.hold();
  }

  update(seconds:number){
    if(this.frozen)return;
    const top=this.layers.at(-1);
    if(!top)return;
    if(this.elapsed<this.duration){
      this.elapsed=Math.min(this.duration,this.elapsed+seconds);
      this.weigh(this.duration?smooth(this.elapsed/this.duration):1);
    }
    for(const layer of this.layers)layer.action.setEffectiveTimeScale(layer.name==='walk'?this.rate:1);
    this.mixer.update(seconds);
    if(!top.info.loop&&top.action.time>=top.action.getClip().duration-fadeTime(top.name,'idle'))this.show('idle',false);
  }
  dispose(){
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.layers=[];
  }

  private show(name:string,immediate:boolean){
    if(name===this.current)return;
    const {clip,info}=this.clips.get(name)!;
    const previous=this.current;
    this.current=name;
    this.props=info.props??[];
    for(const layer of this.layers)layer.from=layer.action.getEffectiveWeight();
    const old=this.layers.findIndex(layer=>layer.name===name);
    let layer:Layer;
    if(old>=0){
      // Coming back to a clip that is still fading out: carry on from its present time.
      layer=this.layers.splice(old,1)[0];
      if(!info.loop)layer.action.reset().play();
    }else{
      const action=this.mixer.clipAction(clip).reset();
      action.setLoop(info.loop?LoopRepeat:LoopOnce,info.loop?Infinity:1);
      action.clampWhenFinished=!info.loop;
      if(info.loop&&name!=='walk')action.time=this.phase*clip.duration;
      action.play();
      layer={name,action,info,from:0};
    }
    this.layers.push(layer);
    this.elapsed=0;
    this.duration=immediate?0:fadeTime(previous,name);
    this.weigh(this.duration?0:1);
    if(this.frozen)this.hold();
  }
  private weigh(progress:number){
    const top=this.layers.at(-1)!;
    for(const layer of this.layers)
      layer.action.setEffectiveWeight(layer===top?layer.from+(1-layer.from)*progress:layer.from*(1-progress));
    if(progress<1)return;
    for(const layer of this.layers)if(layer!==top)layer.action.stop();
    this.layers=[top];
  }
  private hold(){
    if(!this.layers.length)return;
    this.duration=0;
    this.weigh(1);
    const top=this.layers[0];
    if(!top.info.loop){this.show('idle',true);return;}
    top.action.time=0;
    this.mixer.update(0);
  }
}
