import {Box3,MathUtils,Vector3} from 'three';
import type {AnimationClip,KeyframeTrack,Object3D} from 'three';
import {SKELETON,SPRING_PREFIX} from './contract.ts';

export type Rig={root:Object3D;bones:Map<string,Object3D>;springs:Object3D[];hipHeight:number;height:number};

/** Finds the contract skeleton. Throws with every problem found, so an artist sees them at once. */
export function readRig(scene:Object3D):Rig{
  scene.updateMatrixWorld(true);
  const bones=new Map<string,Object3D>(),springs:Object3D[]=[],problems:string[]=[];
  scene.traverse(node=>{
    if(SKELETON.has(node.name)){
      if(bones.has(node.name))problems.push('joint '+node.name+' appears twice');
      bones.set(node.name,node);
    }else if(node.name.startsWith(SPRING_PREFIX))springs.push(node);
  });
  for(const [name,parent] of SKELETON){
    const bone=bones.get(name);
    if(!bone){problems.push('missing joint '+name);continue;}
    if(parent&&bone.parent?.name!==parent)problems.push(`joint ${name} must be a child of ${parent}`);
  }
  for(const bone of [...bones.values(),...springs]){
    const q=bone.quaternion,s=bone.scale;
    if(Math.abs(q.w)<0.99999)problems.push(`joint ${bone.name} must have an identity rest rotation`);
    if(Math.max(Math.abs(s.x-1),Math.abs(s.y-1),Math.abs(s.z-1))>1e-3)problems.push(`joint ${bone.name} must have unit scale`);
  }
  if(problems.length)throw new Error('Invalid 3D character rig: '+problems.join('; '));
  const at=new Vector3();
  const hipHeight=bones.get('hips')!.getWorldPosition(at).y-bones.get('root')!.getWorldPosition(new Vector3()).y;
  if(!(hipHeight>0))throw new Error('Invalid 3D character rig: hips must be above the root');
  return {root:scene,bones,springs,hipHeight,height:new Box3().setFromObject(scene).max.y};
}

export type Chair='on'|'down'|'off';
/** The part of the way to the seat that is done at a moment of a sit-down clip: the hop is mid-way. */
export const chairShare=(passed:number)=>MathUtils.smoothstep(passed,0.25,0.75);

/**
 * Fits a shared clip to one character. Rest rotations are identical by contract, so only the
 * hips translation depends on body size. Tracks outside the contract are dropped.
 * Furniture has one size for all, so `chair` keeps the hips where the clip has them: throughout
 * for a clip `on` a chair, and from or up to the seat for getting `off` and sitting `down`.
 */
export function fitClip(clip:AnimationClip,source:Rig,target:Rig,chair?:Chair):AnimationClip{
  const fitted=clip.clone(),ratio=target.hipHeight/source.hipHeight;
  const from=source.bones.get('hips')!.position,to=target.bones.get('hips')!.position;
  const tracks:KeyframeTrack[]=[];
  for(const track of fitted.tracks){
    const dot=track.name.lastIndexOf('.'),node=track.name.slice(0,dot),property=track.name.slice(dot+1);
    if(!SKELETON.has(node))continue;
    if(property==='quaternion'){tracks.push(track);continue;}
    if(node!=='hips'||property!=='position')continue;
    const {values,times}=track,start=times[0],length=times.at(-1)!-start||1;
    for(let i=0;i<values.length;i+=3){
      const [x,y,z]=values.subarray(i,i+3),passed=(times[i/3]-start)/length;
      // The change of height happens mid-way, while the feet are off the floor.
      const seated=chair==='on'?1:chair?chairShare(chair==='down'?passed:1-passed):0;
      values[i]=MathUtils.lerp(to.x+(x-from.x)*ratio,x,seated);
      values[i+1]=MathUtils.lerp(to.y+(y-from.y)*ratio,y,seated);
      values[i+2]=MathUtils.lerp(to.z+(z-from.z)*ratio,z,seated);
    }
    tracks.push(track);
  }
  fitted.tracks=tracks;
  return fitted;
}
