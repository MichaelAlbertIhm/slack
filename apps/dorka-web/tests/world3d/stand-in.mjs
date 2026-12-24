// A small rigged character and clip set that follow docs/CHARACTER-3D-CONTRACT.md.
// Test material only: the shipped cast comes from the character models.
import * as THREE from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {SKELETON} from '../../src/world3d/engine/contract.ts';

// GLTFExporter reads its binary blob through FileReader, which Node does not have.
globalThis.FileReader??=class {
  readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend?.();});}
};
export const joints={root:[0,0,0],hips:[0,.5,0],spine:[0,.1,0],chest:[0,.14,0],neck:[0,.14,0],head:[0,.06,0],
  ...Object.fromEntries([['left',1],['right',-1]].flatMap(([side,x])=>[[side+'Shoulder',[x*.07,.09,0]],[side+'UpperArm',[x*.08,0,0]],[side+'LowerArm',[x*.16,0,0]],[side+'Hand',[x*.15,0,0]],
    [side+'UpperLeg',[x*.09,-.04,0]],[side+'LowerLeg',[0,-.21,0]],[side+'Foot',[0,-.19,0]]]))};

export function skeleton(scale=1){
  const bones=new Map();
  for(const [name,parent] of SKELETON){
    const bone=new THREE.Bone();
    bone.name=name;bone.position.set(...joints[name]).multiplyScalar(scale);
    bones.set(name,bone);
    bones.get(parent)?.add(bone);
  }
  return bones;
}
export function character({scale=1,skin='#f0b58f',shirt='#d8413c',hair='#f2c230'}={}){
  const bones=skeleton(scale);
  const ear=new THREE.Bone();ear.name='spring_hair';ear.position.set(0,.42*scale,-.22*scale);bones.get('head').add(ear);
  const tip=new THREE.Bone();tip.name='spring_hair_tip';tip.position.set(0,-.2*scale,-.14*scale);ear.add(tip);
  const list=[...bones.values(),ear,tip],root=bones.get('root'),scene=new THREE.Group();
  scene.add(root);root.updateMatrixWorld(true);
  const bySurface=new Map();
  const part=(joint,geometry,color,offset=[0,0,0],name=color)=>{
    const bone=list.find(b=>b.name===joint),at=new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
    geometry=geometry.toNonIndexed();geometry.deleteAttribute('uv');
    geometry.scale(scale,scale,scale).translate(at.x+offset[0]*scale,at.y+offset[1]*scale,at.z+offset[2]*scale);
    const n=geometry.getAttribute('position').count,index=list.indexOf(bone);
    geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(Array.from({length:n},()=>[index,0,0,0]).flat(),4));
    geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(Array.from({length:n},()=>[1,0,0,0]).flat(),4));
    if(!bySurface.has(name))bySurface.set(name,{color,parts:[]});
    bySurface.get(name).parts.push(geometry);
  };
  const ball=(x,y=x,z=x)=>new THREE.SphereGeometry(1,14,10).scale(x,y,z),box=(x,y,z)=>new THREE.BoxGeometry(x,y,z,2,2,2);
  const limb=(r,l)=>new THREE.CapsuleGeometry(r,l,2,8);
  part('hips',ball(.16,.12,.13),shirt);part('chest',ball(.17,.2,.14),shirt,[0,-.04,0]);
  part('head',ball(.34,.32,.31),skin,[0,.28,0]);part('head',ball(.37,.3,.33),hair,[0,.4,-.06]);
  part('spring_hair',limb(.09,.18),hair,[0,-.1,-.08]);part('spring_hair_tip',ball(.08,.14,.08),hair,[0,-.08,-.04]);
  for(const [side,x] of [['left',1],['right',-1]]){
    part(side+'UpperArm',limb(.05,.1).rotateZ(Math.PI/2),shirt,[x*.08,0,0]);
    part(side+'LowerArm',limb(.045,.09).rotateZ(Math.PI/2),skin,[x*.07,0,0]);
    part(side+'Hand',ball(.075),skin,[x*.03,0,0]);
    part(side+'UpperLeg',limb(.065,.12),skin,[0,-.1,0]);part(side+'LowerLeg',limb(.055,.1),skin,[0,-.09,0]);
    part(side+'Foot',box(.13,.1,.24),'#2e9b46',[0,-.01,.04]);
    part('head',ball(.045,.07,.02),'#1c1a22',[x*.13,.26,.3],'flat_eye');
  }
  const skeletonOf=new THREE.Skeleton(list);
  for(const [name,{color,parts}] of bySurface){
    const geometry=new THREE.BufferGeometry();
    for(const key of Object.keys(parts[0].attributes)){
      const arrays=parts.map(p=>p.getAttribute(key).array),Type=arrays[0].constructor;
      const merged=new Type(arrays.reduce((n,a)=>n+a.length,0));
      let at=0;for(const a of arrays){merged.set(a,at);at+=a.length;}
      geometry.setAttribute(key,new THREE.BufferAttribute(merged,parts[0].getAttribute(key).itemSize));
    }
    const mesh=new THREE.SkinnedMesh(geometry,new THREE.MeshStandardMaterial({name,color}));
    mesh.name='surface_'+[...bySurface.keys()].indexOf(name);
    if(name===skin){
      const open=geometry.getAttribute('position').array.map((v,i)=>i%3===1?v*.02:0);
      geometry.morphAttributes.position=[new THREE.BufferAttribute(new Float32Array(open),3)];
      geometry.morphTargetsRelative=true;
      mesh.updateMorphTargets();
      mesh.morphTargetDictionary={mouthOpen:0};
    }
    scene.add(mesh);mesh.bind(skeletonOf);
  }
  const laptop=new THREE.Mesh(box(.3,.2,.02),new THREE.MeshStandardMaterial({name:'laptop',color:'#5b6170'}));
  laptop.name='prop_laptop';laptop.position.set(0,-.05,.3).multiplyScalar(scale);laptop.scale.setScalar(scale);
  bones.get('chest').add(laptop);
  return scene;
}

const turn=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const down=1.25;
/** `pose(t)` returns joint rotations for t in [0,1], plus an optional hips offset. */
function clip(name,duration,pose){
  const times=Array.from({length:Math.round(duration*30)+1},(_,i)=>i/30),frames=times.map(t=>pose(t/duration));
  const names=new Set(frames.flatMap(f=>Object.keys(f)));
  names.delete('lift');
  const arms={leftUpperArm:[0,0,-down],rightUpperArm:[0,0,down]};
  for(const key in arms)names.add(key);
  const tracks=[...names].map(joint=>new THREE.QuaternionKeyframeTrack(joint+'.quaternion',times,frames.flatMap(f=>turn(...(f[joint]??arms[joint]??[])).toArray())));
  tracks.push(new THREE.VectorKeyframeTrack('hips.position',times,frames.flatMap(f=>[0,joints.hips[1]+(f.lift??0),0])));
  return new THREE.AnimationClip(name,duration,tracks);
}
const wave=(t,n=1,phase=0)=>Math.sin((t*n+phase)*2*Math.PI);
export const manifest={version:1,clips:{idle:{loop:true},walk:{loop:true,speed:1.9},work:{loop:true,props:['laptop']},talk:{loop:true},inspect:{loop:true},blocked:{loop:true},success:{loop:false}}};
export function clips(){
  return [
    clip('idle',2,t=>({lift:.008*wave(t),chest:[.03*wave(t),0,0],head:[.02*wave(t,1,.2),.05*wave(t),0]})),
    clip('walk',.6,t=>({lift:.025*Math.abs(wave(t)),leftUpperLeg:[-.75*wave(t),0,0],rightUpperLeg:[.75*wave(t),0,0],
      leftLowerLeg:[.35+.35*wave(t,1,.25),0,0],rightLowerLeg:[.35-.35*wave(t,1,.25),0,0],
      leftUpperArm:[.7*wave(t),0,-down],rightUpperArm:[-.7*wave(t),0,down],spine:[.1,.12*wave(t),0]})),
    clip('work',1,t=>({leftUpperArm:[0,-1,-.9],rightUpperArm:[0,1,.9],leftLowerArm:[0,-.9+.1*wave(t,3),0],rightLowerArm:[0,.9+.1*wave(t,4),0],head:[.25,0,0]})),
    clip('talk',1.6,t=>({rightUpperArm:[0,.6,.8+.15*wave(t,2)],rightLowerArm:[0,1.2+.2*wave(t,2),0],head:[.05*wave(t,2),.1*wave(t),0]})),
    clip('inspect',2,t=>({spine:[.3,0,0],head:[.1,.45*wave(t),0]})),
    clip('blocked',2,t=>({head:[.3,.18*wave(t),0],spine:[.12,0,0]})),
    clip('success',1.2,t=>{const k=Math.sin(Math.PI*t);return {lift:.22*k,leftUpperArm:[0,0,-down+2.3*k],rightUpperArm:[0,0,down-2.3*k]};})
  ];
}
export const clipScene=()=>{const scene=new THREE.Group();scene.add(skeleton().get('root'));return scene;};
export async function glb(scene,animations=[]){
  return Buffer.from(await new GLTFExporter().parseAsync(scene,{binary:true,animations,onlyVisible:false}));
}
