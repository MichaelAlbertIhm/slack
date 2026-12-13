import test from 'node:test';
import assert from 'node:assert/strict';
import {goalIssue,emptyGoal,progress,GoalEntry,team,tokenLabel,decimal,amount} from '../src/scores.ts';
import {ApiError} from '../src/api.ts';

const draft={...emptyGoal(),name:'오류',criterion:'재현 수',baseline:'50',target:'0',unit:'건'};
test('lower is better, retreat, overshoot and no empty or non-finite ranges',()=>{
 assert.equal(progress({baseline:50,target:0,value:25}),50);
 assert.equal(amount(progress({baseline:50,target:0,value:50})),'0');
 assert.equal(progress({baseline:50,target:0,value:55}),-10);
 assert.equal(progress({baseline:0,target:20,value:24}),120);
 assert.equal(goalIssue(draft),'');
 for(const target of ['50','  ','NaN','0xff','Infinity','1,000'])assert.ok(goalIssue({...draft,target}));
 assert.equal(decimal('-.25'),-.25);assert.notEqual(amount(.00001),'0');
});
test('do not show unmeasured tokens as zero, keep current idle and former contributors separate',()=>{
 const people=[{id:'a',name:'한별'},{id:'b',name:'소라'}];
 const room={members:people.map(profile=>({kind:'agent',profile}))};
 const known={id:'c',name:'한별',known_tokens:0,known_usage_tasks:1,unknown_usage_tasks:0,points:0};
 const rows=team(room,{agents:[known],evaluations:[{shares:{c:1}}]});
 assert.equal(rows.length,3);assert.equal(rows[2].current,false);assert.equal(rows[2].awards,1);
 assert.equal(rows.find(a=>a.id==='a').awards,0);
 assert.notEqual(rows.find(a=>a.id==='a').display,rows[2].display);
 assert.equal(tokenLabel(known),'0');
 assert.equal(tokenLabel({...known,known_usage_tasks:0,unknown_usage_tasks:1}),'미보고');
 assert.equal(tokenLabel({...known,known_usage_tasks:0}),'—');
});
test('retry uses one request id, rechecks a receipt and single-flights writes',async()=>{
 const entry=new GoalEntry('a');entry.values={...draft};
 const sent=[];
 const model={owner:'owner',room:{room:{id:'a',owner_id:'someone'},scoreboard:{metrics:[]}},
  api:{request:async(m,p,b)=>{sent.push(structuredClone(b));if(sent.length===1)throw new ApiError(0,'lost');return {id:'g'};}},
  refreshAfterWrite:async()=>{}};
 assert.equal(await entry.submit(model),'');assert.equal(sent.length,0);
 model.room.room.owner_id='owner';
 const pending=entry.submit(model);await entry.submit(model);await pending;
 assert.equal(sent.length,1);assert.equal(entry.locked,true);
 model.room.room.id='b';await entry.submit(model);assert.equal(sent.length,1);
 model.room.room.id='a';await entry.submit(model);assert.deepEqual(sent[0],sent[1]);assert.equal(entry.receipt,'g');
 model.room.scoreboard.metrics.push({id:'g'});assert.equal(await entry.submit(model),'g');
 assert.equal(sent.length,2);assert.equal(entry.dirty,false);
});
