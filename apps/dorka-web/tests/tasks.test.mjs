import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TaskArchive} from '../src/tasks.ts';
const task=(id,state='interrupted')=>({id,room_id:'room',state,can_recover:true,can_stop:true,can_inspect_changes:true});
test('paging keeps applied search conditions and late detail cannot replace a new selection',async()=>{
 const calls=[];let release;const api={request:async(m,p)=>{calls.push(p);if(p==='/api/tasks/old')return new Promise(r=>release=r);if(p.startsWith('/api/tasks/'))return task(p.split('/').pop());const url=new URL(p,'http://local');return {room_id:'room',owner_id:'owner',tasks:[],query:url.searchParams.get('q'),state:url.searchParams.get('state'),before:url.searchParams.get('before'),next_cursor:'next',has_more:true};}};
 const a=new TaskArchive(api,'owner','room');await a.load('한글 %_','failed');await a.next();assert.match(calls[1],/q=%ED%95%9C%EA%B8%80\+%25_/);assert.match(calls[1],/state=failed/);
 const old=a.select('old');await a.select('new');release(task('old'));await old;assert.equal(a.selected.id,'new');
 await a.previous();assert.equal(a.cursors.length,1);
});
test('wrong owner/room pages are discarded and recovery is sent only once while pending',async()=>{
 let release,count=0;const api={request:async(m,p)=>{if(m==='POST'){count++;return new Promise(r=>release=r);}if(p.startsWith('/api/rooms'))return {room_id:'other',owner_id:'owner',tasks:[task('leak')]};return task('one','completed');}};
 const a=new TaskArchive(api,'owner','room');await a.load();assert.equal(a.page,null);a.selected=task('one');
 const work=a.act('recover');await a.act('recover');assert.equal(count,1);release({});await work;assert.equal(a.selected.state,'completed');
});
test('late diff is discarded after switching tasks',async()=>{
 let release;const api={request:async(m,p)=>p.includes('/diff?')?new Promise(r=>release=r):task('second')};
 const a=new TaskArchive(api,'owner','room');a.selected=task('first');const work=a.compare('secret.txt');await a.select('second');release({path:'secret.txt',diff:'old'});await work;assert.equal(a.diff,null);
});

test('an older poll cannot overwrite the refreshed completion',async()=>{
 const waiting=[];const a=new TaskArchive({request:()=>new Promise(r=>waiting.push(r))},'owner','room');a.selected=task('one','running');
 const old=a.refresh(),latest=a.refresh();waiting[1](task('one','completed'));await latest;
 waiting[0](task('one','running'));await old;assert.equal(a.selected.state,'completed');
});
