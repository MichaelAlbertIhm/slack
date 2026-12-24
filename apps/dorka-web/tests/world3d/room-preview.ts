// Manual check of the 3D workroom without the character engine. Run `npm run dev` and open
// /tests/world3d/room-preview.html. Plain capsules stand in for characters. Not in any build.
import * as THREE from 'three';
import {createWorkroom,Navigation,officeMap,gridToWorld,roomRects} from '../../src/world3d/room/index.ts';

const query=new URLSearchParams(location.search);
const reducedMotion=query.has('still')||matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:query.has('manual')});
renderer.toneMapping=THREE.NeutralToneMapping;
renderer.shadowMap.enabled=true;
document.body.prepend(renderer.domElement);
const scene=new THREE.Scene(),room=createWorkroom({reducedMotion,quality:query.has('low')?'low':'high'});
scene.add(room.group);

const zones=officeMap.rooms.map(r=>r.id),navigation=new Navigation();
const count=Number(query.get('actors')??12);
navigation.sync('preview',Array.from({length:count},(_,i)=>({id:'worker-'+i,zone:zones[i%zones.length],seat:i%3<2})));
const bodies=navigation.actors.map((_,i)=>{
  const tint=new THREE.Color().setHSL(i*.13%1,.6,.6),body=new THREE.Group();
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.48,.9,6,16),new THREE.MeshStandardMaterial({color:tint}));
  const head=new THREE.Mesh(new THREE.SphereGeometry(.58,20,16),new THREE.MeshStandardMaterial({color:0xffe0c8}));
  const nose=new THREE.Mesh(new THREE.SphereGeometry(.12),new THREE.MeshStandardMaterial({color:0x22293c}));
  torso.position.y=.95;head.position.y=2.2;nose.position.set(0,2.15,.56);
  for(const mesh of [torso,head,nose])mesh.castShadow=true;
  body.add(torso,head,nose);scene.add(body);
  return body;
});
const tags=officeMap.rooms.map(r=>{
  const tag=document.createElement('div');
  tag.className='tag';tag.textContent=r.name;document.body.append(tag);
  const [left,top,right]=roomRects.find(x=>x.id===r.id)!.rect;
  return {tag,at:{...gridToWorld((left+right)/2,top+.5),y:1.6}};
});
const resize=()=>{renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);room.rig.resize(innerWidth,innerHeight);};
addEventListener('resize',resize);resize();

let feet=0,sparks=0;
function step(dt:number){
  if(!reducedMotion)navigation.tick(dt);
  const stride=(feet+=dt)>.24,spark=(sparks+=dt)>.3;
  if(stride)feet=0;if(spark)sparks=0;
  const busy=new Map<string,number>();
  navigation.actors.forEach((actor,i)=>{
    const pose=navigation.pose(actor);
    bodies[i].position.set(pose.x,actor.seated?-.35:0,pose.z);bodies[i].rotation.y=pose.heading;
    if(pose.state==='walking'){if(stride)room.effects.footstep(pose);room.effects.clearRing(actor.id);}
    else if(i%5===4)room.effects.ring(actor.id,'alert',pose);
    else if(pose.state==='arrived'){busy.set(actor.zone,1);room.effects.ring(actor.id,i?'work':'select',pose);if(spark)room.effects.work(pose);}
  });
  for(const id of zones)room.setRoomActivity(id,busy.get(id)??0);
  room.update(dt);
}
function draw(){
  renderer.render(scene,room.camera);
  for(const {tag,at} of tags){const p=room.rig.project(at,innerWidth,innerHeight);tag.style.transform=`translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;tag.hidden=!p.visible;}
}
const success=()=>room.effects.success(navigation.pose(navigation.actors[0]));
const actions:[string,()=>void][]=[['전체',()=>room.rig.overview()],...officeMap.rooms.map(r=>[r.name,()=>room.rig.focusRoom(r.id)] as [string,()=>void]),
  ['따라가기',()=>room.rig.follow(()=>navigation.pose(navigation.actors[0]))],['완료 효과',success],
  ['자리 바꾸기',()=>navigation.actors.forEach((a,i)=>navigation.moveTo(a.id,zones[(zones.indexOf(a.zone)+1+i%3)%6]))]];
for(const [label,run] of actions){const b=document.createElement('button');b.textContent=label;b.onclick=run;document.querySelector('nav')!.append(b);}
renderer.domElement.addEventListener('pointermove',e=>{if(e.buttons)room.rig.dragBy(e.movementX,e.movementY,innerHeight);});
renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();room.rig.setZoom(room.rig.zoom*Math.exp(-e.deltaY*.001));},{passive:false});

Object.assign(window,{preview:{step,draw,room,navigation,renderer,success}});
if(!query.has('manual')){
  let last=performance.now();
  renderer.setAnimationLoop(now=>{step((now-last)/1000);last=now;draw();});
}
