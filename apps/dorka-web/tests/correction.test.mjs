import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Correction} from '../src/correction.ts';
import {readFlow} from '../src/moderation.ts';
import {ApiError} from '../src/api.ts';

const sample=()=>{
 const flow={room_id:'room',id:'f',state:'held',agent_id:'a',reviewer_id:'b',moderator_id:'c',can_stop:true,settled:true,
   request_text:'original',source_task_id:'hidden',history_chat_id:'private'};
 const room={room:{id:'room'},members:['a','b','c'].map(id=>({kind:'agent',participant_id:id,profile:{id,revision:3,capability_status:'codex'}}))};
 const d=new Correction(flow,room,'u');
 return {flow,room,d};
};
test('the three roles survive but previous text, references, and private context are not transmitted',async()=>{
 const {flow,room,d}=sample();
 assert.equal(d.text,'');assert.equal(d.selection.agent_id,'a');
 d.write('수정 본문');let json;
 await d.send({request:async(method,path,body)=>{assert.equal(method,'POST');assert.equal(path,'/api/rooms/room/collaborations/f/correction');json=body;return {task_id:'new'};}},flow,room,()=>{});
 const {client_id,...body}=json;assert.ok(client_id);assert.deepEqual(body,{agent_id:'a',reviewer_id:'b',moderator_id:'c',text:'수정 본문',revisions:{a:3,b:3,c:3}});
 assert.equal(d.sent,'new');
});
test('revision changes, missing members, duplicate roles and unsettled work block replacement',()=>{
 const {flow,room,d}=sample();d.write('처리');
 assert.match(d.reason({...flow,settled:false},room),/종료/);
 assert.match(d.reason({...flow,can_stop:false},room),/권한/);
 room.members[1].profile.revision=4;
 assert.match(d.reason(flow,room),/검토자/);
 d.pick('reviewer_id','b',room);assert.equal(d.reason(flow,room),'');
 d.pick('reviewer_id','a',room);assert.match(d.reason(flow,room),/다른/);
 d.pick('reviewer_id','',room);
 room.members[2].draining=true;assert.match(d.reason(flow,room),/모더레이터/);
 d.pick('moderator_id','',room);assert.equal(d.reason(flow,room),'');
 d.write('a'.repeat(6000));d.add('x');assert.equal(d.text.length,6000);assert.match(d.error,/6,000/);
});
test('an unknown receipt keeps the same key, text and roles locked until verified',async()=>{
 const {flow,room,d}=sample();const requests=[];
 const api={request:async(m,p,b)=>{requests.push(b);if(requests.length===1)throw new ApiError(0,'network');return {task_id:'retry'};}};
 d.write('초안');await d.send(api,flow,room,()=>{});
 d.write('변경');d.pick('reviewer_id','',room);assert.equal(d.text,'초안');assert.equal(d.selection.reviewer_id,'b');
 await d.send(api,flow,room,()=>{});assert.equal(d.sent,'retry');assert.deepEqual(requests[0],requests[1]);
});
test('a correction accepted from another window must not discard a different draft',async()=>{
 const {flow,room,d}=sample();d.write('내 초안');
 const answer={...flow,state:'stopped',correction_task_id:'new'};
 const w={room,api:{request:async()=>answer},selected:'room',corrections:new Map([['f',d]]),closingFlows:new Map()};
 await readFlow(w,'f');assert.equal(w.corrections.get('f').text,'내 초안');
 d.sent='new';await readFlow(w,'f');assert.equal(w.corrections.size,0);
});
