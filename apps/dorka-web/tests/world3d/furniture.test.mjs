import {test} from 'node:test';import assert from 'node:assert/strict';
import * as THREE from 'three';
import {piece,pieces} from '../../src/world3d/furniture/index.ts';
import {Kit} from '../../src/world3d/room/kit.ts';
import {roomRects} from '../../src/world3d/room/index.ts';

const materials=Object.fromEntries(['matte','glass','glow','screen','light','shadow','ink'].map(k=>[k,new THREE.MeshBasicMaterial()]));
// Triangles that the fixed camera can see, outlines included. The whole room has a budget of 100,000.
const budget={stand:500,floor:500,hang:250,top:130,rug:175};
const limits={stand:[3.2,2.8,.85],floor:[1.4,2.5,1.4],hang:[3,1.6,.25],top:[1.6,.7,.55],rug:[4.5,.05,3.5]};
const look={accent:0x5cc4b8,glow:0x45e6d3};
const drawn=p=>{const kit=new Kit(0);kit.inked=true;p.build(kit,look);return kit;};
const built=pieces.map(p=>({p,meshes:drawn(p).build(materials,'x').children.filter(m=>!/:(ink|shadow|light)$/.test(m.name))}));

test('there are more than a thousand pieces, and each has an id, a name and a shape of its own',()=>{
 assert.ok(pieces.length>=1000,`${pieces.length} pieces`);
 assert.equal(new Set(pieces.map(p=>p.id)).size,pieces.length);
 assert.equal(new Set(pieces.map(p=>p.name)).size,pieces.length);
 // Colours are left out on purpose: a repainted copy does not count as another piece.
 const shapes=new Map();
 for(const {p,meshes} of built){
  const key=meshes.map(m=>m.name+[...m.geometry.getAttribute('position').array].map(v=>v.toFixed(2)).join()).join();
  assert.equal(shapes.get(key),undefined,`${p.id} has the same shape as ${shapes.get(key)}`);shapes.set(key,p.id);
 }
 for(const p of pieces)assert.equal(piece(p.id),p);
});
test('every piece stays inside its stated size, and that size fits its place',()=>{
 for(const {p,meshes} of built){
  const all=new THREE.Box3();for(const m of meshes)all.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position')));
  const [w,h,d]=p.size,back=p.mount==='stand'||p.mount==='hang'?0:-d/2,slack=.015;
  for(const [name,over] of Object.entries({left:-w/2-all.min.x,right:all.max.x-w/2,below:-all.min.y,above:all.max.y-h,behind:back-all.min.z,front:all.max.z-back-d}))
   assert.ok(over<=slack,`${p.id} sticks out ${name} by ${over.toFixed(3)}`);
  const most=p.mount==='floor'&&w>1.4?[3,2.5,1.4]:limits[p.mount];
  p.size.forEach((v,i)=>assert.ok(v>0&&v<=most[i]+1e-9,`${p.id} is ${p.size.join(' x ')}`));
 }
});
test('no piece asks the camera for more triangles than its kind of place allows',()=>{
 for(const p of pieces){
  const seen=Kit.assemble([['x',drawn(p)]],materials).children.filter(m=>!/caster|shadow|light/.test(m.name)).reduce((n,m)=>n+m.geometry.getAttribute('position').count/3,0);
  assert.ok(seen>0&&seen<=budget[p.mount],`${p.id} shows ${seen} triangles`);
 }
});
test('pieces that name rooms name real ones, and free tops are inside the piece',()=>{
 const rooms=new Set(roomRects.map(r=>r.id));
 for(const p of pieces){
  for(const room of p.rooms??[])assert.ok(rooms.has(room),`${p.id} names ${room}`);
  if(p.top)assert.ok(['stand','floor'].includes(p.mount)&&p.top[0]<=p.size[1]&&p.top[1]<=p.size[0]&&p.top[2]<=p.size[2],p.id);
 }
});
