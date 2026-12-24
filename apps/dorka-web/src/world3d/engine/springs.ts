import {Quaternion,Vector3} from 'three';
import type {Object3D} from 'three';

type Spring={bone:Object3D;axis:Vector3;length:number;tail:Vector3;velocity:Vector3};
const STIFFNESS=180,DRAG=9,GRAVITY=-2.2,MAX_ANGLE=0.9,STEP=1/60;
const head=new Vector3(),rest=new Vector3(),scale=new Vector3(),before=new Vector3(),direction=new Vector3();
const parentTurn=new Quaternion(),inverse=new Quaternion(),turn=new Quaternion(),still=new Quaternion();

/** Secondary motion for hair, ears and tails. Each joint swings like a damped pendulum around its rest direction. */
export class Springs {
  private readonly springs:Spring[];
  private settled=false;
  /** `bones` must list parents before children, as Object3D.traverse does. */
  constructor(bones:Object3D[]){
    this.springs=bones.map(bone=>{
      const child=bone.children.find(node=>node.position.lengthSq()>1e-8&&bones.includes(node));
      // A chain end has no child to aim at: it continues in the direction it was attached.
      const axis=(child??bone).position.clone();
      if(axis.lengthSq()<1e-8)axis.set(0,-0.1,0);
      const length=axis.length();
      return {bone,axis:axis.normalize(),length,tail:new Vector3(),velocity:new Vector3()};
    });
  }
  /** Forget the motion so far, for example after an actor was moved to another place. */
  reset(){this.settled=false;}

  update(seconds:number){
    if(!this.springs.length)return;
    const steps=Math.min(6,Math.max(1,Math.ceil(seconds/STEP))),step=Math.min(seconds,0.1)/steps;
    for(const spring of this.springs){
      const parent=spring.bone.parent!;
      parent.updateWorldMatrix(false,false);
      parent.matrixWorld.decompose(head,parentTurn,scale);
      head.copy(spring.bone.position).applyMatrix4(parent.matrixWorld);
      rest.copy(spring.axis).applyQuaternion(parentTurn);
      const length=spring.length*scale.y;
      if(!this.settled){
        spring.tail.copy(head).addScaledVector(rest,length);
        spring.velocity.set(0,0,0);
      }else for(let i=0;i<steps&&step>0;i++){
        before.copy(spring.tail);
        const v=spring.velocity.multiplyScalar(Math.exp(-DRAG*step));
        v.addScaledVector(head,STIFFNESS*step).addScaledVector(rest,length*STIFFNESS*step).addScaledVector(spring.tail,-STIFFNESS*step);
        v.y+=GRAVITY*step;
        spring.tail.addScaledVector(v,step);
        direction.copy(spring.tail).sub(head).normalize();
        const angle=direction.angleTo(rest);
        if(angle>MAX_ANGLE){
          turn.setFromUnitVectors(rest,direction);
          direction.copy(rest).applyQuaternion(still.identity().slerp(turn,MAX_ANGLE/angle));
        }
        spring.tail.copy(head).addScaledVector(direction,length);
        v.copy(spring.tail).sub(before).divideScalar(step);
      }
      direction.copy(spring.tail).sub(head).normalize().applyQuaternion(inverse.copy(parentTurn).invert());
      spring.bone.quaternion.setFromUnitVectors(spring.axis,direction);
      spring.bone.updateMatrix();
      spring.bone.updateWorldMatrix(false,false);
    }
    this.settled=true;
  }
}
