import test from 'node:test';
import assert from 'node:assert/strict';
import {available,faces,featured,kinds,newProfile,presets,suggestName} from '../src/placement.ts';
import {Workspace} from '../src/workspace.ts';
import {ApiError} from '../src/api.ts';

const profile=newProfile({...presets[1],face:'pip',name:'현우'});
const agent={name:'다온',id:'agent1',owner_id:'u',revision:2};
function workspace(request){
 const w=new Workspace({request},'u');w.selected='r';
 w.room={room:{id:'r',owner_id:'u'},members:[]};w.state={agents:[agent]};
 w.refreshAfterWrite=async()=>{w.room.members=[{kind:'agent',participant_id:agent.id}];};
 return w;
}
const receipt={id:agent.id,room_id:'r'};

test('templates keep their instructions separate from access rights',()=>{
 // Everybody is in the picker once.
 assert.deepEqual([...featured,...kinds.flatMap(k=>k.faces)].sort(),Object.keys(faces).sort());
 assert.deepEqual(Object.keys(profile.spec),['persona','skills']);
 assert.equal(profile.character_id,'pip');
 assert.equal(profile.spec.skills.length,2);
 assert.equal(suggestName('다온',[agent,{name:'다온 2'}]),'다온 3');
 const room={members:[{kind:'agent',participant_id:'deployed'}]};
 const shared={owner_id:'other',id:'shared',shared:1};
 assert.deepEqual(available([agent,{...agent,id:'deployed'},shared,{owner_id:'other',id:'private'}],room,'u'),[agent,shared]);
});
test('lost response can only replay the original selection and room',async()=>{
 const log=[];
 const w=workspace(async(m,path,body)=>{
  log.push({m,path,body:structuredClone(body)});
  if(log.length===1)throw new ApiError(0,'lost');
  return receipt;
 });
 const p=w.placement,choice=structuredClone({profile});
 const a=p.send(choice);choice.profile.name='changed';
 assert.equal(await p.send(choice),undefined);await assert.rejects(a,/lost/);
 assert.equal(await p.send(choice),undefined);
 w.selected='b';assert.equal(await p.send(),undefined);assert.notEqual(w.placement,p);
 w.selected='r';assert.equal(await p.send(),agent.id);assert.equal(log.length,2);
 assert.equal(log[0].body.profile.name,'현우');assert.deepEqual(log[1],log[0]);assert.equal(p.pending,null);
});
test('accepted placement refreshes without posting again after read failure',async()=>{
 let count=0;
 const w=workspace(async()=>{count++;return receipt;});
 const refresh=w.refreshAfterWrite;w.refreshAfterWrite=async()=>{throw new Error('offline');};
 await assert.rejects(w.placement.send({agent_id:agent.id,revision:2}),/offline/);
 assert.ok(w.placement.pending.receipt);w.refreshAfterWrite=refresh;
 assert.equal(await w.placement.send(),agent.id);assert.equal(count,1);
});
test('stale profile or non-admin cannot start placement, rejected request unlocks',async()=>{
 let count=0;
 const w=workspace(async()=>{count++;throw new ApiError(409,'rejected');});
 await assert.rejects(w.placement.send({agent_id:agent.id,revision:1}),/다시 선택/);
 w.room.room.owner_id='other';assert.equal(await w.placement.send({profile}),undefined);assert.equal(count,0);
 w.room.room.owner_id='u';await assert.rejects(w.placement.send({profile}),/rejected/);
 assert.equal(w.placement.pending,null);assert.equal(count,1);
});
