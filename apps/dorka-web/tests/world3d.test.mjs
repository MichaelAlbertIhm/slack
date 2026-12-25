import {signSide} from '../src/world3d/engine/emote.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Animator} from '../src/world3d/engine/animator.ts';
import {resolveClip} from '../src/world3d/engine/contract.ts';
import {Actor} from '../src/world3d/engine/actor.ts';
import {AssetLibrary} from '../src/world3d/engine/library.ts';
import {Gaze} from '../src/world3d/engine/gaze.ts';
import {addCoarse,castCoarse,readSmall,showFar} from '../src/world3d/engine/lod.ts';
import {fitClip,readRig} from '../src/world3d/engine/rig.ts';
import {Springs,weighSprings} from '../src/world3d/engine/springs.ts';
import {workerStatus} from '../src/world3d/engine/status.ts';
import {outline,stylize} from '../src/world3d/engine/toon.ts';
import {character,clipScene,clips,glb,joints,manifest,skeleton} from './world3d/stand-in.mjs';
import {check,checkManifest,parse} from './world3d/validate-3d-assets.mjs';

const set=()=>new Map(clips().map(clip=>[clip.name,{clip,info:manifest.clips[clip.name]}]));
const actor=()=>{const scene=clipScene();return {scene,animator:new Animator(scene,set())};};
const weights=a=>a.layers.map(l=>l.action.getEffectiveWeight());
const url=data=>'data:model/gltf-binary;base64,'+data.toString('base64');

test('two people at one game stay half a loop apart',()=>{
  const two=[actor(),actor()].map(a=>a.animator),{duration}=set().get('talk').clip,time=a=>a.layers.at(-1).action.time;
  for(const a of two)a.play('idle');
  two[0].play('talk');two[0].update(0.3);two[1].play('talk');
  for(let clock=5;clock<9;clock+=0.05){
    two.forEach((a,i)=>{a.keepTime('talk',clock-0.05,i/2);a.update(0.05);});
    const apart=((time(two[1])-time(two[0]))%duration+duration)%duration;
    assert.ok(Math.abs(apart-duration/2)<1e-6,`${apart} of ${duration}`);
  }
});
test('states map to the same clips as the native worker status',()=>{
  const room=(state,result,more={})=>({tasks:[{id:'t',agent_id:'a',state,result}],approvals:[],collaborations:[],...more});
  const clip=(...args)=>workerStatus(room(...args),'a','개발').clip;
  assert.equal(clip('running',null),'work');
  assert.equal(clip('running',{activity:'searching'}),'inspect');
  assert.equal(clip('running',{activity:'speaking'}),'talk');
  assert.equal(clip('running',{phase:'sending'}),'deliver');
  assert.equal(clip('running',{phase:'approval_required'}),'blocked');
  assert.equal(clip('stop_requested',null),'blocked');
  assert.equal(clip('queued',null),'wait');
  assert.equal(clip('completed',null),'success');
  assert.equal(clip('failed',null),'blocked');
  assert.equal(clip('stopped',null),'offline');
  assert.equal(clip('running',null,{approvals:[{id:'p',task_id:'t'}]}),'blocked');
  assert.equal(workerStatus(room('running',null),'a','자료 조사').zone,'research');
  assert.equal(workerStatus(room('running',null),'a','개발',false).clip,'offline');
  assert.equal(workerStatus(room('running',null),'someone else','개발').clip,'idle');
});
test('missing optional clips use their fallback, then idle',()=>{
  const has=name=>['idle','talk'].includes(name);
  assert.equal(resolveClip('deliver',has),'talk');
  assert.equal(resolveClip('wait',has),'idle');
  assert.equal(resolveClip('inspect',has),'idle');
  assert.equal(resolveClip('nap',has),'idle');
});
test('a success at a desk is celebrated on the chair, elsewhere on the floor',()=>{
  const clips=set(),named=(name,like,info)=>{const clip=clips.get(like).clip.clone();clip.name=name;clips.set(name,{clip,info});};
  named('desk','work',{loop:true,exit:'desk_out'});named('desk_out','success',{loop:false});named('cheer','success',{loop:false});
  const shown=(from,has=true)=>{
    const kept=new Map(clips);
    if(!has)kept.delete('cheer');
    const animator=new Animator(clipScene(),kept);
    animator.play(from);animator.update(0.1);animator.play('success');animator.update(0.1);
    return [animator.current,animator.layers.at(-1).action.getClip().name];
  };
  assert.deepEqual(shown('desk'),['success','cheer']);
  assert.deepEqual(shown('idle'),['success','success']);
  assert.deepEqual(shown('desk',false),['desk_out','desk_out']);
});
test('interrupted fades keep the weights at 1 and never jump the pose',()=>{
  const {scene,animator}=actor(),arm=scene.getObjectByName('leftUpperArm'),before=new THREE.Quaternion();
  animator.play('idle');animator.update(0);
  const states=['walk','idle','work','walk','blocked','talk','success','idle','walk','inspect'];
  let largest=0;
  for(let frame=0;frame<600;frame++){
    if(frame%7===0)animator.play(states[frame/7%states.length]);
    before.copy(arm.quaternion);
    animator.update(1/60);
    const sum=weights(animator).reduce((a,b)=>a+b,0);
    assert.ok(Math.abs(sum-1)<1e-6,`weights add up to ${sum}`);
    largest=Math.max(largest,before.angleTo(arm.quaternion));
  }
  assert.ok(largest<0.5,`pose jumped ${largest} rad in one frame`);
});
test('a one-shot plays once, returns to idle and does not repeat for the same state',()=>{
  const {animator}=actor();
  animator.play('work');animator.update(0.1);
  assert.deepEqual(animator.props,['laptop']);
  animator.play('success');animator.update(0.1);
  assert.equal(animator.current,'success');
  assert.deepEqual(animator.props,[]);
  for(let i=0;i<120;i++){animator.play('success');animator.update(1/60);}
  assert.equal(animator.current,'idle');
  assert.equal(animator.layers.length,1);
});
test('a worker that was already done starts in idle',()=>{
  const {animator}=actor();
  animator.play('success');
  assert.equal(animator.current,'idle');
});
test('reduced motion shows the pose of each state without movement',()=>{
  const {scene,animator}=actor(),arm=scene.getObjectByName('leftUpperArm');
  animator.play('idle');animator.freeze(true);animator.play('work');
  const pose=arm.quaternion.clone();
  assert.ok(pose.angleTo(new THREE.Quaternion())>0.5);
  for(let i=0;i<30;i++)animator.update(1/30);
  assert.ok(pose.angleTo(arm.quaternion)<1e-6);
  animator.play('success');
  assert.equal(animator.current,'idle');
});
const seated=()=>{
  const map=set(),scene=clipScene(),{clip}=map.get('success');
  for(const name of ['sit','stand']){
    const copy=clip.clone();copy.name=name;
    map.set(name,{clip:copy,info:{loop:false}});
  }
  map.get('work').info={...map.get('work').info,enter:'sit',exit:'stand'};
  return {scene,animator:new Animator(scene,map,0.5)};
};
const until=(animator,name)=>{for(let i=0;i<300;i++){if(animator.current===name)return;animator.update(1/60);}assert.fail(`${name} never came, still ${animator.current}`);};
test('a state plays its enter clip, its loop from the start, and its exit clip',()=>{
  const {animator}=seated();
  animator.play('idle');animator.update(0.5);
  animator.play('work');
  assert.equal(animator.current,'sit');
  assert.deepEqual(animator.props,['laptop']);
  until(animator,'work');
  assert.equal(animator.layers.at(-1).action.time,0);
  animator.update(1);
  animator.play('talk');
  assert.equal(animator.current,'stand');
  assert.equal(animator.leaving,true);
  assert.deepEqual(animator.props,['laptop']);
  animator.play('inspect');
  until(animator,'inspect');
  assert.equal(animator.leaving,false);
  assert.deepEqual(animator.props,[]);
});
test('loops that share a chair change over without standing up',()=>{
  const {animator}=seated(),shared={loop:true,enter:'sit',exit:'stand'};
  animator.clips.get('talk').info=shared;animator.clips.get('inspect').info=shared;
  animator.play('idle');animator.update(0.5);
  animator.play('talk');
  animator.play('inspect');
  assert.equal(animator.current,'sit','a change of mind on the way down does not sit twice');
  until(animator,'inspect');
  animator.play('talk');
  assert.equal(animator.current,'talk');
  assert.equal(animator.leaving,false);
  animator.play('idle');
  assert.equal(animator.current,'stand');
});
test('a body that already moves skips the exit clip, and changes of mind keep the pose smooth',()=>{
  const {animator}=seated();
  animator.play('work');animator.update(0.1);
  assert.equal(animator.current,'work','a worker already at work does not sit down again');
  animator.play('idle');
  assert.equal(animator.leaving,true);
  animator.play('walk',true);
  assert.equal(animator.current,'walk');
  assert.equal(animator.leaving,false);

  const {scene,animator:busy}=seated(),arm=scene.getObjectByName('leftUpperArm'),before=new THREE.Quaternion();
  busy.play('idle');busy.update(0);
  let largest=0;
  for(let frame=0;frame<900;frame++){
    if(frame%5===0)busy.play(['work','idle','talk','work','success'][frame/5%5],frame%3===0);
    before.copy(arm.quaternion);busy.update(1/60);
    largest=Math.max(largest,before.angleTo(arm.quaternion));
    assert.ok(Math.abs(weights(busy).reduce((a,b)=>a+b,0)-1)<1e-6);
  }
  assert.ok(largest<0.5,`pose jumped ${largest} rad in one frame`);
});
test('the head turns towards a listener on top of the clip, without drifting',()=>{
  const {scene,animator}=actor(),head=scene.getObjectByName('head'),gaze=new Gaze(scene,()=>0.5);
  const facing=new THREE.Vector3(),q=new THREE.Quaternion();
  const run=(target,clip='talk')=>{
    for(let i=0;i<180;i++){gaze.release();animator.update(1/60);gaze.update(1/60,clip,scene,target);}
    scene.updateMatrixWorld(true);
    return facing.set(0,0,1).applyQuaternion(head.getWorldQuaternion(q)).x;
  };
  animator.play('talk');
  assert.ok(run({x:5,z:5})>0.5,'left is +X');
  assert.ok(run({x:-5,z:5})<-0.5);
  assert.ok(Math.abs(run({x:0,z:-5}))<0.2,'does not look behind its back');
  // The camera stands at +X+Z, 45 degrees to the left of this body.
  const seated=Math.atan2(run({x:-5,z:1},'gossip'),facing.z);
  assert.ok(Math.abs(seated-Math.PI/4)<0.75,`a seated face is ${seated-Math.PI/4} rad off the camera`);
});
test('a signature clip replaces the shared one for its character only',async()=>{
  const waddle=clips()[1].clone();waddle.name='walk_pip';waddle.duration=0.4;
  const body=url(await glb(character())),motion=url(await glb(clipScene(),[waddle,...clips()]));
  const library=new AssetLibrary({characters:{pip:body,sora:body},clips:motion,manifest:{version:1,clips:{...manifest.clips,walk_pip:{loop:true,speed:1.2}}}});
  const [pip,sora]=await Promise.all([library.character('pip'),library.character('sora')]);
  assert.equal(pip.clips.get('walk').info.speed,1.2);
  assert.equal(pip.clips.has('walk_pip'),false);
  assert.equal(sora.clips.get('walk').info.speed,1.9);
});
test('clips made for one body replace the shared ones and are not scaled',async()=>{
  const walk=clips()[1].clone();walk.duration=0.4;
  const body=url(await glb(character())),motion=url(await glb(clipScene(),clips())),own=url(await glb(clipScene(),[walk]));
  const library=new AssetLibrary({characters:{pip:body,sora:body},clips:motion,manifest,own:{pip:{clips:own,manifest:{version:1,clips:{walk:{loop:true,speed:1.2}}}}}});
  const [pip,sora]=await Promise.all([library.character('pip'),library.character('sora')]);
  assert.equal(pip.clips.get('walk').info.speed,1.2);
  assert.equal(pip.clips.size,sora.clips.size);
  assert.equal(sora.clips.get('walk').info.speed,1.9);
});
test('pastimes arrive after the characters and replace the shared clips',async()=>{
  const walk=clips()[1].clone();walk.duration=0.4;
  const body=url(await glb(character())),motion=url(await glb(clipScene(),clips())),later=url(await glb(clipScene(),[walk]));
  const library=new AssetLibrary({characters:{pip:body,sora:body},clips:motion,manifest,pastimes:{pip:{clips:later,manifest:{version:1,clips:{walk:{loop:true,speed:1.2}}}}}});
  const [pip,sora]=await Promise.all([library.character('pip'),library.character('sora')]);
  assert.equal(pip.clips.get('walk').info.speed,1.9);
  await library.pastimes;
  assert.equal(pip.clips.get('walk').info.speed,1.2);
  assert.equal(sora.clips.get('walk').info.speed,1.9);
});
test('clips.json may only name one-shots around loops',()=>{
  const names=Object.keys(manifest.clips);
  assert.deepEqual(checkManifest(manifest,names),[]);
  const broken={version:1,clips:{...manifest.clips,work:{loop:true,enter:'talk',exit:'nope'}}};
  assert.deepEqual(checkManifest(broken,names),['enter of work must name a one-shot','exit of work must name a one-shot']);
});
test('walk rate follows ground speed',()=>{
  const {animator}=actor();
  animator.play('walk');
  animator.setWalkSpeed(3.8,1);animator.update(0.1);
  assert.ok(Math.abs(animator.layers[0].action.time-0.2)<1e-6);
});
test('clips fit bodies of another size, and foreign tracks are dropped',()=>{
  const source=readRig(clipScene()),scene=new THREE.Group();
  scene.add(skeleton(0.5).get('root'));
  const target=readRig(scene),clip=clips()[6];
  clip.tracks.push(new THREE.NumberKeyframeTrack('spring_hair.quaternion',[0],[0,0,0,1]));
  const fitted=fitClip(clip,source,target),hips=fitted.tracks.find(t=>t.name==='hips.position').values;
  assert.ok(Math.abs(hips[1]-joints.hips[1]/2)<1e-6);
  assert.ok(Math.abs(Math.max(...hips.filter((_,i)=>i%3===1))-(joints.hips[1]+0.22)/2)<1e-3);
  assert.ok(!fitted.tracks.some(t=>t.name.startsWith('spring_')));
  assert.ok(Math.abs(clip.tracks.find(t=>t.name==='hips.position').values[1]-joints.hips[1])<1e-6,'the shared clip is untouched');
});
test('short characters still sit on top of the chair',()=>{
  const rig=hip=>({hipHeight:hip,bones:new Map([['hips',{position:new THREE.Vector3(0,hip,0)}]])});
  const clip=new THREE.AnimationClip('sit',2,[new THREE.VectorKeyframeTrack('hips.position',[0,1,2],[0,0.4,0, 0,0.5,0.1, 0,0.44,0.2])]);
  const ends=chair=>{const v=fitClip(clip,rig(0.4),rig(0.2),chair).tracks[0].values;return [v[1],v[2],v[7],v[8]].map(n=>+n.toFixed(3));};
  assert.deepEqual(ends(),[0.2,0,0.22,0.1]);
  assert.deepEqual(ends('on'),[0.4,0,0.44,0.2]);
  assert.deepEqual(ends('down'),[0.2,0,0.44,0.2]);
  assert.deepEqual(ends('off'),[0.4,0,0.22,0.1]);
});
test('a model can bring a version with fewer triangles for small sizes',async()=>{
  const geometry=new THREE.BoxGeometry(),mesh=new THREE.Mesh(geometry),full=geometry.index.count;
  geometry.userData.coarse=7;
  await readSmall(mesh,async accessor=>new THREE.BufferAttribute(new Uint16Array(accessor===7?[0,1,2]:[]),1));
  addCoarse(geometry);
  showFar(mesh,true);
  const {start,count}=geometry.drawRange;
  assert.deepEqual(Array.from(geometry.index.array).slice(start,start+count),[0,1,2]);
  castCoarse(mesh);
  mesh.onBeforeShadow();
  assert.notEqual(geometry.drawRange.start,start);
  mesh.onAfterShadow();
  assert.equal(geometry.drawRange.start,start);
  showFar(mesh,false);
  assert.deepEqual({...geometry.drawRange},{start:0,count:full});
});
test('props come out when a standing worker changes state',()=>{
  const scene=clipScene(),laptop=new THREE.Object3D();
  laptop.name='prop_laptop';
  scene.getObjectByName('rightHand').add(laptop);
  const worker=new Actor('a','sora'),place={x:0,z:0,heading:0,speed:0};
  worker.wear({scene,clips:set(),height:1.6});
  const run=()=>{for(let i=0;i<20;i++){worker.move(place,0.05);worker.animate(0.05,true);}};
  run();
  assert.equal(laptop.visible,false);
  worker.play('work');run();
  assert.equal(laptop.visible,true);
  worker.play('inspect');run();
  assert.equal(laptop.visible,false);
});
test('who stands leans back from the camera whichever way they face',()=>{
  const depth=new THREE.Vector3(1,1,1).normalize(),tilt=worker=>{
    worker.group.updateMatrixWorld(true);
    const feet=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
    worker.group.children.at(-1).localToWorld(feet);worker.group.children.at(-1).localToWorld(up);
    return depth.dot(up.sub(feet).normalize());
  };
  for(const heading of [0,2,-1]){
    const worker=new Actor('a','sora');
    worker.wear({scene:character(),clips:set(),height:1.6});
    worker.move({x:0,z:0,heading,speed:0},0);worker.animate(1/60,true);
    // An upright figure is at sin(35.3 degrees) = 0.577; less is a view more from the front.
    assert.ok(tilt(worker)<0.35,`${tilt(worker)}`);
  }
});
test('a broken rig names every problem',()=>{
  const scene=clipScene();
  scene.getObjectByName('leftHand').removeFromParent();
  scene.getObjectByName('head').rotation.x=0.3;
  assert.throws(()=>readRig(scene),/missing joint leftHand; .*head must have an identity rest rotation/);
});
test('springs lag behind, settle back and stay stable at any frame rate',()=>{
  for(const step of [1/144,1/60,1/12]){
    const scene=character(),bones=[];
    scene.traverse(n=>{if(n.name.startsWith('spring_'))bones.push(n);});
    const springs=new Springs(bones),hair=bones[0],rest=new THREE.Quaternion();
    const run=(seconds,speed)=>{
      let widest=0;
      for(let t=0;t<seconds;t+=step){
        scene.position.x+=speed*step;scene.updateMatrixWorld(true);springs.update(step);
        widest=Math.max(widest,hair.quaternion.angleTo(rest));
      }
      return widest;
    };
    run(2,0);
    const settled=hair.quaternion.clone();
    assert.ok(settled.angleTo(rest)<0.15,'gravity bends a little');
    const moving=run(1,3);
    assert.ok(moving>0.1&&moving<=0.91,`swing ${moving} at ${step}`);
    run(3,0);
    assert.ok(hair.quaternion.angleTo(settled)<0.02);
  }
});
test('hair tied high still hangs and trails behind the movement',()=>{
  const scene=character(),tip=scene.getObjectByName('spring_hair_tip');
  // Attach above, while its hair stays below.
  scene.getObjectByName('spring_hair').position.y+=0.3;
  weighSprings(scene);
  const [,y]=scene.getObjectByName('spring_hair').userData.tail;
  assert.ok(y<0,`weight is at ${y}`);
  tip.removeFromParent();
  const bone=scene.getObjectByName('spring_hair'),springs=new Springs([bone]),end=new THREE.Vector3();
  scene.updateMatrixWorld(true);springs.update(1/60);
  for(let i=0;i<40;i++){scene.position.z+=3/60;scene.updateMatrixWorld(true);springs.update(1/60);}
  end.set(0,-1,0).applyQuaternion(bone.quaternion);
  assert.ok(end.z<-0.1,`the hanging end is at ${end.z}`);
});
test('outlines share skeleton and morphs, and skip flat surfaces',()=>{
  const scene=character();
  stylize(scene);outline(scene);
  const shells=[];scene.traverse(n=>{if(n.name==='ink')shells.push(n);});
  assert.equal(shells.length,5);
  for(const shell of shells){
    assert.equal(shell.geometry,shell.parent.geometry);
    assert.equal(shell.skeleton,shell.parent.skeleton);
    assert.equal(shell.morphTargetInfluences,shell.parent.morphTargetInfluences);
  }
  assert.ok(shells.some(s=>s.parent.name==='prop_laptop'));
  for(const {parent} of shells){
    // The heavy edge is drawn last, and only where the figure has not left its mark.
    const edge=parent.children.find(n=>n.name==='ink-edge'),mark=parent.material;
    assert.ok(edge.renderOrder>parent.renderOrder&&mark.stencilWrite&&mark.stencilRef>0);
    assert.equal(edge.material.stencilRef,mark.stencilRef);assert.equal(edge.material.stencilFunc,THREE.NotEqualStencilFunc);
  }
  for(const {parent:{geometry},parent} of shells){
    const whole=geometry.drawRange.count;
    parent.onBeforeShadow();
    assert.ok(geometry.drawRange.start+geometry.drawRange.count<=geometry.index.count);
    parent.onAfterShadow();
    assert.deepEqual(geometry.drawRange,{start:0,count:whole});
  }
});
test('GLB files load, copies are independent, and failures fall back',async t=>{
  const body=await glb(character()),motion=await glb(clipScene(),clips());
  assert.deepEqual(check(parse(body),{bytes:body.length}),[]);
  assert.deepEqual(check(parse(motion),{clips:true}),[]);
  const library=new AssetLibrary({characters:{sora:url(body),broken:url(motion.subarray(0,200))},clips:url(motion),manifest});
  const [a,b]=await Promise.all([library.character('sora'),library.character('sora')]);
  const mesh=scene=>{let found;scene.traverse(n=>{if(n.isSkinnedMesh)found??=n;});return found;};
  assert.equal(mesh(a.scene).geometry,mesh(b.scene).geometry);
  assert.notEqual(mesh(a.scene).skeleton,mesh(b.scene).skeleton);
  assert.equal(a.clips.size,7);
  const animator=new Animator(a.scene,a.clips);
  animator.play('walk');animator.update(0.15);
  assert.ok(a.scene.getObjectByName('leftUpperLeg').quaternion.angleTo(new THREE.Quaternion())>0.3);
  assert.ok(b.scene.getObjectByName('leftUpperLeg').quaternion.angleTo(new THREE.Quaternion())<1e-6);
  t.mock.method(console,'warn',()=>{});
  assert.equal(await library.character('broken'),null);
  assert.equal(await library.character('nobody'),null);
  assert.equal(await library.character('constructor'),null);
});
test('the asset check reports contract violations',async()=>{
  const gltf=parse(await glb(character({scale:2})));
  gltf.nodes.find(n=>n.name==='head').rotation=[0.5,0,0,0.866];
  gltf.images=[{}];
  const problems=check(gltf).join('\n');
  assert.match(problems,/head must have an identity rest rotation/);
  assert.match(problems,/textures/);
  assert.match(problems,/m tall/);
});

test('a sign moves to the other side of the head rather than cover a neighbour',()=>{
  const height=2.6,own={x:0,top:2,height},at=(x,top)=>({x,top,height});
  assert.equal(signSide(own,[],1),1);
  assert.equal(signSide(own,[at(1.1,2.9)],1),-1);
  assert.equal(signSide(own,[at(1.1,2.9)],-1),-1);
  assert.equal(signSide(own,[at(1.1,2.9),at(-1.1,2.9)],1),1,'no better side');
  assert.equal(signSide(own,[at(1.1,9)],1),1,'far above');
});

test('a leap peaks where the hips are highest',()=>{
  const clips=set(),clip=clips.get('success').clip.clone(),leap=new THREE.VectorKeyframeTrack('hips.position',[0,0.5,1],[0,0.6,0, 0,1.1,0, 0,0.6,0]);
  clip.tracks=[...clip.tracks.filter(t=>t.name!=='hips.position'),leap];clip.duration=2;
  clips.set('success',{clip,info:{loop:false}});
  const animator=new Animator(clipScene(),clips);
  animator.play('idle');animator.update(0.1);animator.play('success');
  animator.update(0.4);assert.equal(animator.peaked,false);
  animator.update(0.2);assert.equal(animator.peaked,true);
});
