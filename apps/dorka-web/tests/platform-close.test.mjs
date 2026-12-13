import test from 'node:test';
import assert from 'node:assert/strict';
import {watchPlatformClose} from '../src/platformClose.ts';

test('platform close does nothing in unsupported or inactive documents',()=>{
 const back=()=>assert.fail('unexpected close');
 assert.equal(watchPlatformClose({},back),undefined);
 assert.equal(watchPlatformClose({CloseWatcher:class {constructor(){throw Error('inactive');}}},back),undefined);
});

test('a close belongs to the current stage and cannot escape to its parent',()=>{
 const opened=[],calls=[];
 class CloseWatcher extends EventTarget{
   constructor(){super();opened.push(this);}
   destroy(){this.detached=true;}
 }
 const old=watchPlatformClose({CloseWatcher},()=>calls.push('task'));
 old();
 const newest=watchPlatformClose({CloseWatcher},()=>calls.push('feedback'));
 opened[0].dispatchEvent(new Event('close'));
 opened[1].dispatchEvent(new Event('cancel'));
 assert.deepEqual(calls,[]);
 for(let i=0;i<2;i++)opened[1].dispatchEvent(new Event('close'));
 assert.deepEqual(calls,['feedback']);
 newest();
 assert.ok(opened.every(w=>w.detached));
});
