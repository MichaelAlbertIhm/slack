import {Euler,Quaternion,Vector3} from 'three';
import type {Object3D} from 'three';
import {CHAIR_CLIPS,FACE_CAMERA} from './contract.ts';

export type Ground={x:number;z:number};
// How far the head may turn on top of the clip, in radians. Busy hands need steady eyes.
const FREEDOM:Record<string,number>={idle:0.7,wait:0.8,offline:0,nap:0,talk:0.75,deliver:0.5,blocked:0.35,success:0.2,walk:0.25,carry:0.25,work:0.12,pingpong:0.3,exercise:0.1,rps:0.17,high_five:0.17,photo:0,huddle:0,desk:0.2,chat:0.75,gossip:0.75,rest:0.6,inspect:0.1,
  observe:0,yawn:0,present:0.5,pet:0.15,water:0.15,music:0.3,repair:0.1,read:0.1,workout:0.1,dance:0.3,stretch:0.1,phone:0.1,snack:0.4};
/** Asleep the head may hang, and an eye at a telescope has to stay there. */
const BENT:readonly string[]=['offline','nap','observe'];
/** The most that clip and gaze may turn the head together. */
const REACH=0.8;
/**
 * The camera looks down on large heads, so a head bent over a laptop is all hair. Bends beyond
 * LEVEL (radians, negative is up) are kept only in part, so faces stay in view.
 */
const LEVEL=-0.2,KEPT=0.35,LIFT=0.7;
/** The same for those who sit: they cannot lean back from the camera as a whole, so the head does more. */
const SEAT_LEVEL=-0.42,SEAT_KEPT=0.2,SEAT_LIFT=0.95;
/**
 * Those who sit stay for long, so clip and gaze together keep the face at most SHOWN radians from
 * the camera: big hair and hats hide a face that turns further. On a chair that itself faces away
 * the head turns back by up to BACK.
 */
const SHOWN=0.65,BACK=0.5;
const wrap=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));
const forward=new Vector3(),total=new Quaternion(),turn=new Quaternion(),euler=new Euler(0,0,0,'YXZ');

/** Turns the head and neck a little on top of any clip: glances around, or towards a point. */
export class Gaze {
  private readonly joints:{node:Object3D;share:number;pose:Quaternion}[];
  private readonly spine:Object3D[]=[];
  private readonly random:()=>number;
  private yaw=0;
  private pitch=0;
  private awake=1;
  private shown=0;
  private glance={yaw:0,pitch:0,left:0};
  private applied=false;
  constructor(root:Object3D,random:()=>number){
    this.random=random;
    this.joints=([['neck',0.35],['head',0.65]] as const).flatMap(([name,share])=>{
      const node=root.getObjectByName(name);
      if(name==='head')for(let at=node;at&&at!==root;at=at.parent??undefined)this.spine.unshift(at);
      return node?[{node,share,pose:new Quaternion()}]:[];
    });
  }
  /** Before the mixer runs: it skips joints whose clip value did not change, so the offset must not stay in them. */
  release(){
    if(this.applied)for(const {node,pose} of this.joints)node.quaternion.copy(pose);
    this.applied=false;
  }
  update(seconds:number,clip:string,body:Object3D,target:Ground|null){
    const limit=FREEDOM[clip]??0.2,glance=this.glance;
    if((glance.left-=seconds)<0){
      // Mostly straight ahead, with now and then a look to the side.
      const aside=this.random()<0.55;
      glance.yaw=aside?(this.random()*2-1)*limit:0;
      glance.pitch=aside?(this.random()-0.4)*0.25*limit:0;
      glance.left=aside?0.8+this.random()*1.8:1.5+this.random()*3;
    }
    let yaw=glance.yaw,pitch=glance.pitch;
    if(target){
      yaw=wrap(Math.atan2(target.x-body.position.x,target.z-body.position.z)-body.rotation.y);
      // Somebody behind the back is not worth a broken neck.
      yaw=Math.abs(yaw)>2.2?0:Math.max(-limit,Math.min(limit,yaw));
      pitch=0;
    }
    const ease=1-Math.exp(-6*seconds);
    this.yaw+=(yaw-this.yaw)*ease;
    this.pitch+=(pitch-this.pitch)*ease;
    // Clips turn the head too, so only use what they leave of its reach.
    const clipYaw=this.joints.reduce((sum,{node:{quaternion:q}})=>sum+2*Math.atan2(q.y,q.w),0);
    yaw=Math.max(Math.min(0,-REACH-clipYaw),Math.min(Math.max(0,REACH-clipYaw),this.yaw));
    total.identity();
    for(const node of this.spine)total.multiply(node.quaternion);
    const bend=Math.asin(Math.max(-1,Math.min(1,-forward.set(0,0,1).applyQuaternion(total).y)));
    this.shown+=((CHAIR_CLIPS.includes(clip)&&clip!=='nap'?1:0)-this.shown)*(seconds?ease:1);
    const chair=wrap(body.rotation.y-FACE_CAMERA),away=wrap(chair+Math.atan2(forward.x,forward.z)+yaw),most=Math.max(SHOWN,Math.abs(chair)-BACK);
    yaw+=(Math.max(-most,Math.min(most,away))-away)*this.shown;
    this.awake+=((BENT.includes(clip)?0:1)-this.awake)*(seconds?ease:1);
    const mix=(stand:number,sit:number)=>stand+(sit-stand)*this.shown;
    pitch=this.pitch-this.awake*Math.min(mix(LIFT,SEAT_LIFT),Math.max(0,bend-mix(LEVEL,SEAT_LEVEL))*(1-mix(KEPT,SEAT_KEPT)));
    for(const {node,share,pose} of this.joints){
      pose.copy(node.quaternion);
      node.quaternion.premultiply(turn.setFromEuler(euler.set(pitch*share,yaw*share,0,'YXZ')));
    }
    this.applied=true;
  }
}
