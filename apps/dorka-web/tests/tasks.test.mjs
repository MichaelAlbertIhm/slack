import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TaskArchive,taskOriginal,matchFor} from '../src/tasks.ts';
const task=(id,state='interrupted')=>({id,room_id:'room',state,can_recover:true,can_stop:true,can_inspect_changes:true});
test('paging keeps applied search conditions and late detail cannot replace a new selection',async()=>{
 const calls=[];let release;const api={request:async(m,p,b)=>{
   calls.push([m,p,b]);if(p==='/api/tasks/old')return new Promise(r=>release=r);
   if(p.startsWith('/api/tasks/'))return task(p.split('/').pop());
   return {room_id:'room',owner_id:'owner',tasks:[],query:b.q,state:b.state,before:b.before,next_cursor:'next',has_more:true};
 }};
 const a=new TaskArchive(api,'owner','room');await a.load('한글 %_','failed');await a.next();
 assert.deepEqual(calls[1],['POST','/api/rooms/room/tasks/search',{q:'한글 %_',state:'failed',before:'next',limit:40}]);
 const old=a.select('old');await a.select('new');release(task('old'));await old;assert.equal(a.selected.id,'new');
 await a.previous();assert.equal(a.cursors.length,1);
});
test('wrong owner/room pages are discarded and recovery is sent only once while pending',async()=>{
 let release,count=0;const api={request:async(m,p)=>{if(m==='POST'){count++;return new Promise(r=>release=r);}if(p.startsWith('/api/rooms'))return {room_id:'other',owner_id:'owner',tasks:[task('leak')]};return task('one','completed');}};
 const a=new TaskArchive(api,'owner','room');await a.load();assert.equal(a.page,null);a.selected=task('one');
 const work=a.act('recover');await a.act('recover');assert.equal(count,1);release({});await work;assert.equal(a.selected.state,'completed');
});
const scope={task_id:'first',read_only:true,attribution:'current_worktree'};
const listing={...scope,files:[{path:'secret.txt',staged:true,unstaged:true},{path:'b',staged:false,unstaged:true}]};
test('late diff is discarded after switching tasks',async()=>{
 let release;const api={request:async(m,p)=>p.includes('/diff?')?new Promise(r=>release=r):task('second')};
 const a=new TaskArchive(api,'owner','room');a.selected=task('first');a.changes=listing;const work=a.compare('secret.txt');await a.select('second');release({path:'secret.txt',diff:'old'});await work;assert.equal(a.diff,null);
});

test('an older poll cannot overwrite the refreshed completion',async()=>{
 const waiting=[];const a=new TaskArchive({request:()=>new Promise(r=>waiting.push(r))},'owner','room');a.selected=task('one','running');
 const old=a.refresh(),latest=a.refresh();waiting[1](task('one','completed'));await latest;
 waiting[0](task('one','running'));await old;assert.equal(a.selected.state,'completed');
});
test('live updates respect room and revision, keeping selection and list in sync',async()=>{
 const a=new TaskArchive({},'owner','room');
 const before={...task('one','running'),updated:13};
 a.selected=before;a.page={tasks:[before]};
 a.sync([{...before,updated:11,state:'queued'}]);
 a.sync([{...before,room_id:'other',updated:14,state:'failed'}]);
 assert.equal(a.selected.state,'running');
 a.sync([{...before,updated:14,state:'completed'}]);
 assert.equal(a.selected.state,'completed');assert.equal(a.page.tasks[0].state,'completed');
});
test('an accepted stop request is not sent again',async()=>{
 const a=new TaskArchive({request:async()=>{throw Error('unexpected mutation');}},'owner','room');
 a.selected={...task('one','stop_requested'),can_stop:true};
 await a.act('stop');
});
test('queue cancellation cannot turn into a running stop without another confirmation',async()=>{
 let calls=0;const a=new TaskArchive({request:async()=>{calls++;}},'owner','room');
 a.selected=task('one','running');
 await assert.rejects(a.act('stop','queued'),/상태가 바뀌었습니다/);
 assert.equal(calls,0);
});
test('stop carries a server-side state guard and refreshes instead of retrying on conflict',async()=>{
 const sent=[];
 const a=new TaskArchive({request:async(method,path)=>{
   if(method==='POST'){sent.push(path);throw Error('conflict');}
   return task('one','running');
 }},'owner','room');
 a.selected=task('one','queued');await assert.rejects(a.act('stop','queued'),/conflict/);
 assert.deepEqual(sent,['/api/tasks/one/stop?expected_state=queued']);assert.equal(a.selected.state,'running');
});
test('fresh list invalidates a slow comparison and wins against a previous list',async()=>{
 const jobs=[];const a=new TaskArchive({request:()=>new Promise(r=>jobs.push(r))},'owner','room');
 a.selected=task('first');a.changes=listing;
 const pending=a.compare('secret.txt'),first=a.inspect(),second=a.inspect();
 jobs[2](listing);await second;jobs[1]({...scope,files:[]});await first;
 jobs[0]({...scope,path:'secret.txt',diff:'+stale',staged:false});await pending;
 assert.equal(a.changes,listing);assert.equal(a.diff,null);
});
test('comparison is scoped to current task, path and side, invalidated on failure or access loss',async()=>{
 const ok={...scope,path:'secret.txt',diff:'+valid',staged:true};let response=ok;
 const a=new TaskArchive({request:async()=>response},'owner','room');
 a.selected=task('first');a.changes=listing;
 await a.compare(ok.path,true);assert.equal(a.diff,ok);
 for(const patch of [{path:'b'},{task_id:'other'},{staged:false},{read_only:false},{attribution:'task'}]){
   response={...ok,...patch};await assert.rejects(a.compare(ok.path,true));assert.equal(a.diff,null);
 }
 await assert.rejects(a.compare('b',true));
 response=ok;await a.compare(ok.path,true);
 a.sync([{...task('first'),can_inspect_changes:false}]);assert.equal(a.changes,null);assert.equal(a.diff,null);
 await assert.rejects(a.compare(ok.path,true));
 a.selected=task('first');response={...listing,task_id:'other'};await assert.rejects(a.inspect());assert.equal(a.changes,null);
});
for (const status of [403,404,409]) test('access or folder change clears previous files and patch '+status,async()=>{
 const api={request:async()=>{throw Object.assign(Error('no access'),{status});}};
 const a=new TaskArchive(api,'owner','room');
 a.selected=task('first');a.changes=listing;a.diff={...scope,path:'secret.txt',staged:true,diff:'old'};
 await assert.rejects(a.compare('secret.txt',true));assert.equal(a.changes,null);assert.equal(a.diff,null);
});
test('task detail keeps its verified public request during room refresh only for the same task',async()=>{
 const origin={role:'reviewer',room_id:'room',seq:2,message_id:'m2',text:'원문'};
 const t={...task('a'),original_request:origin};
 const a=new TaskArchive({request:async()=>t},'owner','room');
 await a.select('a');a.sync([task('a','completed')]);assert.deepEqual(taskOriginal(a.selected,'room'),origin);
 assert.equal(taskOriginal(a.selected,'other'),undefined);
 for(const patch of [{room_id:'other'},{seq:0},{message_id:''},{text:'  '},{role:'author'}]){
  assert.equal(taskOriginal({...t,original_request:{...origin,...patch}},'room'),undefined);
 }
 await a.select('b');assert.equal(a.selected,null);
});
test('search detail validates exact public text at UTF-16 offsets and rejects changed results',async()=>{
 const h={source:'result',offset:3,match:'프로젝트',prefix:'🚀 ',suffix:''};
 const original_request={message_id:'m',room_id:'room',seq:2,text:'🚀 프로젝트',role:'reviewer'};
 const t={...task('code'),title:'🚀 프로젝트',original_request,result:{text:'🚀 프로젝트'}};
 for(const source of ['title','review','result'])assert.equal(matchFor(t,{...h,source})?.source,source);
 assert.equal(matchFor(t,{...h,source:'request'}),undefined);
 assert.equal(matchFor(t,{...h,offset:2}),undefined);
 assert.equal(matchFor({...t,result:{text:'수정된 프로젝트'}},h),undefined);
 const a=new TaskArchive({request:async()=>({room_id:'room',owner_id:'alice',tasks:[{...t,search_hit:h}]})},'alice','room');
 await a.load('프로젝트');a.sync([t]);assert.deepEqual(a.hits.get(t.id),h);
 await a.load();assert.equal(a.hits.size,0);
});
test('a sent excerpt stays on its detail through a poll and never moves into archive rows',async()=>{
 const history_attachment={archived:true,provider:'codex',tag:'3210',title:'개인 기록',reference:'보낸 발췌'};
 const api={request:async(_,p)=>p.startsWith('/api/rooms')?{room_id:'room',owner_id:'owner',tasks:[task('x')]}:
    {...task(p.split('/').pop()),...(p.endsWith('/x')?{history_attachment,input_route:{service:'codex',account:'내 계정'},file_kinds:['text']}:{})}};
 const a=new TaskArchive(api,'owner','room');
 await a.load();await a.select('x');await a.refresh();
 assert.ok(!('history_attachment' in a.page.tasks[0]));
 a.sync([task('x','completed')]);
 assert.equal(a.selected.history_attachment,history_attachment);
 assert.equal(a.selected.input_route.account,'내 계정');
 assert.deepEqual(a.selected.file_kinds,['text']);
 assert.equal(a.page.tasks[0].input_route,undefined);
 assert.equal(a.page.tasks[0].file_kinds,undefined);
 assert.equal(a.page.tasks[0].history_attachment,undefined);
 await a.select('y');assert.equal(a.selected.history_attachment,undefined);
});
