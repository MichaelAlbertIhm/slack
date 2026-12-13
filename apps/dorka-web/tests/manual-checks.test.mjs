import assert from 'node:assert/strict';
import test from 'node:test';
import {checks,encodeReview,restoreReview,nextOpen} from './manual-checks.ts';

test('manual review covers independent preview and real checks and starts empty',()=>{
  const state=restoreReview('');
  assert.equal(state.current,'ask');
  assert.deepEqual(state.results,{});
  assert.equal(new Set(checks.map(c=>c.id)).size,checks.length);
  for(const item of checks){
    assert.match(item.id,/^[a-z0-9]+$/);
    assert.ok(item.title&&item.steps&&item.expect&&item.group);
    if(item.real)assert.equal(item.scene,'');
    else assert.match(item.scene,/^[a-z0-9&-]+$/);
  }
  assert.ok(checks.filter(c=>c.real).length>=10);
  assert.ok(checks.filter(c=>!c.real).length>=30);
});
test('manual review restores a compact allowlisted fragment without user data',()=>{
  const state={current:'draft',results:Object.fromEntries(checks.map((c,i)=>[c.id,['pass','hold','issue'][i%3]]))};
  assert.deepEqual(restoreReview(encodeReview(state)),state);
  const fragment=encodeReview({...state,notes:'private',results:{...state.results,'file.txt':'pass'}});
  assert.ok(!fragment.includes('private')&&!fragment.includes('file.txt')&&fragment.length<1024);
  for(const invalid of ['#qa1/__proto__/test.0','#qa1/ask/constructor.2','#qa1/ask/ask.3','#qa1/ask/'+'ask.0/'.repeat(250)+'abc.0','#qa1/bad/file.txt']){
    assert.deepEqual(restoreReview(invalid),restoreReview(''));
  }
});
test('next review skips marked cases, wraps and stays in its own scope',()=>{
 const state=restoreReview('#qa1/ask/ask.0/chat.2/draft.1');
 assert.equal(nextOpen(state),'fold');
 for(const item of checks.filter(c=>!c.real))state.results[item.id]='pass';
 assert.equal(nextOpen(state),undefined);
 delete state.results.chat;state.current='peer';
 assert.equal(nextOpen(state),'chat');
 state.current='google';assert.equal(nextOpen(state),'import');
});
test('resolving an issue in the middle follows the filter before wrapping',()=>{
 const state=restoreReview('#qa1/once/chat.1/once.0/roles.1/diff.2');
 assert.equal(nextOpen(state,'issue'),'roles');
 state.current='peer';assert.equal(nextOpen(state,'issue'),'chat');
 assert.equal(nextOpen(state,'hold'),'diff');
});
