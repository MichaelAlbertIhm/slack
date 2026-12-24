import {Euler,Quaternion} from 'three';
import type {Object3D} from 'three';

export type Ground={x:number;z:number};
// How far the head may turn on top of the clip, in radians. Busy hands need steady eyes.
const FREEDOM:Record<string,number>={idle:0.7,wait:0.8,offline:0.15,talk:0.75,deliver:0.5,blocked:0.35,success:0.2,walk:0.25,work:0.12,inspect:0.1};
/** The most that clip and gaze may turn the head together. */
const REACH=0.8;
const turn=new Quaternion(),euler=new Euler(0,0,0,'YXZ');

/** Turns the head and neck a little on top of any clip: glances around, or towards a point. */
export class Gaze {
  private readonly joints:{node:Object3D;share:number;pose:Quaternion}[];
  private readonly random:()=>number;
  private yaw=0;
  private pitch=0;
  private glance={yaw:0,pitch:0,left:0};
  private applied=false;
  constructor(root:Object3D,random:()=>number){
    this.random=random;
    this.joints=([['neck',0.35],['head',0.65]] as const).flatMap(([name,share])=>{
      const node=root.getObjectByName(name);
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
      const angle=Math.atan2(target.x-body.position.x,target.z-body.position.z)-body.rotation.y;
      yaw=Math.atan2(Math.sin(angle),Math.cos(angle));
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
    for(const {node,share,pose} of this.joints){
      pose.copy(node.quaternion);
      node.quaternion.premultiply(turn.setFromEuler(euler.set(this.pitch*share,yaw*share,0,'YXZ')));
    }
    this.applied=true;
  }
}
