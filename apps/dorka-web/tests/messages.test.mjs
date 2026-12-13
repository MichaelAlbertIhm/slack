import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeMessages,earlierRange} from '../src/messages.ts';
import {Workspace} from '../src/workspace.ts';
import {ApiError} from '../src/api.ts';
import {emptyDraft} from '../src/draft.ts';

const row=(seq,id='a')=>({id:id+'-'+seq,room_id:id,seq,body:'내용 '+seq});
const range=(size,id='a')=>Array.from({length:size},(_,i)=>row(i+1,id));
const pause=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
function server(){
 const f={data:{a:range(301),b:range(3,'b')},me:'alice',calls:[],accessible:true};
 const api={request:async(method,path)=>{
   f.calls.push(path);
   if(path==='/api/state')return {me:{id:f.me},rooms:[{id:'a'},{id:'b'}]};
   const url=new URL(path,'https://example.test');const id=url.pathname.split('/')[3];
   if(!f.accessible)throw new ApiError(404,'not a member');
   if(path.endsWith('/draft'))return {revision:0,content:emptyDraft()};
   const rows=f.data[id];
   if(path.includes('/messages?')){
    const after=Number(url.searchParams.get('after')),limit=Number(url.searchParams.get('limit'));
    const messages=rows.slice(after,after+limit);
    if(f.block===after){f.started.resolve();await f.release.promise;}
    return {messages,next_seq:messages.at(-1)?.seq??after,latest_seq:rows.length,has_more:after+limit<rows.length};
   }
   return {room:{id},messages:url.searchParams.has('include_messages')?[]:rows.slice(-100),latest_message_seq:rows.length};
 }};
 return {w:new Workspace(api,'alice'),f};
}
test('cursor ranges are adjacent and earlier pages merge without clobbering the latest 205 messages',async()=>{
 const {w,f}=server();await w.selectRoom('a');
 assert.equal(w.room.messages[0].seq,202);
 f.block=101;f.started=pause();f.release=pause();
 const older=w.loadEarlier();await f.started.promise;
 f.data.a=range(506);await w.refresh();
 assert.equal(w.room.messages.at(-1).seq,506);
 f.release.resolve();await older;
 assert.deepEqual(w.room.messages,range(506).slice(101));
 await w.loadEarlier();await w.loadEarlier();await w.loadEarlier();
 assert.deepEqual(w.room.messages,range(506));
 assert.equal(w.hasEarlier,false);
 assert.equal(f.calls.filter(p=>p.includes('/messages?')).length,6);
 assert.ok(f.calls.includes('/api/rooms/a?include_messages=false'));
});
test('a late older page does not jump into a reopened room',async()=>{
 const {w,f}=server();await w.selectRoom('a');f.block=101;f.started=pause();f.release=pause();
 const older=w.loadEarlier();await f.started.promise;
 await w.selectRoom('b');assert.deepEqual(w.room.messages,f.data.b);
 await w.selectRoom('a');f.release.resolve();await older;
 assert.deepEqual(w.room.messages,f.data.a.slice(-100));
});
test('no previous transcript survives authentication or membership loss',async()=>{
 for(const type of ['me','room']){
  const {w,f}=server();await w.selectRoom('a');
  if(type==='me')f.me='other';else f.accessible=false;
  await assert.rejects(w.refresh());assert.equal(w.room,null);assert.equal(w.selected,'');
  f.me='alice';f.accessible=true;await w.selectRoom('a');
  assert.equal(f.calls.filter(p=>p==='/api/rooms/a').length,2);
 }
});
test('cannot merge gaps, conflicting revisions or a row from another room',()=>{
 assert.equal(earlierRange(1),null);
 assert.deepEqual(earlierRange(2),{after:0,through:1});
 assert.deepEqual(mergeMessages('a',[row(1)],[row(1)]),[row(1)]);
 for(const next of [row(3),row(2,'b'),{...row(1),id:'different'},{...row(2),id:row(1).id}]){
  assert.throws(()=>mergeMessages('a',[row(1)],[next]),/순서/);
 }
});
test('membership loss reloads server drafts and retires unresolved requests from the old view',async()=>{
 const {w,f}=server();await w.selectRoom('a');
 const old=w.draft;w.submissions.set('a',{});
 f.accessible=false;await assert.rejects(w.refresh());
 assert.equal(w.drafts.has('a'),false);assert.equal(w.submissions.has('a'),false);
 f.accessible=true;await w.selectRoom('a');assert.notEqual(w.draft,old);
 assert.equal(f.calls.filter(p=>p.endsWith('/a/draft')).length,2);
});
test('poll begun while switching rooms cannot show a late error for the previous room',async()=>{
 const {w}=server();await w.selectRoom('a');
 const enter=pause(),blocked=pause(),poll=pause(),finish=pause();
 const original=w.api.request;
 w.api.request=async(m,path)=>{
  if(path==='/api/rooms/b'){enter.resolve();await blocked.promise;}
  if(path.startsWith('/api/rooms/a?')){poll.resolve();await finish.promise;throw new ApiError(404,'left a');}
  return original(m,path);
 };
 const switching=w.selectRoom('b');await enter.promise;
 const late=w.refresh();await poll.promise;blocked.resolve();await switching;
 finish.resolve();await late;assert.equal(w.room.room.id,'b');
});

function withResults(){
 const {w,f}=server();
 const request=w.api.request;
 const digest='a'.repeat(64);
 f.full=[{id:'t',result:{text:'긴 답변'.repeat(2000)}},{id:'u',result:null}];
 f.delta={tasks:[{id:'u'},{id:'t',state:'completed',peer_count:7}],approvals:[{id:'changed'}],
   result_digest:digest,results_unchanged:true};
 w.api.request=async(m,path)=>{
    const data=await request(m,path);
    if(!data.room)return data;
    if(data.room.id!=='a')return {...data,tasks:[]};
    if(path.includes('known_results=')){
      if(f.wait){f.wait.resolve();await f.release.promise;}
      return {...data,...structuredClone(f.delta)};
    }
    return {...data,tasks:structuredClone(f.full),result_digest:digest,results_unchanged:false};
 };
 return {w,f};
}
test('unmodified result content is joined by id while metadata and message windows advance',async()=>{
 const {w,f}=withResults();
 await w.selectRoom('a');
 const prior=w.room.tasks[0].result;
 f.data.a=range(304);
 await w.refresh();
 assert.equal(w.room.tasks[1].result,prior);
 assert.equal(w.room.tasks[0].result,null);
 assert.equal(w.room.tasks[1].peer_count,7);
 assert.equal(w.room.approvals[0].id,'changed');
 assert.equal(w.room.messages.at(-1).seq,304);
 assert.equal(f.calls.filter(p=>p.includes('known_results=')).length,1);
});
test('partial, duplicate, wrong-id or mismatched digest replies always reload full results',async()=>{
 for(const mutate of [d=>d.tasks.pop(),d=>d.tasks[1].id='u',d=>d.tasks[1].id='v',
    d=>d.tasks[0].result=null,d=>d.result_digest='b'.repeat(64)]){
   const {w,f}=withResults();
   await w.selectRoom('a');
   mutate(f.delta);
   f.full[0].result={text:'변경된 결과'};
   await w.refresh();
   assert.equal(f.calls.at(-1),'/api/rooms/a?include_messages=false');
   assert.equal(w.room.tasks[0].result.text,'변경된 결과');
 }
});
test('a late compact response cannot attach previous results to another room',async()=>{
 const {w,f}=withResults();
 await w.selectRoom('a');
 f.wait=pause();f.release=pause();
 const poll=w.refresh();await f.wait.promise;
 await w.selectRoom('b');
 f.release.resolve();await poll;
 assert.equal(w.selected,'b');assert.deepEqual(w.room.tasks,[]);
 await w.selectRoom('a');
 assert.equal(f.calls.filter(p=>p.includes('known_results=')).length,1);
 f.accessible=false;
 await assert.rejects(w.refresh());
 assert.equal(w.room,null);assert.equal(w.selected,'');
});
