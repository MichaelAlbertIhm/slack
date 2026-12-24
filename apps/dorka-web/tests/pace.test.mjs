import test from 'node:test';
import assert from 'node:assert/strict';
import {Pace} from '../src/world3d/engine/pace.ts';

/** Runs frames at one rate and returns how often the level changed. */
const run=(pace,fps,seconds,loading=false)=>{let changes=0;for(let t=0;t<seconds;t+=1/fps)if(pace.frame(1/fps,loading))changes++;return changes;};

test('a slow device steps down to the lightest level and stays there',()=>{
  const pace=new Pace(4);
  run(pace,15,60);
  assert.equal(pace.level,4);
});
test('loading does not count against the device',()=>{
  const pace=new Pace(4);
  run(pace,8,20,true);
  run(pace,60,5);
  assert.equal(pace.level,0);
});
test('a slow moment is made up for later',()=>{
  const pace=new Pace(4);
  run(pace,15,7);
  assert.ok(pace.level>=2);
  run(pace,60,100);
  assert.equal(pace.level,0);
});
test('a steady 30 frames a second changes nothing',()=>{
  const pace=new Pace(4);
  assert.equal(run(pace,30,120),0);
});
test('a device that cannot hold the higher level tries it less and less often',()=>{
  const pace=new Pace(4);
  let changes=0;
  // Smooth on level 1, too slow on level 0.
  for(let t=0;t<600;){const seconds=pace.level?1/60:1/20;if(pace.frame(seconds,false))changes++;t+=seconds;}
  assert.ok(changes<=13,`${changes} changes in ten minutes`);
});
