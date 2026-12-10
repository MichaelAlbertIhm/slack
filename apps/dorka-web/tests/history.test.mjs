import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HistoryBrowser} from '../src/history.ts';
import {Workspace} from '../src/workspace.ts';
import {emptyDraft} from '../src/draft.ts';
function fixture(){
 const records=new Map(),calls=[];
 const api={request:async(method,path,body)=>{
  calls.push({method,path,body});const id=path.split('/')[3];
  if(path.endsWith('/draft')){if(method==='GET')return records.get(id)??{content:emptyDraft(),revision:0};records.set(id,{content:structuredClone(body.content),revision:body.revision+1});return {revision:body.revision+1};}
  if(path==='/api/state')return {me:{id:'alice'},history:{job:{id:'recovered'}}};
  if(path.includes('/jobs/'))return {id:'recovered',kind:'scan',status:'completed',result:{candidates:[{id:'c',title:'공개 기록'}]}};
  if(path==='/api/history/scan')throw Error('network');
  return {room:{id}};
 }};
 const w=new Workspace(api,'alice'),h=new HistoryBrowser(w);h.chat={id:'chat',room_id:'b',title:'기록'};
 return {w,h,records,calls};
}
test('handoff preserves both room drafts, roles, whitespace and selection; stores a reference only',async()=>{
 const {w,h,records}=fixture();await w.selectRoom('b');w.draft.edit({text:'기존 요청\n  ',recipient:'agent',reviewer:'reviewer',selection_start:3});await w.selectRoom('a');w.draft.edit({text:'다른 작업실 초안'});
 await h.prepare();assert.equal(w.selected,'b');assert.equal(w.draft.content.text,'기존 요청\n  ');assert.equal(w.draft.content.recipient,'agent');assert.equal(w.draft.content.selection_start,3);assert.equal(w.draft.content.history_chat_id,'chat');assert.equal(records.get('a').content.text,'다른 작업실 초안');
});
test('different existing context is never silently replaced',async()=>{
 const {w,h}=fixture();await w.selectRoom('b');w.draft.edit({source_task:'previous'});await assert.rejects(h.prepare(),/다른 참조/);assert.equal(w.draft.content.source_task,'previous');assert.equal(w.draft.content.history_chat_id,'');
});
test('pending request prevents context handoff before switching rooms',async()=>{
 const {w,h}=fixture();await w.selectRoom('a');w.submissions.set('b',{});await assert.rejects(h.prepare(),/확인되지 않은/);assert.equal(w.selected,'a');
});
test('uncertain job start recovers the receipt without repeating POST',async()=>{
 const {h,calls}=fixture();await assert.rejects(h.start('scan'));assert.equal(h.job.id,'recovered');assert.equal(h.candidates.length,1);assert.equal(calls.filter(c=>c.method==='POST').length,1);
});
test('selection is independent of filtered rows and bounded at 30',()=>{
 const {h}=fixture();for(let i=0;i<30;i++)h.choose(String(i),true);assert.throws(()=>h.choose('overflow',true));h.choose('0',false);h.choose('overflow',true);assert.equal(h.selected.size,30);
});
