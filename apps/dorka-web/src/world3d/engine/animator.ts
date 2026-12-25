import {AnimationMixer,LoopOnce,LoopRepeat} from 'three';
import type {AnimationAction,AnimationClip,Object3D} from 'three';
import {CHAIR_CLIPS,resolveClip} from './contract.ts';
import type {ClipInfo} from './contract.ts';
import {chairShare} from './rig.ts';

export type ClipSet=Map<string,{clip:AnimationClip;info:ClipInfo}>;
type Layer={name:string;action:AnimationAction;info:ClipInfo;from:number};

const FADE:Record<string,number>={walk:0.18,carry:0.18,success:0.14,blocked:0.32};
/** Clips whose feet follow the ground speed. */
const WALKS:readonly string[]=['walk','carry'];
/** Chairs behind a table, where a jump on the floor is hardly seen. `cheer` is a success on such a chair that hops off at the end. */
const CHEERED_ON:readonly string[]=['desk','chat','listen'];
/** Seconds until the hips are highest: the top of a leap. */
const tops=new WeakMap<AnimationClip,number>();
function topOf(clip:AnimationClip){
  let top=tops.get(clip);
  if(top===undefined){
    const track=clip.tracks.find(t=>t.name==='hips.position');
    let highest=-Infinity;
    top=0;
    if(track)for(let i=0;i<track.times.length;i++)if(track.values[i*3+1]>highest+1e-3){highest=track.values[i*3+1];top=track.times[i];}
    tops.set(clip,top);
  }
  return top;
}
const fadeTime=(from:string,to:string,linked=false)=>linked?0.12:FADE[to]??(WALKS.includes(from)?0.2:0.28);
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
  /** True while an exit clip plays, so the body should stay where it is. */
  leaving=false;
  private state='';
  private queue:string[]=[];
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

  /** How far the body is on its seat: 1 while sitting, 0 while standing, and between the two on the way. */
  get seated(){
    const top=this.layers.at(-1);
    if(!top)return 0;
    if(CHAIR_CLIPS.includes(top.name))return 1;
    const passed=chairShare(top.action.time/top.action.getClip().duration);
    if(this.leaving)return CHAIR_CLIPS.some(name=>this.clips.get(name)?.info.exit===top.name)?1-passed:0;
    return CHAIR_CLIPS.some(name=>this.clips.get(name)?.info.enter===top.name)?passed:0;
  }
  has(name:string){return this.clips.has(name);}
  palmOf(name:string){return this.clips.get(name)?.info.palm;}
  /** What somebody holds in a clip, if the clip is there. */
  propsOf(name:string):readonly string[]{return this.clips.get(name)?.info.props??[];}
  /** The clip on screen has reached its highest point. */
  get peaked(){
    const top=this.layers.at(-1);
    return !!top&&top.action.time>=topOf(top.action.getClip());
  }
  /** `cut` skips an exit clip, for a body that is already being moved. */
  play(name:string,cut=false){
    if(name===this.requested)return;
    const first=!this.requested,state=resolveClip(name,key=>this.clips.has(key))!,info=this.clips.get(state)!.info;
    this.requested=name;
    const next=this.optional(info.enter)&&!first&&!this.frozen?[info.enter!,state]:[state];
    if(first||this.frozen){
      // A worker that finished long ago should not celebrate again when the view opens.
      this.show(info.loop?state:'idle',first);
      return;
    }
    if(state===this.state&&!this.leaving)return;
    if(this.leaving&&!cut){this.queue=next;this.state=state;return;}
    const from=this.clips.get(this.state)?.info,exit=from?.exit;
    if(info.enter&&info.enter===from?.enter&&info.exit===exit&&!this.leaving){
      // Talking and listening share a chair: change over without standing up.
      if(this.current===this.state)this.advance([state],false);
      else{this.queue=[...this.queue.slice(0,-1),state];this.state=state;this.props=info.props??[];}
      return;
    }
    if(!cut&&this.current===this.state&&this.optional(exit)&&this.played(state)===state){
      this.leaving=true;
      this.queue=next;
      const {props}=this;
      this.show(exit!,false);
      this.props=props;
      this.state=state;
      return;
    }
    this.advance(next,false);
  }
  /** Puts a loop where a shared clock says, `share` of its length ahead, so that two people move together. */
  keepTime(name:string,seconds:number,share:number){
    const top=this.layers.at(-1);
    if(top?.name!==name||!top.info.loop)return;
    const {duration}=top.action.getClip(),time=(seconds+share*duration)%duration;
    top.action.time=time<0?time+duration:time;
  }
  /** How far the clip on screen is, from 0 to 1. */
  get progress(){
    const top=this.layers.at(-1);
    return top?top.action.time/top.action.getClip().duration:0;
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
    for(const layer of this.layers)layer.action.setEffectiveTimeScale(WALKS.includes(layer.name)?this.rate:1);
    this.mixer.update(seconds);
    if(top.info.loop)return;
    const linked=this.queue.length>0,next=linked?this.queue:['idle'];
    if(top.action.time>=top.action.getClip().duration-fadeTime(top.name,next[0],linked))this.advance(next,linked);
  }
  dispose(){
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.layers=[];
  }

  private optional(name:string|undefined){return !!name&&this.clips.has(name);}
  /** The clip that shows a state, coming from the one on screen. */
  private played(name:string){return name==='success'&&CHEERED_ON.includes(this.current)&&this.clips.has('cheer')?'cheer':name;}
  private advance([name,...rest]:string[],linked:boolean){
    const state=rest.at(-1)??name;
    this.leaving=false;
    this.queue=rest;
    this.state=state;
    this.show(name,false,linked);
    this.props=this.clips.get(state)!.info.props??[];
  }
  /** `linked` joins clips made to follow each other with a short fade. */
  private show(name:string,immediate:boolean,linked=false){
    if(immediate||this.frozen){this.leaving=false;this.queue=[];this.state=name;}
    if(name===this.current)return;
    const {clip,info}=this.clips.get(this.played(name))!,previous=this.current;
    this.current=name;
    this.props=info.props??[];
    for(const layer of this.layers)layer.from=layer.action.getEffectiveWeight();
    const old=this.layers.findIndex(layer=>layer.name===name);
    let layer:Layer;
    if(old>=0&&info.loop){
      // Coming back to a loop that is still fading out: carry on from its present time.
      layer=this.layers.splice(old,1)[0];
    }else{
      // A one-shot starts over, next to its own fading copy, so the pose does not jump back.
      const action=this.mixer.clipAction(old>=0?clip.clone():clip).reset();
      action.setLoop(info.loop?LoopRepeat:LoopOnce,info.loop?Infinity:1);
      action.clampWhenFinished=!info.loop;
      // Other loops open with the part that tells the state.
      if(immediate||name==='idle'&&!linked)action.time=this.phase*clip.duration;
      action.play();
      layer={name,action,info,from:0};
    }
    this.layers.push(layer);
    this.elapsed=0;
    this.duration=immediate?0:fadeTime(previous,name,linked);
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
