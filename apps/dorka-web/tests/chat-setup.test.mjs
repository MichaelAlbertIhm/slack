import test from 'node:test';
import assert from 'node:assert/strict';
import {ApiError} from '../src/api.ts';
import {ChatSetup,orcaChats} from '../src/chat-setup.ts';
import {CodexSetup,validDeviceCode} from '../src/codex-setup.ts';

const empty=()=>({owner:'own',selected:'room',submissions:new Map(),state:{can_connect_orca:true,agents:[],connections:[]},
 room:{room:{id:'room',owner_id:'own'},members:[],tasks:[],approvals:[],collaborations:[]},refreshAfterWrite:async()=>{}});
const account={status:'connected',account:{email:'person@example.test'},targets:[]};
const session={orcaSessionId:'session-001',title:'검토',agent:'Claude',state:'idle',workspace:'C:/qa/folder'};
const worker={owner_id:'own',revision:2,id:'worker',name:'봄',binding:{provider:'claude_code',claude_target_id:'chat'}};
function ready(){
 const w=empty();
 w.room.members.push({kind:'agent',participant_id:worker.id,profile:worker});
 w.state.agents.push(worker);
 w.draft={loaded:true,content:{text:'초안',mode:true,recipient:'',reviewer:'',moderator:''},
   edit(patch){Object.assign(this.content,patch)},flush:async()=>true};
 w.api={request:async()=>({...account,targets:[{id:'chat',revision:2,agent_id:worker.id,state:'ready',title:'검토'}]})};
 return w;
}
test('Orca duplicate identities are unselectable and sibling chats keep their provider',()=>{
 const options=orcaChats([session,session,{...session,orcaSessionId:'session-003',agent:'Codex'},
   {...session,orcaSessionId:'session-004',state:'running'},{...session,orcaSessionId:'bad/id'}],[],'own');
 assert.equal(options.length,2);assert.equal(options[0].provider,'Codex');
 assert.match(options[0].info,/folder/);assert.equal(options[1].reason,'진행 중');
});
test('Orca discovery never runs without host permission',async()=>{
 const w=empty();w.state.can_connect_orca=false;let calls=0;w.api={request(){calls++}};
 const f=new ChatSetup(w,'orca',()=>{});
 await assert.rejects(f.refresh(),/소유자/);assert.equal(calls,0);
});
test('Orca deployment retains the chosen provider and same receipt after uncertain write',async()=>{
 const w=empty(),seen=[];
 w.api={request:async(_method,path,body)=>{
  if(path==='/api/orca/sessions')return {sessions:[session]};
  seen.push([path,body]);throw new ApiError(0,'uncertain');
 }};
 const f=new ChatSetup(w,'orca',()=>{});
 await f.refresh();f.select(session.orcaSessionId);await assert.rejects(f.deploy());
 f.select('other');w.selected='wrong';await assert.rejects(f.deploy());
 assert.deepEqual(seen[0],seen[1]);assert.equal(seen[0][1].expected_agent,'Claude');
 assert.equal(seen[0][1].orca_session_id,'session-001');
});
test('Claude rejects unverified identity, clears old targets, and never falls back to keys',async()=>{
 const w=ready(),f=new ChatSetup(w,'claude',()=>{});
 await f.refresh();assert.equal(f.chats.length,1);
 const calls=[];w.api={request:async(m,p)=>{calls.push(p);return {...account,account:{}};}};
 await f.refresh();assert.equal(f.checked,false);assert.equal(f.chats.length,0);
 assert.deepEqual(calls,['/api/claude/refresh']);
});
test('Claude new chat sends only explicit alias, title, worker name and receipt',async()=>{
 const w=empty();let call;
 w.api={request:async(m,p,body)=>{
  if(p==='/api/claude/refresh')return account;
  call={m,p,body};w.state.agents=[worker];w.room.members.push({kind:'agent',participant_id:worker.id,profile:worker});
  return {id:'worker',room_id:'room',target_id:'chat'};
 }};
 const f=new ChatSetup(w,'claude',()=>{});await f.refresh();f.select('@new');
 f.title='검토';f.name='봄';f.alias='sonnet';await f.deploy();
 assert.equal(call.p,'/api/rooms/room/claude/deploy');assert.ok(call.body.client_id);
 assert.deepEqual(call.body,{name:'봄',title:'검토',model:'sonnet',client_id:call.body.client_id});
 assert.ok(f.placed);
});
test('Claude resume rejects changed target, room lock and pending image without losing draft',async()=>{
 const w=ready(),f=new ChatSetup(w,'claude',()=>{});await f.refresh();f.select('chat');
 w.draft.content.files=[{kind:'image/png'}];assert.match(f.reason,/첨부/);
 w.draft.content.files=[{kind:'pdf'}];assert.equal(f.reason,'');
 w.refreshAfterWrite=async()=>{w.room.members[0].profile={...worker,revision:3};};
 await assert.rejects(f.compose(),/바뀌/);assert.equal(w.draft.content.text,'초안');
 assert.equal(w.draft.content.recipient,'');
 w.api={request:async()=>({...account,targets:[{id:'chat',room_id:'different',state:'ready'}]})};
 await f.refresh();assert.equal(f.chats[0].reason,'다른 방 전용');
});
test('Codex browser login only starts for a new isolated connection',async()=>{
 const w=empty(),calls=[];
 w.api={request:async(m,p,body)=>{
   calls.push(p);
   if(p==='/api/connections'){
     assert.equal(body.cwd,'');assert.equal(body.mode,'isolated');
     w.state.connections.push({id:'codex',mode:body.mode,status:'login_required',account:{}});
     return {id:'codex'};
   }
   if(p.endsWith('/refresh'))return {status:'login_required',account:{}};
   return {message:'인증 대기'};
 }};
 const f=new CodexSetup(w);await f.startLogin();await assert.rejects(f.startLogin());
 assert.deepEqual(calls,['/api/connections','/api/connections/codex/refresh','/api/connections/codex/login']);
 f.chooseConnection('');f.mode='existing';await assert.rejects(f.startLogin());assert.equal(calls.length,3);
});

const example={attempt:'c'.repeat(32),user_code:'SAMPLE-ONLY',verification_url:'https://auth.openai.com/codex/device',ttl_seconds:300};
test('Codex device authorization only accepts a direct provider link and short-lived code',()=>{
 assert.equal(validDeviceCode(example),true);
 for(const url of ['http://auth.openai.com/codex/device',example.verification_url+'?to=elsewhere','https://auth.openai.com.example.test/codex/device'])
  assert.equal(validDeviceCode({...example,verification_url:url}),false);
 for(const invalid of [{user_code:'1'},{user_code:'has space'},{attempt:'not-an-attempt'},{ttl_seconds:0},{ttl_seconds:301}])
  assert.equal(validDeviceCode({...example,...invalid}),false);
});
test('Codex late code is cancelled by opaque handle and never displayed after close',async()=>{
 const w=empty(),calls=[];
 w.state.connections=[{id:'c',mode:'isolated',status:'login_required',account:{}}];
 const f=new CodexSetup(w);f.chooseConnection('c');
 let finish;
 w.api={request:async(m,p,body)=>{
   if(p.endsWith('/refresh'))return {status:'login_required',account:{}};
   if(p.endsWith('/device'))return new Promise(resolve=>{finish=resolve});
   calls.push({p,body});
 }};
 const start=f.beginDevice();
 await new Promise(resolve=>setImmediate(resolve));await f.cancelDevice();finish(example);
 await assert.rejects(start);assert.equal(f.device,undefined);
 assert.deepEqual(calls,[{p:'/api/connections/c/device-cancel',body:{attempt:example.attempt}}]);
 assert.ok(!JSON.stringify(calls).includes(example.user_code));
});
test('account verification consumes the code without retrying authorization',async()=>{
 const w=empty(),c={id:'c',mode:'isolated',status:'login_required',account:{}};w.state.connections=[c];
 let issued=0;
 w.api={request:async(m,p)=>{if(p.endsWith('/device')){issued++;return example;}return {status:c.status,account:c.account};}};
 const f=new CodexSetup(w);f.chooseConnection('c');await f.beginDevice();assert.equal(f.device.user_code,example.user_code);
 c.status='connected';c.account={type:'chatgpt',email:'test@example.test'};await f.checkAccount();
 assert.equal(f.checked,true);assert.equal(f.device,undefined);assert.equal(issued,1);
});
test('failed cancellation cannot immediately trigger a second device sign-in',async()=>{
 const w=empty();w.state.connections=[{id:'c',mode:'isolated',status:'login_required',account:{}}];
 let release;
 w.api={request:async(m,p)=>{
  if(p.endsWith('/refresh'))return {status:'login_required',account:{}};
  if(p.endsWith('/device-cancel'))return new Promise((_,reject)=>{release=reject});
  return example;
 }};
 const f=new CodexSetup(w);f.chooseConnection('c');await f.beginDevice();
 const cancel=f.cancelDevice();assert.equal(f.cancelling,true);
 assert.equal(f.device,undefined);await assert.rejects(f.beginDevice());release(new Error('unavailable'));await cancel;
 assert.equal(f.requiresCheck,true);await assert.rejects(f.beginDevice());
 await f.checkAccount();assert.equal(f.requiresCheck,false);
});
