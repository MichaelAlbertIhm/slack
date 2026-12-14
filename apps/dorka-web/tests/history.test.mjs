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
 const w=new Workspace(api,'alice'),h=new HistoryBrowser(w);h.chat={id:'chat',room_id:'b',title:'기록',history_version:'v1'};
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
test('latest lines are opt-in, shared across lists and never trigger a new scan',async()=>{
 const {w,h}=fixture(),urls=[];
 w.api.request=async(method,path)=>{
  assert.equal(method,'GET');
  const u=new URL(path,'https://example.test');urls.push(u);
  const row={id:'row',title:'첫 메시지',...(u.searchParams.get('include_latest')==='true'?{latest_text:'최근 메시지'}:{})};
  if(u.pathname.endsWith('/p'))return {chats:[row],total:1};
  if(u.pathname.endsWith('/projects'))return {projects:[],matches:[row],total:0};
  return {id:'s',kind:'scan',status:'completed',result:{candidates:[row]}};
 };
 await h.poll('s');h.choose('row',true);
 assert.equal(h.candidates[0].latest_text,undefined);
 await h.toggleLatest('import');
 assert.equal(h.candidates[0].latest_text,'최근 메시지');assert.equal(h.selected.size,1);
 await h.projectsPage('첫');await h.project('p');
 assert.equal(h.matches[0].latest_text,h.chats[0].latest_text);
 assert.ok(urls.slice(1).every(u=>u.searchParams.get('include_latest')==='true'));
 await h.toggleLatest('chats');await h.project('p');
 assert.equal(h.chats[0].latest_text,undefined);
});
test('hiding and restoring only use selected ids in their original scan',async()=>{
 const {w,h}=fixture(),writes=[];
 let hidden=false;
 w.api.request=async(method,path,body)=>{
  if(method==='POST'){
   assert.equal(path,'/api/history/candidates/visibility');
   writes.push(body);hidden=body.hidden;return {hidden};
  }
  if(path.includes('receipt?'))return {id:'receipt',scan_id:'s',kind:'preview',status:'completed',result:{}};
  const visible=hidden===path.includes('hidden=true');
  return {id:'s',kind:'scan',status:'completed',result:{candidates:visible?[{id:'item'}]:[],hidden_total:Number(hidden)}};
 };
 await h.poll('receipt');h.choose('item',true);await h.changeVisibility();
 assert.equal(h.hiddenTotal,1);assert.equal(h.selected.size,0);assert.equal(h.candidates.length,0);
 await h.showHidden(true);h.choose('item',true);
 await assert.rejects(h.start('import'),/복원/);
 await h.changeVisibility();assert.equal(h.hidden,false);assert.equal(h.candidates.length,1);
 assert.deepEqual(writes,[true,false].map(hidden=>({scan_id:'s',candidate_ids:['item'],hidden})));
});
test('delete checks a draft and imported revision, and only drops the copy on success',async()=>{
 const {w,h}=fixture();const chat=h.chat;chat.imported=144.125;
 await w.selectRoom('b');w.draft.edit({history_chat_id:chat.id});await w.selectRoom('a');
 await assert.rejects(h.deleteCopy(chat),/참조/);
 w.drafts.get('b').edit({history_chat_id:''});
 h.chats=[chat];h.matches=[chat];h.candidates=[{id:'source'}];
 h.job={result:{imported:[{id:chat.id,candidate_id:'source'}]}};
 let changed=true;
 w.api.request=async(method,path)=>{
  assert.equal(method,'DELETE');assert.equal(path,'/api/history/chats/chat?imported=144.125');
  if(changed)throw Error('409');return {deleted:true};
 };
 await assert.rejects(h.deleteCopy(chat),/409/);assert.equal(h.chat,chat);
 changed=false;await h.deleteCopy(chat);assert.equal(h.chat,null);
 assert.equal(h.chats.length+h.matches.length+h.job.result.imported.length,0);
 assert.equal(h.candidates.length,1);
});
test('search across titles and project-specific pages keep separate cursors',async()=>{
 const {w,h}=fixture(),urls=[];
 w.api.request=async(_,path)=>{
  const url=new URL(path,'https://example.test');urls.push(url);
  if(url.pathname.endsWith('/p'))return {chats:[{id:url.searchParams.get('offset')}],total:2};
  return {projects:[{id:'p'}],total:1,matches:[{id:url.searchParams.get('chat_offset')??'0'}],match_total:2};
 };
 await h.projectsPage('대화 & 설정');
 await h.moreMatches();
 assert.deepEqual(h.matches.map(x=>x.id),['0','1']);
 assert.equal(urls[1].searchParams.get('q'),'대화 & 설정');
 for(const url of urls)assert.equal(url.searchParams.get('room_links'),'true');
 await h.project('p',false,'검토');await h.project('p',true);
 assert.equal(urls[3].searchParams.get('q'),'검토');
 assert.deepEqual(h.chats.map(x=>x.id),['0','1']);
});
test('new search or closed view discards stale projects and conversations',async()=>{
 const {w,h}=fixture();
 let finish;
 w.api.request=async(_,path)=>path.includes('earlier')?new Promise(resolve=>{finish=resolve;}):{projects:[{id:'new'}],total:1};
 const earlier=h.projectsPage('earlier');
 await h.projectsPage('later');
 finish({projects:[{id:'ignored'}],total:1});await earlier;
 assert.equal(h.projects[0].id,'new');
 assert.equal(h.chat,null);
 const load=h.project('earlier');h.resetView();
 finish({chats:[{id:'ignored'}],total:1});await load;
 assert.equal(h.chats.length,0);
});
test('a conflicting draft stays in its original room without a visible switch',async()=>{
 const {w,h}=fixture();
 await w.selectRoom('b');w.draft.edit({history_chat_id:'previous'});
 await w.selectRoom('a');w.draft.edit({text:'이 방에서 계속'});
 await assert.rejects(h.prepare(),/다른 참조/);
 assert.equal(w.selected,'a');assert.equal(w.draft.content.text,'이 방에서 계속');
});
test('wrong page cannot overwrite an existing read-only transcript',async()=>{
 const {w,h}=fixture();
 const first={id:'chat',offset:0,total:2,body:{messages:[{role:'user',text:'첫 글'}]}};
 w.api.request=async()=>first;
 await h.read('chat');
 await assert.rejects(h.read('chat',true),/다시 열어/);
 assert.equal(h.chat.body.messages.length,1);
});
test('a completed import cannot reset an active reader or clear later selections twice',async()=>{
 const {w,h}=fixture();
 const requests=w.api.request;
 w.api.request=async(method,path)=>path.includes('/jobs/')?{id:'finished',kind:'import',status:'completed',result:{failures:[{id:'skip'}]}}:requests(method,path);
 h.choose('ok',true);h.choose('skip',true);
 await h.poll('finished');
 assert.equal(h.chat.id,'chat');assert.deepEqual([...h.selected],['skip']);
 h.choose('later',true);await h.poll('finished');
 assert.deepEqual([...h.selected],['skip','later']);
});
test('re-importing the same conversation cannot mix old and new pages',async()=>{
 const {w,h}=fixture();
 w.api.request=async()=>({id:'chat',imported:10,offset:0,total:2,body:{messages:[{role:'user',text:'이전'}]}});
 await h.read('chat');
 w.api.request=async()=>({id:'chat',imported:20,offset:1,total:2,body:{messages:[{role:'user',text:'이후'}]}});
 await assert.rejects(h.read('chat',true),/변경/);
 assert.equal(h.chat.body.messages.length,1);
});
test('reopening after preview restores scan results without rescanning or retaining stale choices',async()=>{
 const {w,h}=fixture();const requests=[];
 w.api.request=async(method,path)=>{
  requests.push(method+' '+path);
  return path.includes('/scan-2?')?{id:'scan-2',kind:'scan',status:'completed',result:{limited:true,candidates:[{id:'new'}]}}:
   {id:'preview',kind:'preview',status:'completed',scan_id:'scan-2',result:{candidate_id:'new'}};
 };
 h.choose('old',true);await h.poll('preview');
 assert.equal(h.selected.size,0);assert.equal(h.candidates[0].id,'new');assert.ok(h.scanLimited);
 h.choose('new',true);await h.poll('preview');
 assert.equal(h.selected.size,1);
 assert.equal(requests.length,3);assert.ok(requests.every(s=>s.startsWith('GET')));
});
test('stale polling cannot undo a cancelled scan',async()=>{
 const {w,h}=fixture();let finish;
 w.api.request=async()=>new Promise(r=>{finish=r;});
 const late=h.poll('scan');
 w.api.request=async()=>({id:'scan',kind:'scan',status:'cancelled',result:{}});
 await h.poll('scan');finish({id:'scan',kind:'scan',status:'running',result:{}});
 await late;assert.equal(h.job.status,'cancelled');
});
test('a cancelled import clears only confirmed successes',async()=>{
 const {w,h}=fixture();const request=w.api.request;
 w.api.request=async(method,path)=>path.includes('/jobs/')?
  {id:'stopped',kind:'import',status:'cancelled',result:{imported:[{id:'saved',candidate_id:'ok'}]}}:request(method,path);
 h.choose('ok',true);h.choose('unfinished',true);await h.poll('stopped');
 assert.deepEqual([...h.selected],['unfinished']);
});
test('changed source needs a new scan before a retry and cannot be silently resubmitted',async()=>{
 const {w,h}=fixture();const request=w.api.request;const mutations=[];
 w.api.request=async(method,path)=>{
  if(method==='POST')mutations.push(path);
  if(path.includes('/jobs/changed'))return {id:'changed',kind:'import',status:'completed',result:{failures:[{id:'source'}]}};
  if(path.includes('/jobs/fresh'))return {id:'fresh',kind:'scan',status:'completed',result:{candidates:[{id:'source'}]}};
  return request(method,path);
 };
 h.choose('source',true);await h.poll('changed');
 assert.ok(h.staleSelection);await assert.rejects(h.start('import'),/다시/);assert.equal(mutations.length,0);
 h.choose('source',false);assert.throws(()=>h.choose('source',true),/다시/);
 await h.poll('fresh');h.choose('source',true);assert.equal(h.staleSelection,false);
});
test('a delayed read after closing the library cannot replace the new thread or its second page',async()=>{
 let done;
 const old=new Promise(resolve=>done=resolve);
 const browser=new HistoryBrowser({api:{request:async(_,path)=>{
   if(path.includes('/first?'))return old;
   const offset=Number(new URL(path,'https://example.test').searchParams.get('offset'));
   return {id:'second',title:'검토',room_id:'b',imported:4,offset,total:2,body:{messages:[{text:'second '+offset}]}};
 }}});
 const late=browser.read('first');
 browser.resetView();
 await browser.read('second');await browser.read('second',true);
 done({id:'first',title:'검토',room_id:'a',offset:0,body:{messages:[{text:'first'}]}});
 await late;
 assert.equal(browser.chat.id,'second');
 assert.deepEqual(browser.chat.body.messages.map(m=>m.text),['second 0','second 1']);
});
test('only an explicit confirmation may update a pinned excerpt in the same draft and room',async()=>{
 const {w,h,records}=fixture();
 await h.prepare();assert.equal(records.get('b').content.history_version,'v1');
 w.draft.edit({text:'내 요청',recipient:'agent',reviewer:'reviewer',selection_start:3});
 h.chat={...h.chat,history_version:'v2',room_id:'moved'};
 await assert.rejects(h.reconfirm('chat'),/작업실/);
 assert.equal(w.selected,'b');assert.equal(w.draft.content.history_version,'v1');
 h.chat.room_id='b';await h.reconfirm('chat');
 const saved=records.get('b').content;
 assert.equal(saved.text,'내 요청');assert.equal(saved.recipient,'agent');assert.equal(saved.reviewer,'reviewer');
 assert.equal(saved.history_version,'v2');assert.equal(saved.selection_start,3);
 w.draft.edit({history_chat_id:''});assert.ok(!('history_version' in w.draft.content));
 await assert.rejects(h.reconfirm('chat'),/첨부/);
 delete h.chat.history_version;await assert.rejects(h.prepare(),/업데이트/);
});
