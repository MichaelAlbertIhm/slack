import test from 'node:test';
import assert from 'node:assert/strict';
import {Social} from '../src/world3d/social.ts';

const person=(id,more={})=>({id,zone:'lounge',x:0,z:0,clip:'idle',shown:'idle',seated:false,walking:false,resting:true,...more});
const run=(social,people,seconds,each=()=>{})=>{for(let t=0;t<seconds;t+=0.1){social.update(0.1,people);each(t);}};

test('one person at a table speaks at a time, and everybody gets a turn',()=>{
  const social=new Social(()=>0.5),table=['a','b','c'].map(id=>person(id,{zone:'meeting',seated:true,clip:'talk'})),spoke=new Set();
  run(social,table,45,()=>{
    const speaking=table.filter(p=>social.aside(p.id)!=='listen');
    assert.equal(speaking.length,1);
    spoke.add(speaking[0].id);
    for(const p of table)if(p!==speaking[0])assert.equal(social.partner(p.id),speaking[0].id);
    assert.notEqual(social.partner(speaking[0].id),speaking[0].id);
  });
  assert.equal(spoke.size,3);
});

test('stories on the sofa need company and leave quiet breaks',()=>{
  const seated=id=>person(id,{seated:true}),alone=new Social(()=>0.5),social=new Social(()=>0.5);
  run(alone,[seated('a')],90,()=>assert.notEqual(alone.aside('a'),'gossip'));
  let quiet=0,told=0;
  run(social,[seated('a'),seated('b')],120,()=>{
    const count=['a','b'].filter(id=>social.aside(id)==='gossip').length;
    assert.ok(count<2);
    if(count)told++;else quiet++;
  });
  assert.ok(told>300&&quiet>300,`${told} told, ${quiet} quiet`);
});

test('an idle worker greets a passer-by once, and claps for a success',()=>{
  const social=new Social(()=>0.5),idle=person('a'),walker=person('b',{x:2,walking:true,resting:false});
  let greeted=0,before;
  run(social,[idle,walker],20,()=>{const now=social.aside('a');if(now==='greet'&&before!=='greet')greeted++;before=now;});
  assert.equal(greeted,1);
  social.update(0.1,[idle,person('c',{x:3,clip:'success',shown:'success'})]);
  assert.equal(social.aside('a'),'clap');
  assert.equal(social.partner('a'),'c');
});

test('somebody who left is no longer looked at',()=>{
  const social=new Social(()=>0.5);
  social.update(0.1,[person('a'),person('c',{x:3,shown:'success'})]);
  social.update(0.1,[person('a')]);
  assert.equal(social.partner('gone'),undefined);
  assert.equal(social.aside('gone'),undefined);
});

test('with an audience one person presents while the others listen, and people take turns',()=>{
  const social=new Social(()=>0.5,()=>true),ids=['a','b','c','d'],seen=new Set();
  assert.equal(social.appoint(['a','b']),false);
  for(let t=0;t<200;t++){
    social.appoint(ids);
    const at=ids.find(id=>social.uses(id,'talk').includes('present'));
    seen.add(at);
    social.update(1,ids.map(id=>person(id,{zone:'meeting',seated:true,clip:'talk',use:id===at?'present':undefined})));
    for(const id of ids)assert.equal(social.aside(id),id===at?'present':'listen');
  }
  assert.ok(seen.size>2);
  assert.ok(social.appoint(['a','b']));
  assert.deepEqual(ids.flatMap(id=>social.uses(id,'talk')),[]);
});

test('breaks vary, and only show clips that are there',()=>{
  const all=new Social(()=>0.5,()=>true),few=new Social(()=>0.5),seen=new Set(),known=new Set();
  run(all,[person('a')],200,()=>seen.add(all.aside('a')));
  run(few,[person('a')],200,()=>known.add(few.aside('a')));
  assert.deepEqual([...seen].filter(Boolean).sort(),['dance','drink','stretch','yawn']);
  assert.deepEqual([...known].filter(Boolean),['drink']);
});
