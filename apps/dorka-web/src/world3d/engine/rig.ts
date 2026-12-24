import {Box3,Vector3} from 'three';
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

/**
 * Fits a shared clip to one character. Rest rotations are identical by contract, so only the
 * hips translation depends on body size. Tracks outside the contract are dropped.
 */
export function fitClip(clip:AnimationClip,source:Rig,target:Rig):AnimationClip{
  const fitted=clip.clone(),ratio=target.hipHeight/source.hipHeight;
  const from=source.bones.get('hips')!.position,to=target.bones.get('hips')!.position;
  const tracks:KeyframeTrack[]=[];
  for(const track of fitted.tracks){
    const dot=track.name.lastIndexOf('.'),node=track.name.slice(0,dot),property=track.name.slice(dot+1);
    if(!SKELETON.has(node))continue;
    if(property==='quaternion'){tracks.push(track);continue;}
    if(node!=='hips'||property!=='position')continue;
    const values=track.values;
    for(let i=0;i<values.length;i+=3){
      values[i]=to.x+(values[i]-from.x)*ratio;
      values[i+1]=to.y+(values[i+1]-from.y)*ratio;
      values[i+2]=to.z+(values[i+2]-from.z)*ratio;
    }
    tracks.push(track);
  }
  fitted.tracks=tracks;
  return fitted;
}
