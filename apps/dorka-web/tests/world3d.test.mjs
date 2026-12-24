import {test} from 'node:test';import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Animator} from '../src/world3d/engine/animator.ts';
import {resolveClip} from '../src/world3d/engine/contract.ts';
import {AssetLibrary} from '../src/world3d/engine/library.ts';
import {fitClip,readRig} from '../src/world3d/engine/rig.ts';
import {Springs} from '../src/world3d/engine/springs.ts';
import {workerStatus} from '../src/world3d/engine/status.ts';
import {outline,stylize} from '../src/world3d/engine/toon.ts';
import {character,clipScene,clips,glb,joints,manifest,skeleton} from './world3d/stand-in.mjs';
import {check,parse} from './world3d/validate-3d-assets.mjs';

const set=()=>new Map(clips().map(clip=>[clip.name,{clip,info:manifest.clips[clip.name]}]));
const actor=()=>{const scene=clipScene();return {scene,animator:new Animator(scene,set())};};
const weights=a=>a.layers.map(l=>l.action.getEffectiveWeight());
const url=data=>'data:model/gltf-binary;base64,'+data.toString('base64');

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
