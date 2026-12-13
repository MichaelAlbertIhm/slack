import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MessageSearch} from '../src/message-search.ts';
import {ApiError} from '../src/api.ts';

const hit=(seq,match='일치')=>({seq,id:'m'+seq,match,prefix:'전',suffix:'후',created:1,sender_id:'alice',sender_name:'나'});
const row=seq=>({room_id:'a',seq,id:'m'+seq,sender_id:'alice',body:'전 일치 후'});
const page=(seqs,next_before=0)=>({room_id:'a',results:seqs.map(i=>hit(i)),next_before});
const searcher=fn=>{
 const m=new MessageSearch({request:fn},'a');m.change(' 일치 ');return m;
};
test('private search text is sent only in the request body; pages move in both directions',async()=>{
 const calls=[],seqs=Array.from({length:24},(_,i)=>30-i);
 const m=searcher(async(...args)=>{
   calls.push(args);return args[2]?.before?page([6,5]):page(seqs,7);
 });
 await m.search();await m.search('older');assert.equal(m.offset,24);
 await m.search('newer');assert.equal(m.offset,0);
 assert.deepEqual(calls.map(c=>c[2].before),[0,7,0]);
 assert.ok(calls.every(([method,path,body])=>method==='POST'&&path==='/api/rooms/a/messages/search'&&body.query==='일치'));
 m.change('   ');await m.search();assert.equal(calls.length,3);
});
test('focus message requests two neighbors per side and trims at start',async()=>{
 for(const [seq,after,expected] of [[1,0,[1,2,3]],[2,0,[1,2,3,4]],[7,4,[5,6,7,8,9]],[9,6,[7,8,9]]]){
  const m=searcher(async(method,path)=>{
    if(method==='POST')return page([seq]);
    assert.equal(path,'/api/rooms/a/messages?after='+after+'&limit=5');
    return {messages:Array.from({length:Math.min(5,9-after)},(_,i)=>row(after+1+i))};
  });
  await m.search();const results=m.results;await m.open(results.results[0]);
  assert.deepEqual(m.context.rows.map(r=>r.seq),expected);m.back();assert.equal(m.results,results);
 }
});
test('a changed query or dismissed room discards stale results and context',async()=>{
 let release;const delayed=()=>new Promise(resolve=>release=resolve);
 const m=searcher(delayed);const first=m.search();m.change('다름');release(page([4]));await first;
 assert.equal(m.results,null);assert.equal(m.error,'');
 const next=searcher(async method=>method==='GET'?delayed():page([5]));
 await next.search();const selected=next.open(next.results.results[0]);next.cancel();
 release({messages:[row(5)]});await selected;assert.equal(next.context,null);
});
test('rejects mismatched room, non-descending hits, bad cursors or swapped messages',async()=>{
 for(const bad of [{...page([1]),room_id:'b'},page([3,4]),page([4,4]),page([0]),page([1],1)]){
  const m=searcher(async()=>bad);await m.search();assert.equal(m.results,null);assert.ok(m.error);
 }
 for(const patch of [{room_id:'b'},{id:'other'},{seq:5},{sender_id:'else'},{body:'다름'}]){
  const m=searcher(async method=>method==='POST'?page([6]):{messages:[{...row(6),...patch}]});
  await m.search();await m.open(m.results.results[0]);assert.equal(m.context,null);assert.ok(m.error);
 }
});
test('membership loss clears hits while temporary failures keep retryable results',async()=>{
 for(const code of [401,403,404,503]){
  const m=searcher(async method=>{if(method==='POST')return page([1]);throw new ApiError(code,'실패');});
  await m.search();const select=m.open(m.results.results[0]);
  if(code===401)await assert.rejects(select,e=>e.status===401);else await select;
  assert.equal(!!m.results,code===503);assert.equal(m.context,null);assert.equal(m.busy,false);
 }
});
