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

test('two idle people are sent to a game, which starts when both are there and comes to an end',()=>{
  const social=new Social(()=>0.5),people=['a','b','c'].map(id=>person(id)),able=id=>id!=='c';
  let two;
  run(social,people,40,()=>{two??=social.challenge(able);});
  assert.deepEqual([...two].sort(),['a','b']);
  assert.equal(social.challenge(able),undefined);
  const [first,second]=two.map(id=>people.find(p=>p.id===id));
  Object.assign(first,{seated:true,use:'pingpong'});
  run(social,people,5,()=>assert.notEqual(social.aside(first.id),'pingpong'));
  Object.assign(second,{seated:true,use:'pingpong',with:first.id});first.with=second.id;
  let ended,played=0;
  run(social,people,60,()=>{
    if(ended)return;
    assert.equal(social.aside(first.id),'pingpong');assert.equal(social.partner(second.id),first.id);
    played+=0.1;
    const over=social.finished();
    if(over.length)ended=over;
  });
  assert.deepEqual(ended,two);assert.ok(played>29&&played<46,`${played}`);
});
test('a game ends when one player is called away or never comes',()=>{
  for(const comes of [true,false]){
    const social=new Social(()=>0.5),people=['a','b'].map(id=>person(id));
    let two,ended;
    run(social,people,40,()=>{two??=social.challenge(()=>true);social.finished();});
    if(comes){people[0].with='b';people[1].with='a';}
    run(social,people,2,()=>assert.equal(social.finished().length,0));
    if(comes)people[0].with=people[1].with=undefined;
    run(social,people,comes?0.3:31,()=>{const over=social.finished();if(over.length)ended=over;});
    assert.deepEqual(ended,two);
  }
});

test('a group begins together once everybody is there, and lasts whole rounds',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:8},(_,i)=>person(`p${i}`));
  let group;
  run(social,people,80,()=>{group??=social.invite((id,clip)=>clip==='exercise');});
  assert.equal(group.clip,'exercise');assert.equal(group.ids.length,4);
  const members=people.filter(p=>group.ids.includes(p.id)),last=members.at(-1);
  last.resting=false;
  run(social,people,5,()=>{assert.equal(social.parted().length,0);for(const p of members)assert.equal(social.aside(p.id),undefined);});
  assert.ok(!social.settled().some(id=>group.ids.includes(id)));
  last.resting=true;social.update(0.1,people);social.parted();
  assert.equal(social.together(last.id),0);
  let ended,lasted=0;
  run(social,people,40,()=>{
    if(ended)return;
    lasted+=0.1;
    const over=social.parted();
    if(over.length){ended=over;return;}
    for(const p of members){assert.equal(social.aside(p.id),'exercise');assert.equal(social.together(p.id),social.together(last.id));}
  });
  assert.deepEqual(ended,group.ids);assert.ok(Math.abs(lasted-32)<0.3,`${lasted}`);
});
test('people dance only to music, and who plays it stays there',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:7},(_,i)=>person(`p${i}`)),able=(id,clip)=>clip==='dance';
  run(social,people,100,()=>assert.equal(social.invite(able),undefined));
  Object.assign(people[0],{seated:true,use:'music',shown:'music'});
  let group;
  run(social,people,10,()=>{group??=social.invite(able);});
  assert.equal(group.clip,'dance');assert.ok(!group.ids.includes('p0'));assert.ok(!social.settled().includes('p0'));
  // Called to work, one after the other: the rest go too.
  social.update(0.1,people);assert.equal(social.parted().length,0);
  for(const id of group.ids.slice(1))people.find(p=>p.id===id).clip='work';
  social.update(0.1,people);assert.deepEqual(social.parted(),group.ids.slice(0,1));
});
test('two people play rock, paper, scissors for whole loops, facing each other',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:5},(_,i)=>person(`p${i}`)),able=(id,clip)=>clip==='rps';
  let group,lasted=0;
  run(social,people,50,()=>{group??=social.invite(able);});
  assert.equal(group.clip,'rps');
  const [a,b]=group.ids;
  social.parted();social.update(0.1,people);
  for(let over=[];!over.length;){
    assert.deepEqual([a,b].map(id=>{const {id:to,first}=social.opponent(id);return [to,first];}),[[b,true],[a,false]]);assert.equal(social.opponent(a).near,social.opponent(b).near);assert.equal(social.partner(a),b);
    social.update(0.1,people);lasted+=0.1;over=social.parted();
  }
  assert.ok(Math.abs(lasted-19.2)<0.3,`${lasted}`);assert.equal(social.opponent(a),undefined);
});
test('every second round of rock, paper, scissors ends with a high five',()=>{
  const social=new Social(()=>0.5,()=>true),people=Array.from({length:5},(_,i)=>person(`p${i}`)),ends=[];
  for(let round=0;round<3;round++){
    let group,fives=0,over=[];
    run(social,people,120,()=>{group??=social.invite((id,clip)=>clip==='rps');});
    while(!over.length){
      const [a,b]=group.ids.map(id=>social.aside(id));
      if(a==='high_five'){assert.equal(b,a);fives+=0.1;}
      over=social.parted();social.update(0.1,people);
    }
    ends.push(Math.round(fives));
  }
  assert.deepEqual(ends,[2,0,2]);
});
test('a success is followed by a photo, with two flashes',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:7},(_,i)=>person(`p${i}`)),able=(id,clip)=>clip==='photo';
  run(social,people,20,()=>assert.equal(social.invite(able),undefined));
  people[0].shown='success';social.update(0.1,people);people[0].shown='idle';
  let group,flashes=0,before=Infinity;
  run(social,people,8,()=>{group??=social.invite(able);});
  assert.equal(group.clip,'photo');assert.equal(group.ids.length,4);
  run(social,people,9,()=>{social.parted();const at=social.photo();if(at){if(at.flash<before)flashes++;before=at.flash;}});
  assert.equal(flashes,2);assert.equal(social.photo(),undefined);
});
test('a team cheer comes after a meeting: into the ring, one round, and out again',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:7},(_,i)=>person(`p${i}`)),able=(id,clip)=>clip==='huddle';
  for(const p of people.slice(0,3))Object.assign(p,{zone:'meeting',seated:true,clip:'talk'});
  run(social,people,10,()=>assert.equal(social.invite(able),undefined));
  for(const p of people)Object.assign(p,{zone:'lounge',seated:false,clip:'idle'});
  let group;
  run(social,people,10,()=>{group??=social.invite(able);});
  assert.equal(group.clip,'huddle');
  const ways=[],shown=[];
  run(social,people,7,()=>{social.parted();const ring=social.ring();if(!ring)return;ways.push(ring.way);if(social.aside(ring.ids[0])==='huddle')shown.push(social.together(ring.ids[0]));else assert.notEqual(ring.way,0);});
  assert.deepEqual([...new Set(ways)],[1,0,-1]);assert.ok(shown[0]<0.15&&Math.abs(shown.at(-1)-4.8)<0.15,`${shown[0]} ${shown.at(-1)}`);assert.equal(social.ring(),undefined);
});
test('a group does not wait for ever for the last one',()=>{
  const social=new Social(()=>0.5),people=Array.from({length:7},(_,i)=>person(`p${i}`));
  let group;const gone=[];
  run(social,people,200,()=>{group??=social.invite((id,clip)=>clip==='photo');if(group)people.find(p=>p.id===group.ids[3]).resting=false;gone.push(...(group?social.parted():[]));if(social.photo()&&gone.length===1)assert.deepEqual(social.photo().ids,group.ids.slice(0,3));});
  assert.equal(gone[0],group.ids[3]);assert.deepEqual(gone.slice(1,4),group.ids.slice(0,3));
});
