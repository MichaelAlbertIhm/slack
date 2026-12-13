import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attentionItems,holdLabel} from '../src/attention.ts';
import {intervention,endHandoff,readFlow,stepStatus} from '../src/moderation.ts';
import {taskCard} from '../src/cards.ts';
const check={source_task_id:'r',action:'hold',reason:'요청 범위',correction:'범위를 지키세요.',observed:'공개된 문장',quote:'문장'};
const flow={id:'f',room_id:'a',state:'held',worker_task_id:'w',review_task_id:'r',checks:[check],can_stop:true};
const room={room:{id:'a'},members:[],tasks:[{id:'w',state:'completed'},{id:'r',state:'stop_requested'}],collaborations:[flow],approvals:[]};
const workspace=request=>({selected:'a',room,api:{request},notify(){},closingFlows:new Map(),refreshAfterWrite:async()=>{}});
test('one review hold creates one item and exposes a verified excerpt, not an invented quote',()=>{
 assert.deepEqual(attentionItems(room).map(i=>i.task.id),['r']);
 assert.equal(taskCard(room.tasks[0],room).flowId,'');
 assert.equal(taskCard(room.tasks[1],room).label,'모더레이터 개입');
 const view=intervention(flow,room);
 assert.equal(view.quote,'문장');assert.equal(view.task.id,'r');assert.equal(view.role,'검토');
 assert.equal(stepStatus(view.task.state),'중지 확인 중');
 assert.equal(intervention({...flow,checks:[{...check,quote:'외부 문장'}]},room).quote,'');
 const broken=intervention({...flow,checks:[{...check,action:'error'}]},room);
 assert.equal(broken.title,'관찰 오류');assert.equal(broken.quote,'');assert.equal(broken.correction,'');
 assert.equal(holdLabel({...flow,state:'blocked'}),'후속 인계 차단');
 assert.equal(intervention({...flow,state:'blocked'},room).correction,'');
});
test('one stop request with a lost response verifies by reading the same record',async()=>{
 const calls=[];let release;
 const w=workspace(async (m,path)=>{calls.push([m,path]);if(m==='POST')return new Promise((_,reject)=>release=reject);return {...flow,state:'stopped'};});
 const first=endHandoff(w,flow);
 await assert.rejects(endHandoff(w,flow));
 release(Error('lost'));assert.equal((await first).state,'stopped');
 assert.deepEqual(calls,[['POST','/api/collaborations/f/stop?expected_state=held'],['GET','/api/collaborations/f']]);
 assert.equal(w.closingFlows.size,0);
});
test('a missing receipt and failed check block duplicate stop until verified',async()=>{
 let count=0;
 const w=workspace(async m=>{if(m==='POST')count++;throw Error('lost');});
 await assert.rejects(endHandoff(w,flow));await assert.rejects(endHandoff(w,flow));
 assert.equal(count,1);assert.equal(w.closingFlows.get('f'),'unknown');
 w.api.request=async()=>flow;await readFlow(w,'f');assert.equal(w.closingFlows.size,0);
});
test('changed room, identity and stop permissions fail closed',async()=>{
 let count=0;
 const w=workspace(async()=>{count++;return {...flow,room_id:'b'};});
 await assert.rejects(endHandoff(w,{...flow,can_stop:false}));
 await assert.rejects(endHandoff(w,{...flow,state:'blocked'}));assert.equal(count,0);
 await assert.rejects(readFlow(w,'f'));
 w.selected='b';await assert.rejects(endHandoff(w,flow));assert.equal(count,1);
});
