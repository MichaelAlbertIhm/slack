import {test} from 'node:test';import assert from 'node:assert/strict';
import * as THREE from 'three';
import {floors,createWorkroom,Navigation,officeMap,cellToWorld,worldToCell,gridToWorld,roomRects,STEP_SECONDS,CELL,CameraRig,seats,places} from '../../src/world3d/room/index.ts';
import {furniture,DESK_EDGE,DESK_TOP,SEAT_TOP} from '../../src/world3d/room/furniture.ts';
import {deck,deckSpots,roomShell} from '../../src/world3d/room/shell.ts';
import {Kit} from '../../src/world3d/room/kit.ts';
import {decorate,rugSpots,taken} from '../../src/world3d/room/decor.ts';
import {stations} from '../../src/world3d/room/stations.ts';
import {arrange} from '../../src/world3d/room/arrange.ts';
import {pieces} from '../../src/world3d/furniture/index.ts';
import {Baker,boxShape} from '../../src/world3d/room/shapes.ts';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const zones=officeMap.rooms.map(r=>r.id);
const run=(nav,rounds,check)=>{for(let i=0;i<rounds;i++){for(let n=0;n<5;n++)nav.tick(.1);check?.(i);}};
const plain=()=>Object.fromEntries(['matte','glass','glow','screen','light','shadow','ink'].map(k=>[k,new THREE.MeshBasicMaterial()]));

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
  const corners=w>h?[[1,1],[30,1],[1,20],[30,20]]:roomRects.flatMap(({rect:[l,t,r,b]})=>[[l,t],[r,t],[l,b],[r,b]]);
  for(const [x,y] of corners)assert.ok(rig.project(gridToWorld(x,y),w,h).visible);
  for(const {id,rect:[l,t,r,b]} of roomRects){
   rig.focusRoom(id);rig.update(.016);
   for(const at of [gridToWorld(l,t),gridToWorld(r,b),{...gridToWorld(l,b),y:2.8}])assert.ok(rig.project(at,w,h).visible,id);
  }
  rig.follow(()=>({x:5,z:5}));rig.update(.016);assert.ok(rig.project({x:5,z:5},w,h).visible);
 }
});
// Floor markings are walkable; only parts between ankle and head can collide.
// A seat's cell holds its chair, and nobody walks there.
const chairs=new Set([...seats,...places].map(s=>s.cell));
const obstacles=(group,offset,name)=>{
 const cells=officeMap.walkable.filter(c=>!chairs.has(c)).map(cell=>({cell,...cellToWorld(cell)}));
 for(const mesh of group.children){
  if(/:(shadow|light|ink)$/.test(mesh.name))continue;
  const p=mesh.geometry.getAttribute('position');
  for(let i=0;i<p.count;i++)if(p.getY(i)>.06&&p.getY(i)<2.2)for(const {cell,x,z} of cells)
   assert.ok(Math.hypot(p.getX(i)+offset.x-x,p.getZ(i)+offset.z-z)>.4,`${name} reaches cell ${cell%32},${Math.floor(cell/32)}`);
 }
};
// Any day can bring any arrangement, so checks run over a few fixed ones.
const arrangements=[1,2,3,4].map(seed=>arrange(pieces,taken,deckSpots,seed,rugSpots));
test('the deck, furniture, walls and decor leave room for a worker on every walkable cell',()=>{
 for(const {asset,cell} of officeMap.furniture){
  const kit=new Kit(0);furniture[asset].build(kit,0xffffff);
  obstacles(kit.build(plain(),asset),gridToWorld(...cell),asset);
 }
 for(const placed of arrangements){
  obstacles(deck(placed.filter(p=>!p.room)).build(plain(),'deck'),{x:0,z:0},'deck');
  for(const {id,rect} of roomRects)obstacles(roomShell(id,rect,placed.filter(p=>p.room===id)).build(plain(),id),{x:0,z:0},id);
 }
});
test('what stands at a place to use leaves the cells around it free',()=>{
 for(const [use,{build,moving}] of Object.entries(stations))for(const heading of [0,Math.PI/2]){
  const place=places.find(s=>s.use===use),kit=new Kit(0);
  assert.ok(place,use);
  const at=cellToWorld(place.cell);
  if(heading===0)kit.at(0,0,0,place.heading,()=>build(kit,0xffffff,0xffffff));
  else for(const part of moving?.(0xffffff)??[])if(part.parent===undefined)kit.at(Math.sin(place.heading)*part.at[2],part.at[1],Math.cos(place.heading)*part.at[2],place.heading,()=>part.build(kit));
  obstacles(kit.build(plain(),use),at,use);
 }
});
test('things at a station respond only while somebody uses them',()=>{
 for(const reducedMotion of [false,true]){
  const room=createWorkroom({reducedMotion}),belt=room.group.getObjectByName('workout-0'),given=[];
  room.effects.play=(at,kind)=>given.push([kind,Math.round(at.x*2),Math.round(at.z*2)].join());
  const run=()=>{const seen=new Set();for(let i=0;i<30;i++){room.update(.1);seen.add(belt.position.z.toFixed(3));}return seen.size;};
  assert.equal(run(),1);assert.equal(given.length,0);
  room.setUsed(new Set(places.map(p=>p.cell)));
  const moved=run();
  if(reducedMotion){assert.equal(moved,1);assert.equal(given.length,0);}
  else{assert.ok(moved>10);assert.deepEqual(new Set(given.map(g=>g.split(',')[0])),new Set(['notes','drops','hearts','sparks']));}
  room.setUsed(new Set());given.length=0;run();
  if(!reducedMotion)assert.equal(run(),1);
  assert.equal(given.length,0);room.dispose();
 }
});
test('the camera sees the upper body of a worker on every standing place',()=>{
 const nav=new Navigation(),ray=new THREE.Raycaster(),view=new THREE.Vector3(1,1,1).normalize(),flat=new THREE.MeshBasicMaterial();
 const mats=Object.fromEntries(Object.keys(plain()).map(k=>[k,flat])),matte=group=>group.children.filter(m=>/:(matte)$/.test(m.name));
 for(const placed of arrangements){
  const outside=matte(deck(placed.filter(p=>!p.room)).build(mats,'deck'));
  for(const {id,rect} of roomRects){
   const solid=[...outside,...matte(roomShell(id,rect,placed.filter(p=>p.room===id)).build(mats,id))];
   for(const {asset,cell} of officeMap.furniture)if(cell[0]>=rect[0]&&cell[0]<=rect[2]&&cell[1]>=rect[1]&&cell[1]<=rect[3]){
    const kit=new Kit(0);furniture[asset].build(kit,0xffffff);const piece=kit.build(mats,asset);
    piece.position.copy({y:0,...gridToWorld(...cell)});piece.updateMatrixWorld(true);solid.push(...matte(piece));
   }
   for(const cell of nav.standing.get(id)){
    const {x,z}=cellToWorld(cell);
    for(const y of [1.5,2,2.5]){ray.set(new THREE.Vector3(x,y,z),view);assert.equal(ray.intersectObjects(solid,false).length,0,`${id} ${cell%32},${Math.floor(cell/32)} at ${y}`);}
   }
  }
 }
});
test('the workroom builds without a browser, shares few draw calls and disposes its geometry',()=>{
 for(const furnishing of [1,2,3,4,5]){
  const room=createWorkroom({reducedMotion:false,furnishing});let meshes=0,triangles=0,casting=0,lights=0,disposed=0;
  room.group.traverse(n=>{if(n.isLight)lights++;if(n.isMesh){const count=n.geometry.getAttribute('position').count/3;if(n.castShadow)casting+=count;meshes++;triangles+=count;n.geometry.addEventListener('dispose',()=>disposed++);}});
  // Phones draw this: one real light, few draw calls, and shadows from simple stand-ins only.
  assert.ok(meshes<70,`${meshes} meshes`);assert.ok(triangles<100000,`${triangles} triangles`);assert.ok(casting<20000,`${casting} casting`);assert.equal(lights,2);
  room.setRoomActivity('research',1);room.setRoomActivity('missing',1);
  for(let i=0;i<120;i++)room.update(1/60);
  const parent=new THREE.Scene();parent.add(room.group);room.dispose();
  assert.ok(disposed>=meshes);assert.equal(parent.children.length,0);
 }
});
test('a finished task sends one wave over the floor, which goes away by itself',()=>{
 const room=createWorkroom(),{group}=room.effects,before=group.children.length;
 room.effects.success({x:1,z:1});assert.equal(group.children.length,before+1);
 const wave=group.children.at(-1);assert.equal(wave.position.x,1);
 for(let i=0;i<32;i++)room.update(.05);
 assert.equal(group.children.length,before);room.dispose();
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
 for(let i=0;i<32;i++)room.update(.05);assert.equal(light(),0);
 room.effects.footstep({x:0,z:0});room.update(.05);assert.equal(light(),0);room.dispose();
});
test('a desk glows while its worker works and goes dark afterwards',()=>{
 const room=createWorkroom({reducedMotion:true}),desks=room.group.getObjectByName('desks'),lit=()=>[...desks.instanceColor.array].filter(v=>v>.2).length;
 assert.equal(desks.count,seats.filter(s=>s.room!=='lounge'&&!s.use).length);
 room.effects.work(cellToWorld(seats[0].cell));room.update(.05);assert.ok(lit()>0&&lit()<=3);
 for(let i=0;i<40;i++)room.update(.05);assert.equal(lit(),0);room.dispose();
});
test('a finished task lights up its own room for a moment, and not with reduced motion',()=>{
 for(const reducedMotion of [false,true]){
  const room=createWorkroom({reducedMotion}),level=()=>[...room.group.getObjectByName('room:glow').material.uniforms.uActivity.value];
  room.effects.success(cellToWorld(seats.find(s=>s.room==='review').cell));for(let i=0;i<9;i++)room.update(.1);
  assert.deepEqual(level().map(v=>v>.5),zones.map(id=>id==='review'&&!reducedMotion));
  for(let i=0;i<20;i++)room.update(.1);assert.ok(level().every(v=>v<.01));room.dispose();
 }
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
test('people are drawn gathering speed, rounding corners and coming to rest on their cell',()=>{
 const nav=new Navigation(),dt=STEP_SECONDS/12,top=CELL/STEP_SECONDS;assert.equal(STEP_SECONDS,.48);
 nav.sync('room',Array.from({length:12},(_,i)=>({id:`p-${i}`,zone:zones[i%6],seat:i%2===0})));
 let before=nav.actors.map(a=>nav.pose(a)),turns=0,fastest=0;
 for(let i=0;i<1500;i++){
  nav.tick(dt);const now=nav.actors.map(a=>nav.pose(a));
  now.forEach((p,n)=>{
   const old=before[n],moved=Math.hypot(p.x-old.x,p.z-old.z);fastest=Math.max(fastest,p.speed);
   assert.ok(moved<=top*dt+1e-6&&p.speed<=top+1e-6);
   if(p.state==='walking'&&old.state==='walking'&&Math.min(p.speed,old.speed)>top*.6){
    const turn=Math.abs(Math.atan2(Math.sin(p.heading-old.heading),Math.cos(p.heading-old.heading)));turns+=turn;assert.ok(turn<.3,`${turn}`);
   }
   for(let k=0;k<n;k++)assert.ok(Math.hypot(p.x-now[k].x,p.z-now[k].z)>CELL*.9);
  });
  before=now;
 }
 assert.ok(turns>1&&fastest>top*.99);
 nav.actors.forEach((a,i)=>{const at=cellToWorld(a.goal),p=before[i];assert.equal(p.state,'arrived');assert.equal(p.speed,0);assert.ok(Math.hypot(p.x-at.x,p.z-at.z)<1e-9);});
});
test('nobody stands still because of someone parked far ahead',()=>{
 const nav=new Navigation(),lounge=['pip','echo','yuna','rin','muse'],cast=['sora','noah','bolt',...lounge].map(id=>({id,zone:lounge.includes(id)?'lounge':'development',seat:true}));
 nav.sync('room',cast);run(nav,200);assert.ok(nav.actors.every(a=>a.cell===a.goal));
 nav.sync('room',cast.map(r=>r.id==='noah'?{...r,zone:'lounge'}:r.id==='pip'?{...r,zone:'development',seat:false}:r));
 const noah=nav.actors.find(a=>a.id==='noah');let still=0;
 for(let i=0;i<400;i++){nav.tick(.1);if(noah.cell!==noah.goal&&noah.next===noah.cell)still+=.1;}
 assert.ok(still<1,`${still} s`);assert.ok(nav.actors.every(a=>a.cell===a.goal));
});
test('every seat faces a desk edge at the height and distance the seated clips use',()=>{
 const pieces=new THREE.Group(),flat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
 for(const {asset,cell} of officeMap.furniture){
  const kit=new Kit(0);furniture[asset].build(kit,0xffffff);
  const group=kit.build(Object.fromEntries(Object.keys(plain()).map(k=>[k,flat])),asset);group.position.copy({y:0,...gridToWorld(...cell)});pieces.add(group);
 }
 pieces.updateMatrixWorld(true);
 const solid=pieces.children.flatMap(g=>g.children.filter(m=>/:matte$/.test(m.name))),ray=new THREE.Raycaster();
 const top=(x,z)=>{ray.set(new THREE.Vector3(x,3,z),new THREE.Vector3(0,-1,0));return ray.intersectObjects(solid,false)[0]?.point.y??0;};
 for(const {room,cell,heading,use} of seats){
  const at=cellToWorld(cell),ahead=d=>top(at.x+Math.sin(heading)*d,at.z+Math.cos(heading)*d),name=`seat ${cell%32},${Math.floor(cell/32)}`;
  assert.ok(officeMap.walkable.includes(cell),name);
  if(use)continue;
  if(room==='lounge'){assert.ok(Math.abs(ahead(.1)-SEAT_TOP)<.02&&Math.abs(ahead(.4)-SEAT_TOP)<.02&&ahead(.8)<.1,name);continue;}
  assert.ok(ahead(DESK_EDGE-.03)<.1,name);
  // Feet hang under the desk.
  for(const y of [.2,.5]){ray.set(new THREE.Vector3(at.x,y,at.z),new THREE.Vector3(Math.sin(heading),0,Math.cos(heading)));ray.far=1.15;assert.equal(ray.intersectObjects(solid,false).length,0,name);ray.far=Infinity;}
  for(const d of [.08,.25,.4])assert.ok(Math.abs(ahead(DESK_EDGE+d)-DESK_TOP)<.03,`${name}: ${ahead(DESK_EDGE+d)} at ${d}`);
 }
});
test('workers take free chairs, turn to the desk, and never cross a chair',()=>{
 const nav=new Navigation(),requests=Array.from({length:18},(_,i)=>({id:`s-${i}`,zone:zones[i%6],seat:i<12}));
 nav.sync('room',requests);
 const check=()=>{for(const a of nav.actors)assert.ok(a.next===a.cell||!chairs.has(a.next)||a.next===a.goal,`${a.id} enters a chair`);};
 run(nav,200,check);
 for(const a of nav.actors){
  const seat=seats.find(s=>s.cell===a.cell),wants=Number(a.id.slice(2))<12;
  assert.equal(a.cell,a.goal);assert.equal(a.seated,wants);assert.equal(!!seat,wants);
  if(seat){assert.equal(seat.room,a.zone);assert.equal(nav.pose(a).heading,seat.heading);}
 }
 // Standing up frees the chair, and the change alone is enough to send the worker away.
 nav.sync('room',requests.map(r=>({...r,seat:false})));run(nav,200,check);
 assert.ok(nav.actors.every(a=>!a.seated&&!chairs.has(a.cell)&&a.cell===a.goal));
});
test('without a free chair a worker stands, and every standing place is reachable without crossing chairs',()=>{
 const nav=new Navigation();nav.sync('room',Array.from({length:4},(_,i)=>({id:`r-${i}`,zone:'research',seat:true})));run(nav,200);
 assert.equal(nav.actors.filter(a=>a.seated).length,2);assert.ok(nav.actors.every(a=>a.zone==='research'&&a.cell===a.goal));
 for(const {id} of officeMap.rooms){
  const only=new Navigation();only.sync(id,[{id:'x',zone:id}]);assert.ok(only.path(only.actors[0].cell,only.actors[0].goal,chairs));
 }
});
test('a crowd that wants every chair at once still settles after changing rooms',()=>{
 const nav=new Navigation(),requests=Array.from({length:27},(_,i)=>({id:`w3-${i}`,zone:zones[i%6],seat:true}));
 nav.sync('room',requests);run(nav,150);
 requests.forEach((r,i)=>nav.moveTo(r.id,zones[(i+3)%6]));run(nav,300);
 assert.ok(nav.actors.every(a=>a.cell===a.goal));assert.equal(nav.actors.filter(a=>a.seated).length,seats.length);
});
test('crowds that sit never block each other for good',()=>{
 const jams=[];
 for(const size of [15,24,30])for(let turn=0;turn<6;turn++){
  const nav=new Navigation();
  for(let shift=0;shift<3;shift++){
   nav.sync('room',Array.from({length:size},(_,i)=>({id:`c${i}`,zone:zones[(i*5+turn+shift)%6],seat:(i+shift)%3>0})));run(nav,600);
   if(nav.actors.some(a=>a.cell!==a.goal))jams.push([size,turn,shift].join());
  }
 }
 assert.deepEqual(jams,[]);
});
test('sofa seats are entered and left only from the front',()=>{
 const nav=new Navigation(),fronts=new Map(seats.filter(s=>s.front).map(s=>[s.cell,s.front]));assert.equal(fronts.size,3);let used=0;
 const check=()=>{for(const a of nav.actors)if(a.cell!==a.next)for(const [here,there] of [[a.cell,a.next],[a.next,a.cell]])if(fronts.has(here)){assert.equal(there,fronts.get(here));used++;}};
 const ask=zone=>nav.sync('room',Array.from({length:7},(_,i)=>({id:`l-${i}`,zone:i<4?zone:'meeting',seat:true})));
 ask('lounge');run(nav,120,check);assert.equal(nav.actors.filter(a=>a.seated&&a.zone==='lounge').length,4);
 ask('review');run(nav,120,check);assert.ok(nav.actors.every(a=>a.cell===a.goal));assert.ok(used>=6);
});
test('standing up inside a room leads to a place nearby',()=>{
 for(const id of zones.filter(z=>seats.some(s=>s.room===z))){
  const nav=new Navigation();nav.sync('room',[{id:'kai',zone:id,seat:true}]);run(nav,120);const a=nav.actors[0],from=a.cell;assert.ok(a.seated);
  nav.sync('room',[{id:'kai',zone:id}]);const steps=nav.path(from,a.goal,new Set()).length;
  assert.ok(steps<=8,`${id}: ${steps} steps`);assert.equal(steps,Math.min(...nav.standing.get(id).map(c=>nav.path(from,c,new Set()).length)),id);run(nav,20);assert.equal(a.cell,a.goal);
 }
});
test('the arcade machine is a place to play, within reach, and used now and then',()=>{
 const place=seats.find(s=>s.use==='play'),at=cellToWorld(place.cell),kit=new Kit(0);decorate(kit,'lounge',roomRects.find(r=>r.id==='lounge').rect);
 const group=kit.build(Object.fromEntries(Object.keys(plain()).map(k=>[k,new THREE.MeshBasicMaterial({side:THREE.DoubleSide})])),'decor');group.updateMatrixWorld(true);
 const ray=new THREE.Raycaster(new THREE.Vector3(at.x,3,at.z-.735),new THREE.Vector3(0,-1,0));
 assert.equal(place.heading,Math.PI);assert.ok(Math.abs(ray.intersectObject(group,true)[0].point.y-1.19)<.05);
 let playing=0;
 for(let i=0;i<30;i++){
  const nav=new Navigation();nav.sync('room',[{id:`p-${i}`,zone:'lounge',seat:true}]);run(nav,60);const a=nav.actors[0];
  assert.ok(a.seated);assert.equal(a.use,a.cell===place.cell?'play':undefined);playing+=Number(!!a.use);
  nav.sync('room',[{id:a.id,zone:'lounge'}]);assert.equal(a.use,undefined);
 }
 assert.ok(playing>3&&playing<18,`${playing} of 30`);
});
test('idle people visit the stations, one at a time, and come back',()=>{
 const uses=['play','water','music','drink','workout','pet','observe'],nav=new Navigation(),used=new Set(),cast=Array.from({length:9},(_,i)=>({id:`w-${i}`,zone:'lounge',seat:true,uses}));
 const check=()=>{for(const a of nav.actors){assert.ok(a.next===a.cell||!chairs.has(a.next)||a.next===a.goal);if(a.use){used.add(a.use);const at=[...seats,...places].find(s=>s.cell===a.cell);assert.equal(at.use,a.use);assert.equal(nav.pose(a).heading,at.heading);}}};
 nav.sync('room',cast);run(nav,200,check);
 for(let i=0;i<120;i++){nav.wander(cast[i%9].id);run(nav,12,check);}
 run(nav,200,check);assert.ok(nav.actors.every(a=>a.cell===a.goal));assert.deepEqual([...used].sort(),[...uses].sort());
 assert.ok(!places.some(s=>seats.some(c=>c.cell===s.cell)));
});
test('a group finds its floor, and the corridor stays open',()=>{
 const nav=new Navigation(),cast=Array.from({length:8},(_,i)=>({id:`g-${i}`,zone:'lounge',seat:true}));
 nav.sync('room',cast);run(nav,200);
 for(const [clip,ways] of Object.entries(floors))for(const floor of ways){
  assert.ok(floor.every(c=>nav.open.includes(c)&&!officeMap.hidden.includes(c)),clip);
  const others=cast.slice(5).map(({id})=>nav.actors.find(a=>a.id===id).goal),free=floor.filter(c=>!others.includes(c)),came=nav.gather(cast.slice(0,5).map(r=>r.id),floor,1);run(nav,120);
  assert.ok((came.length||!free.length)&&came.length<=free.length);
  assert.ok(came.every(id=>{const a=nav.actors.find(a=>a.id===id);return a.cell===a.goal&&(floor.includes(a.cell)||clip!=='exercise');}));
  for(const c of chairs)assert.ok(nav.path(officeMap.spawn[0],c,new Set(floor))||clip!=='exercise',`${c}`);
  for(const id of came)nav.dismiss(id);run(nav,120);assert.ok(nav.actors.every(a=>a.cell===a.goal));
 }
 const before=nav.actors.map(a=>a.goal);assert.deepEqual(nav.gather(['g-0','g-1'],floors.dance[0].slice(0,1),2),[]);assert.deepEqual(nav.actors.map(a=>a.goal),before);
});
test('whoever steps aside on the way still gets to the group',()=>{
 // Every four of ten who sit and stand close together set out at the same time.
 for(let turn=0;turn<40;turn++){
  const nav=new Navigation(),cast=Array.from({length:10},(_,i)=>({id:`s${turn}-${i}`,zone:'lounge',seat:true}));nav.sync('room',cast);run(nav,150);
  const ids=[0,1,2,3].map(i=>cast[(i*(1+turn%3)+turn)%10].id),came=nav.gather([...new Set(ids)],floors.exercise[turn%2],3);
  run(nav,120);assert.ok(came.every(id=>floors.exercise[turn%2].includes(nav.actors.find(a=>a.id===id).cell)&&!nav.strayed(id)),`${turn}`);
 }
});
test('when every place is taken two people change over, and nobody gets stuck',()=>{
 const uses=['play','water','music','drink','workout','pet','observe'],nav=new Navigation(),cast=Array.from({length:18},(_,i)=>({id:`t-${i}`,zone:'lounge',seat:true,uses})),used=new Map(cast.map(({id})=>[id,new Set()]));
 nav.sync('room',cast);run(nav,300);
 let trades=0;
 for(let i=0;i<200;i++){
  const id=cast[i%18].id,other=cast[(i+1+Math.floor(i/18)*5)%18].id;
  trades+=Number(nav.trade(id,other));
  run(nav,30,()=>{for(const a of nav.actors){assert.ok(nav.actors.filter(b=>b.cell===a.cell).length===1);if(a.use)used.get(a.id).add(a.use);}});
 }
 run(nav,300);assert.ok(trades>40,`${trades}`);assert.ok(nav.actors.every(a=>a.cell===a.goal));assert.ok([...used.values()].every(s=>s.size),[...used].map(([id,s])=>id+s.size).join());
 // Someone at work is not sent to the coffee machine.
 nav.sync('room',cast.map((r,i)=>i?r:{id:r.id,zone:'development',seat:true}));run(nav,200);assert.ok(cast.slice(1).every(({id})=>!nav.trade(cast[0].id,id)));
});
test('a place for two takes both or nobody',()=>{
 const [{cell:west},{cell:east}]=places.filter(p=>p.use==='pingpong');
 const nav=new Navigation(),cast=['a','b','c','d'].map(id=>({id,zone:'lounge',seat:true,uses:['pingpong','drink']})),at=id=>nav.actors.find(a=>a.id===id);
 nav.sync('room',cast);run(nav,120);
 for(let i=0;i<20;i++){nav.wander(cast[i%4].id);run(nav,20);assert.ok(nav.actors.every(a=>a.cell!==west&&a.cell!==east));}
 assert.equal(nav.pair('a','a'),false);assert.ok(nav.pair('a','b'));assert.equal(nav.pair('c','d'),false);run(nav,60);
 assert.deepEqual([at('a').cell,at('b').cell].sort(),[west,east]);assert.equal(nav.opposite('a').id,'b');assert.equal(nav.opposite('b').id,'a');assert.equal(nav.opposite('c'),undefined);
 assert.equal(Math.abs(at('a').heading-at('b').heading),Math.PI);
 // One is called to work, and the other does not stay alone.
 nav.sync('room',cast.map(r=>r.id==='a'?{id:'a',zone:'development',seat:true}:r));run(nav,120);
 assert.ok(nav.actors.every(a=>a.goal!==west&&a.goal!==east&&a.cell===a.goal));
 nav.sync('room',cast);run(nav,60);assert.ok(nav.pair('b','a'));run(nav,60);nav.part('a');nav.part('b');run(nav,60);assert.ok(nav.actors.every(a=>a.cell!==west&&a.cell!==east));
});
test('every chair and station can be reached without crossing another one',()=>{
 const nav=new Navigation();
 for(const c of chairs)assert.ok(nav.path(officeMap.spawn[0],c,new Set()),`${c}`);
 assert.ok(officeMap.spawn.every(c=>!chairs.has(c)));
});
test('the ball flies over the net, bounces on the other half and returns',()=>{
 const room=createWorkroom(),ball=room.group.getObjectByName('ball'),[a,b]=places.filter(p=>p.use==='pingpong').map(p=>cellToWorld(p.cell)),net=(a.x+b.x)/2,rest=ball.position.clone();
 const at=share=>{room.setRally(share);return ball.position.clone();};
 assert.ok(at(0).x-a.x<1&&b.x-at(1/16).x<1);assert.ok(at(.999).distanceTo(at(0))<.1);
 for(let n=0;n<16;n++){
  const start=n/16;
  let low=9,where=0;
  for(let i=0;i<=200;i++){const p=at(start+i/200/16.001);if(Math.abs(p.x-net)<.05)assert.ok(p.y>.875+.09,`net ${p.y}`);if(p.y<low){low=p.y;where=p.x;}}
  assert.ok(low>.75&&low<.85);assert.ok(n%2?where<net:where>net);
 }
 assert.ok(at(null).equals(rest));room.setReducedMotion(true);assert.ok(at(.3).equals(rest));room.dispose();
});
test('nobody sits in front of whoever stands at the board',()=>{
 const nav=new Navigation(),ids=['a','b','c','d'],{cell,clear}=places.find(p=>p.use==='present');
 const ask=who=>nav.sync('room',ids.map(id=>({id,zone:'meeting',seat:id!==who,uses:id===who?['present']:[]})).sort((a,b)=>a.uses.length-b.uses.length));
 ask();run(nav,120);assert.ok(nav.actors.some(a=>a.cell===clear));
 for(const who of ids){ask(who);run(nav,120);assert.equal(nav.actors.find(a=>a.cell===cell)?.id,who);assert.ok(nav.actors.every(a=>a.cell!==clear&&a.cell===a.goal));assert.equal(nav.actors.filter(a=>a.seated).length,4);}
 ask();run(nav,120);assert.equal(nav.actors.filter(a=>a.seated).length,4);
});
test('someone at a chair or a station stays when there is nowhere else to go',()=>{
 const nav=new Navigation();nav.sync('room',[{id:'a',zone:'development',seat:true}]);run(nav,120);assert.equal(nav.wander('a'),false);assert.ok(nav.actors[0].seated);
 // Desks are never given up for a station that was not asked for.
 nav.sync('room',[{id:'a',zone:'operations',uses:['repair']}]);run(nav,120);assert.equal(nav.actors[0].use,'repair');assert.ok(nav.wander('a'));run(nav,60);assert.ok(!nav.actors[0].seated);
});
test('someone stuck turns the lights of that room red until it is solved',()=>{
 for(const reducedMotion of [false,true]){
  const room=createWorkroom({reducedMotion}),alarm=()=>room.group.getObjectByName('room:glow').material.uniforms.uAlarm.value;
  room.effects.ring('a','alert',cellToWorld(seats.find(s=>s.room==='review').cell));room.effects.ring('b','work',cellToWorld(seats[0].cell));
  let most=0;for(let i=0;i<60;i++){room.update(.05);most=Math.max(most,alarm()[zones.indexOf('review')]);}
  assert.ok(most>.7);assert.ok(alarm().every((v,i)=>zones[i]==='review'||v===0));
  room.effects.ring('a','work',cellToWorld(seats[4].cell));for(let i=0;i<60;i++)room.update(.05);assert.ok(alarm().every(v=>v<.01));room.dispose();
 }
});
test('the world below follows the time of day',()=>{
 const at=hour=>{const room=createWorkroom({hour}),{uNight,uDusk}=room.group.getObjectByName('backdrop').material.uniforms,seen=[uNight.value,uDusk.value];room.dispose();return seen;};
 assert.deepEqual(at(12),[0,0]);assert.deepEqual(at(0),[1,0]);assert.deepEqual(at(23.9),[1,0]);
 for(const h of [6.5,18.2]){const [night,dusk]=at(h);assert.ok(night>.2&&night<.8&&dusk===1);}
});
test('whoever stands up takes a place where nobody hides them',()=>{
 for(const [zone,count] of [['development',4],['review',3],['research',2],['meeting',4]])for(let who=0;who<count;who++){
  const nav=new Navigation(),cast=Array.from({length:count},(_,i)=>({id:`${zone}-${i}`,zone,seat:true}));nav.sync('room',cast);run(nav,120);
  nav.sync('room',cast.map((r,i)=>i===who?{...r,seat:false}:r));run(nav,60);
  const at=nav.actors.map(a=>{assert.equal(a.cell,a.goal);return cellToWorld(a.cell);}),me=at[who];
  // On the screen: metres to the side, and metres towards the viewer.
  at.forEach((o,i)=>{if(i===who)return;const side=Math.abs(o.x-me.x-(o.z-me.z))/Math.SQRT2,near=Math.abs(o.x-me.x+o.z-me.z)/Math.SQRT2;assert.ok(side>1.2||near>3.5,`${zone} ${who} behind ${i}: ${side} ${near}`);});
 }
});
test('the quick box shapes match the boxes of three.js',()=>{
 for(const [size,round] of [[[1,2,3],0],[[1.5,.9,3.4],.35],[[.5,.12,2],.02]]){
  const shape=boxShape(size,round),box=round?new RoundedBoxGeometry(...size,1,round):new THREE.BoxGeometry(...size).toNonIndexed();
  for(const name of ['position','normal']){
   const wanted=box.getAttribute(name).array;assert.equal(shape[name].length,wanted.length);
   assert.ok(shape[name].every((v,i)=>Math.abs(v-wanted[i])<1e-6),`${name} of ${size}`);
  }
 }
});
test('baking places shapes and keeps only the faces that are asked for',()=>{
 const baker=new Baker(['position','normal','color','room']),place=new THREE.Matrix4().makeRotationY(Math.PI/2).setPosition(5,1,0);
 baker.add(boxShape([2,2,4],0),place,new THREE.Color(1,.5,0),3);
 baker.add(boxShape([1,.1,1],0),new THREE.Matrix4(),new THREE.Color(),0,undefined,.08);
 const all=baker.geometry(),up=baker.geometry(new THREE.Vector3(0,1,0));all.computeBoundingBox();
 assert.equal(all.getAttribute('position').count,36);assert.equal(up.getAttribute('position').count,6);
 const {min,max}=all.boundingBox;[3,0,-1].forEach((v,i)=>assert.ok(Math.abs(min.toArray()[i]-v)<1e-6));[7,2,1].forEach((v,i)=>assert.ok(Math.abs(max.toArray()[i]-v)<1e-6));
 assert.ok(up.getAttribute('normal').array.every((v,i)=>Math.abs(v-(i%3===1?1:0))<1e-6));
 assert.deepEqual([...up.getAttribute('color').array.slice(0,3)],[1,.5,0]);assert.equal(up.getAttribute('room').getX(0),3);
});
/** Plain boxes of every mount and many sizes. */
const samples=Array.from({length:300},(_,i)=>{
 const mount=['stand','hang','top','floor','stand'][i%5],part=i*37%101/101,from=(a,b)=>a+(b-a)*part;
 const size=mount==='stand'?[from(.5,3.2),[.9,2.2,1.4,2.8][i%4],from(.4,.85)]:mount==='hang'?[from(.4,3),from(.3,1.6),.2]:mount==='top'?[from(.2,1.6),.6,.5]:[i%2?1.4:3,1.5,1.4];
 return {id:`${i}`,name:'',kind:`${i%23}`,mount,size,...(mount==='stand'&&size[1]===.9?{top:[.9,size[0],size[2]]}:{}),
  build(k){k.box(size,[0,0,mount==='stand'||mount==='hang'?size[2]/2:0],0xffffff);}};
});
test('an arrangement is the same for one seed, differs for another, and never repeats a piece',()=>{
 const plan=seed=>arrange(samples,taken,deckSpots,seed),list=plan(1).map(p=>[p.piece.id,p.x,p.y,p.z]);
 assert.deepEqual(plan(1).map(p=>[p.piece.id,p.x,p.y,p.z]),list);assert.notDeepEqual(plan(2).map(p=>[p.piece.id,p.x,p.y,p.z]),list);
 const seen=new Set();
 for(let seed=0;seed<200;seed++){const ids=plan(seed).map(p=>p.piece.id);assert.equal(new Set(ids).size,ids.length);assert.ok(ids.length>30,`${ids.length} pieces`);ids.forEach(i=>seen.add(i));}
 assert.ok(seen.size>samples.length*.95,`${seen.size} seen`);
});
test('placed pieces keep off doorways, signs and each other',()=>{
 for(let seed=0;seed<200;seed++){
  const plan=arrange(samples,taken,deckSpots,seed).filter(p=>p.room&&p.piece.mount!=='top');
  const boxes=plan.map(({piece:{size:[w,h]},room,x,y,z,turn})=>({wall:room+(turn?'west':'north'),from:(turn?z:x)-w/2,to:(turn?z:x)+w/2,low:y,high:y+h}));
  for(const {id,rect:[left,top]} of roomRects){
   const a=gridToWorld(left,top);
   for(const t of taken[id])if(t.hangs){const at=(t.wall==='north'?a.x:a.z)+t.at;boxes.push({wall:id+t.wall,from:at-t.width/2,to:at+t.width/2,low:1.12,high:2.9});}
  }
  boxes.forEach((p,i)=>boxes.slice(i+1).forEach(q=>assert.ok(p.wall!==q.wall||p.to<=q.from+1e-6||q.to<=p.from+1e-6||p.high<=q.low||q.high<=p.low,`seed ${seed}: ${JSON.stringify([p,q])}`)));
  for(const {room,x,z,piece,turn} of plan)for(const cell of officeMap.doors){
   const at=cellToWorld(cell),[w]=piece.size,along=turn?Math.abs(at.z-z):Math.abs(at.x-x),across=turn?Math.abs(at.x-x):Math.abs(at.z-z);
   assert.ok(across>CELL||along>=CELL/2+w/2,`${room} blocks door ${cell}`);
  }
 }
});
