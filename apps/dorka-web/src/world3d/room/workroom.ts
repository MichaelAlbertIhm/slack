import * as THREE from 'three';
import {gridToWorld,officeMap,roomCenter,roomIndex,roomRects,seats,cellToWorld,type RoomId} from './map.ts';
import {Kit,type Materials} from './kit.ts';
import {backdropMaterial,glowMaterial,poolMaterial,roomUniforms,screenMaterial,solidMaterials} from './materials.ts';
import {furniture,workplace,type Moving} from './furniture.ts';
import {deck,roomShell} from './shell.ts';
import {roomTheme} from './palette.ts';
import {Effects} from './effects.ts';
import {createLife} from './life.ts';
import {CameraRig} from './camera.ts';

export type WorkroomOptions={quality?:'high'|'low';reducedMotion?:boolean};
export type Workroom={
  group:THREE.Group;rig:CameraRig;camera:THREE.OrthographicCamera;effects:Effects;
  /** 0 is a quiet room, 1 is a room with people working in it. */
  setRoomActivity(roomId:string,level:number):void;
  setReducedMotion(reduced:boolean):void;
  update(dt:number):void;dispose():void;
};

const roomAt=(column:number,row:number)=>roomRects.find(({rect:[l,t,r,b]})=>column>=l&&column<=r&&row>=t&&row<=b)!.id;

/** The whole environment: deck, six rooms, lights, backdrop, camera and effects. No files are fetched. */
export function createWorkroom({quality='high',reducedMotion=false}:WorkroomOptions={}):Workroom{
  const rooms=roomRects.length,uniforms=roomUniforms(rooms);
  const materials:Materials={...solidMaterials(),glow:glowMaterial(uniforms,rooms),screen:screenMaterial(uniforms,rooms),
    light:poolMaterial(uniforms,rooms,'light'),shadow:poolMaterial(uniforms,rooms,'shadow')};
  const group=new THREE.Group();
  group.name='workroom';

  const backdrop=new THREE.Mesh(new THREE.PlaneGeometry(2,2),backdropMaterial(uniforms));
  backdrop.name='backdrop';backdrop.frustumCulled=false;backdrop.renderOrder=-10;
  group.add(backdrop,deck().build(materials,'deck'));

  // Moving parts sit in their own group, as 'life' does, so a still render can hide both by name.
  const machines=new THREE.Group();
  machines.name='machines';
  group.add(machines);
  const moving:{node:THREE.Group;part:Moving;room:number}[]=[];
  const shells=new Map(roomRects.map(({id,rect})=>[id,roomShell(id,rect)] as const));
  officeMap.furniture.forEach(({asset,cell:[column,row]},index)=>{
    const id=roomAt(column,row),piece=furniture[asset],at=gridToWorld(column,row),{glow}=roomTheme[id];
    if(!piece)throw new Error('No 3D model for '+asset);
    const shell=shells.get(id)!;
    shell.inked=true;
    shell.at(at.x,0,at.z,0,()=>piece.build(shell,glow));
    const nodes:THREE.Group[]=[];
    for(const part of piece.moving?.(glow)??[]){
      const kit=new Kit(roomIndex(id));
      kit.inked=true;
      part.build(kit);
      const node=kit.build(materials,`${asset}-${index}-${nodes.length}`);
      node.position.set(...part.at);
      if(part.parent===undefined){node.position.x+=at.x;node.position.z+=at.z;machines.add(node);}
      else nodes[part.parent].add(node);
      nodes.push(node);moving.push({node,part,room:roomIndex(id)});
    }
  });
  for(const {room,cell,heading} of seats){
    if(room==='lounge')continue; // the sofa is a map piece
    const shell=shells.get(room as RoomId)!,at=cellToWorld(cell),{accent,glow}=roomTheme[room as RoomId];
    shell.inked=true;
    shell.at(at.x,0,at.z,heading,()=>workplace(shell,accent,glow));
  }
  for(const [id,kit] of shells)group.add(kit.build(materials,id));

  // One clear key light for the toon ramp, a cool sky fill and one soft lamp per room.
  const key=new THREE.DirectionalLight(0xfff1dc,2.5);
  key.position.set(-16,38,20);
  key.castShadow=true;
  key.shadow.mapSize.setScalar(quality==='high'?2048:1024);
  Object.assign(key.shadow.camera,{left:-34,right:34,top:30,bottom:-30,near:1,far:90});
  key.shadow.bias=-.0006;key.shadow.normalBias=.04;
  group.add(key,key.target,new THREE.HemisphereLight(0xbcd4ff,0x3a3550,1.35));
  // Lamps hang well above the workers: a close lamp washes out the colours of toon characters.
  const lamps=quality==='high'?roomRects.map(({id})=>{
    const lamp=new THREE.PointLight(roomTheme[id].light,0,17,1.6),at=roomCenter(id);
    lamp.position.set(at.x,9,at.z);
    group.add(lamp);
    return lamp;
  }):[];

  const effects=new Effects(reducedMotion),rig=new CameraRig(reducedMotion);
  const life=createLife(materials);
  effects.onStep=at=>life.step(at);
  effects.onWork=at=>life.work(at);
  group.add(effects.group,life.group);
  const wanted=new Array<number>(rooms).fill(0),level=uniforms.uActivity.value;
  let still=reducedMotion,steam=0;
  const galley=gridToWorld(15.5,15.5);
  const pose=()=>{
    for(const {node,part,room} of moving)part.pose(node,uniforms.uTime.value,still?0:level[room]);
    lamps.forEach((lamp,i)=>{lamp.intensity=5+8*level[i];});
  };
  pose();

  return {
    group,rig,camera:rig.camera,effects,
    setRoomActivity(roomId:string,value:number){
      const index=roomIndex(roomId as RoomId);
      if(index>=0)wanted[index]=THREE.MathUtils.clamp(value,0,1);
    },
    setReducedMotion(reduced:boolean){still=effects.reducedMotion=rig.reducedMotion=reduced;},
    update(dt:number){
      const step=Math.min(Math.max(dt,0),.1);
      wanted.forEach((value,i)=>{level[i]=still?value:level[i]+(value-level[i])*(1-Math.exp(-step*3));});
      if(!still){
        uniforms.uTime.value+=step;
        if((steam+=step)>.35){steam=0;effects.steam({x:galley.x+.18,y:1.5,z:galley.z-.4});}
      }
      life.update(step,uniforms.uTime.value);effects.update(step);rig.update(step);pose();
    },
    dispose(){
      effects.dispose();life.dispose();
      group.traverse(node=>{if(node instanceof THREE.Mesh)node.geometry.dispose();});
      for(const material of [...Object.values(materials),backdrop.material])material.dispose();
      key.shadow.dispose();
      group.removeFromParent();
    }
  };
}
