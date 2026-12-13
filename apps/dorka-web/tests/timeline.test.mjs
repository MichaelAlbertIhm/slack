import {test} from 'node:test';
import assert from 'node:assert/strict';
import {timelineEntries,publicAnswer} from '../src/timeline.ts';

const message=(id,seq,created)=>({id,seq,created,room_id:'r',body:'공통 요청'});
const worker={id:'worker',created:1,state:'running',room_id:'r',title:'공통 요청'};
const room={room:{id:'r'},messages:[message('one',1,1),message('two',2,2)],
 tasks:[worker],collaborations:[{message_id:'one',worker_task_id:'worker',review_task_id:'review'}]};
test('linked worker appears once under its own request while still active',()=>{
 const feed=timelineEntries(room);
 assert.deepEqual(feed.map(r=>r.key),['m-one','m-two']);
 assert.deepEqual(feed[0].linked,[worker]);assert.equal(feed[1].linked.length,0);
});
test('worker and reviewer answers have their own completion times and a stable source',()=>{
 const done={...worker,state:'completed',ended:3,result:{text:'답변'}};
 const review={...done,id:'review',ended:5,result:{text:'검토'}};
 const feed=timelineEntries({...room,tasks:[review,done,done],messages:[...room.messages,message('three',3,4)]});
 assert.deepEqual(feed.map(r=>r.key),['m-one','m-two','a-worker','m-three','a-review']);
 assert.equal(feed[2].origin,'m-one');assert.equal(feed[4].text,'검토');
 assert.equal(publicAnswer({...done,state:'failed'}),'');
});
test('an unloaded source does not suppress or misattribute a task, even for equal titles',()=>{
 const feed=timelineEntries({...room,messages:[room.messages[1]],tasks:[worker,{...worker,id:'other',room_id:'peer'}]});
 assert.deepEqual(feed.map(r=>r.key),['t-worker','m-two']);
 assert.deepEqual(feed[1].linked,[]);
});
