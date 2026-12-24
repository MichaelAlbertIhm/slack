import {test} from 'node:test';import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorkroom,Navigation,officeMap,cellToWorld,worldToCell,gridToWorld,roomRects,STEP_SECONDS,CameraRig} from '../../src/world3d/room/index.ts';
import {furniture} from '../../src/world3d/room/furniture.ts';
import {deck,roomShell} from '../../src/world3d/room/shell.ts';
import {Kit} from '../../src/world3d/room/kit.ts';

const zones=officeMap.rooms.map(r=>r.id);
const run=(nav,rounds,check)=>{for(let i=0;i<rounds;i++){for(let n=0;n<5;n++)nav.tick(.1);check?.(i);}};
const plain=()=>Object.fromEntries(['matte','metal','glass','glow','screen','light','shadow','ink'].map(k=>[k,new THREE.MeshBasicMaterial()]));

test('grid cells round-trip and room rectangles contain exactly the mapped room cells',()=>{
 for(let cell=0;cell<officeMap.columns*officeMap.rows;cell++)assert.equal(worldToCell(cellToWorld(cell)),cell);
 assert.equal(worldToCell({x:-99,z:0}),null);
 assert.deepEqual(roomRects.map(r=>r.id),zones);
 for(const room of officeMap.rooms){
  const [l,t,r,b]=roomRects.find(x=>x.id===room.id).rect;
  for(const cell of room.cells){const x=cell%32,y=Math.floor(cell/32);assert.ok(x>l&&x<r&&y>t&&y<b);}
 }
});
test('the default view matches the projection of the 2D workroom image',()=>{
 const rig=new CameraRig(true),camera=rig.camera.clone(),[w,h]=officeMap.image_size;
 camera.position.set(40,40,40);camera.lookAt(0,0,0);
 camera.right=38;camera.left=-38;camera.top=38*h/w;camera.bottom=-camera.top;camera.updateProjectionMatrix();camera.updateMatrixWorld();
 officeMap.points.forEach(([px,py],cell)=>{
  const p=new THREE.Vector3(cellToWorld(cell).x,.08,cellToWorld(cell).z).project(camera);
  assert.ok(Math.abs((p.x+1)/2*w-px)<.5&&Math.abs((1-p.y)/2*h-py)<.5,`cell ${cell}`);
 });
 assert.ok(rig.camera.getWorldDirection(new THREE.Vector3()).distanceTo(camera.getWorldDirection(new THREE.Vector3()))<1e-6);
});
test('every framing shows its whole target in wide and tall windows',()=>{
 for(const [w,h] of [[1440,900],[390,844]]){
  const rig=new CameraRig(true);rig.resize(w,h);
  for(const at of [gridToWorld(0,0),gridToWorld(31,0),gridToWorld(0,23),gridToWorld(31,23)])assert.ok(rig.project(at,w,h).visible);
  for(const {id,rect:[l,t,r,b]} of roomRects){
   rig.focusRoom(id);rig.update(.016);
   for(const at of [gridToWorld(l,t),gridToWorld(r,b),{...gridToWorld(l,b),y:2.8}])assert.ok(rig.project(at,w,h).visible,id);
  }
  rig.follow(()=>({x:5,z:5}));rig.update(.016);assert.ok(rig.project({x:5,z:5},w,h).visible);
 }
});
// Floor markings are walkable; only parts between ankle and head can collide.
const obstacles=(group,offset,name)=>{
 const cells=officeMap.walkable.map(cell=>({cell,...cellToWorld(cell)}));
 for(const mesh of group.children){
  if(/:(shadow|light|ink)$/.test(mesh.name))continue;
  const p=mesh.geometry.getAttribute('position');
  for(let i=0;i<p.count;i++)if(p.getY(i)>.06&&p.getY(i)<2.2)for(const {cell,x,z} of cells)
   assert.ok(Math.hypot(p.getX(i)+offset.x-x,p.getZ(i)+offset.z-z)>.4,`${name} reaches cell ${cell%32},${Math.floor(cell/32)}`);
 }
};
test('the deck, furniture, walls and decor leave room for a worker on every walkable cell',()=>{
 for(const {asset,cell} of officeMap.furniture){
  const kit=new Kit(0);furniture[asset].build(kit,0xffffff);
  obstacles(kit.build(plain(),asset),gridToWorld(...cell),asset);
 }
 obstacles(deck().build(plain(),'deck'),{x:0,z:0},'deck');
 for(const {id,rect} of roomRects)obstacles(roomShell(id,rect).build(plain(),id),{x:0,z:0},id);
});
test('the workroom builds without a browser, shares few draw calls and disposes its geometry',()=>{
 const room=createWorkroom({reducedMotion:false});let meshes=0,triangles=0,disposed=0;
 room.group.traverse(n=>{if(n.isMesh){meshes++;triangles+=n.geometry.getAttribute('position').count/3;n.geometry.addEventListener('dispose',()=>disposed++);}});
 assert.ok(meshes<90,`${meshes} meshes`);assert.ok(triangles<150000,`${triangles} triangles`);
 room.setRoomActivity('research',1);room.setRoomActivity('missing',1);
 for(let i=0;i<120;i++)room.update(1/60);
 const parent=new THREE.Scene();parent.add(room.group);room.dispose();
 assert.ok(disposed>=meshes);assert.equal(parent.children.length,0);
});
test('reduced motion freezes moving parts and bursts but keeps state rings and room activity',()=>{
 const room=createWorkroom({reducedMotion:true});
 const pose=()=>{const all=[];room.group.traverse(n=>all.push(...n.rotation.toArray().slice(0,3),n.position.y));return all;};
 const before=pose(),children=room.effects.group.children.length;
 room.effects.ring('a','alert',{x:1,z:1});room.effects.success({x:1,z:1});room.setRoomActivity('operations',1);
 room.effects.clearRing('missing');
 const ring=room.effects.group.children.at(-1);assert.equal(room.effects.group.children.length,children+1);
 room.effects.ring('a','select',{x:3,z:2});assert.equal(ring.position.x,3);assert.equal(room.effects.group.children.length,children+1);
 const born=room.effects.group.children[0].geometry.getAttribute('born').array;assert.ok(born.every((v,i)=>i%4||v<-1e5));
 room.effects.clearRing('a');
 for(let i=0;i<60;i++)room.update(1/60);
 assert.deepEqual(pose(),before);room.dispose();
});

test('a door lights up when someone walks past it and fades again',()=>{
 const room=createWorkroom(),doors=room.group.getObjectByName('doors'),light=()=>Math.max(...doors.instanceColor.array);
 assert.equal(light(),0);
 room.effects.footstep(cellToWorld(officeMap.doors[0]));room.update(.05);assert.ok(light()>.3);
 for(let i=0;i<30;i++)room.update(.05);assert.equal(light(),0);
 room.effects.footstep({x:0,z:0});room.update(.05);assert.equal(light(),0);room.dispose();
});
test('the cleaning robot keeps to cells no worker can enter',()=>{
 const room=createWorkroom(),robot=room.group.getObjectByName('robot'),walkable=new Set(officeMap.walkable);
 for(let i=0;i<1600;i++){room.update(.1);assert.ok(!walkable.has(worldToCell(robot.position)));}
 room.dispose();
});

// The same scenarios as the Rust tests in navigation.rs.
test('crowded office routes without wall crossings, swaps or collisions',()=>{
 const nav=new Navigation(),requests=Array.from({length:30},(_,i)=>({id:`worker-${i}`,zone:zones[i%6]}));
 nav.sync('room',requests);
 run(nav,650,round=>{
  if(round===240)requests.forEach((r,i)=>nav.moveTo(r.id,zones[(i+3)%6]));
  const walkable=new Set(officeMap.walkable);
  assert.equal(new Set(nav.actors.map(a=>a.cell)).size,30);assert.equal(new Set(nav.actors.map(a=>a.next)).size,30);
  for(const a of nav.actors){
   assert.ok(walkable.has(a.cell)&&walkable.has(a.next));
   if(a.cell!==a.next){assert.ok(nav.neighbors(a.cell).includes(a.next));assert.ok(!nav.actors.some(b=>b!==a&&b.cell===a.next));}
  }
 });
 assert.ok(nav.moves>500);assert.equal(nav.actors.filter(a=>a.cell===a.goal).length,30);
});
test('room change, removal and unreachable goals are safe',()=>{
 const nav=new Navigation();nav.sync('one',[{id:'a',zone:'research'},{id:'b',zone:'review'}]);
 assert.equal(nav.path(nav.actors[0].cell,0,new Set()),null);
 nav.sync('one',[{id:'b',zone:'review'}]);assert.deepEqual(nav.actors.map(a=>a.id),['b']);
 nav.sync('two',[]);assert.equal(nav.actors.length,0);nav.tick(1);
});
test('a full room uses free spots without duplicate destinations',()=>{
 const nav=new Navigation();nav.sync('room',Array.from({length:30},(_,i)=>({id:`crowd-${i}`,zone:'development'})));
 assert.equal(new Set(nav.actors.map(a=>a.goal)).size,30);
 run(nav,500);assert.equal(nav.actors.filter(a=>a.cell===a.goal).length,30);
});
test('pose interpolates one cell per step and faces the direction of travel',()=>{
 const nav=new Navigation();nav.sync('room',[{id:'a',zone:'review'}]);const a=nav.actors[0];
 while(a.cell===a.next)nav.tick(.1);
 nav.phase=0;const from=nav.pose(a);nav.phase=.5;const half=nav.pose(a),dx=half.x-from.x,dz=half.z-from.z;
 assert.equal(half.state,'walking');assert.ok(Math.abs(Math.hypot(dx,dz)-.8)<1e-9);
 assert.ok(Math.abs(Math.sin(half.heading)*.8-dx)<1e-9&&Math.abs(Math.cos(half.heading)*.8-dz)<1e-9);assert.equal(STEP_SECONDS,.48);
});
