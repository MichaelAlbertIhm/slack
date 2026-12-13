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
