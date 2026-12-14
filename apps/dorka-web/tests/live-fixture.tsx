import {ManualChecklist} from './ManualChecklist';
import {tagsFor} from '../src/identity';
// Browser-only test entry. It is not imported or served by the production build.
import React from 'react';
import {createRoot} from 'react-dom/client';
import '@mantine/core/styles.css';
import '../src/style.css';import '../src/fonts.css';import '../src/layout.css';import '../src/agent-rail.css';
import {LiveApp} from '../src/LiveApp';
import {ApiError} from '../src/api';
import {emptyDraft} from '../src/draft';
const preview=import.meta.env.MODE==='preview';
// Test-only mock for browsers which shrink just the visual viewport.
if(location.search.includes('keyboard-overlay')&&window.visualViewport){
 Object.defineProperties(window.visualViewport,{
   height:{get:()=>document.activeElement?.matches('textarea,input')?306:window.innerHeight},
   offsetTop:{get:()=>document.activeElement?.matches('textarea,input')?28:0},
   scale:{get:()=>location.search.includes('pinch')?1.5:1}
 });
}
let authenticated=preview;
const firstVisit=location.search.includes('first-visit');
let lostRoom=location.search.includes('lost-room'),failedRead=false,loginPhase='idle';
const roomWrites=new Map<string,{id:string;name:string}>();
const me={id:'fixture-alice',name:'검증 계정'};
const commonSkills=['웹 검색·출처 검증','파일 읽기·근거 추출','파일 쓰기·수정','셸·실행 검증','브라우저 조작','자료 요약·근거 정리','인계·협업','검토·상호 피드백'].map((name,i)=>({
 name,id:['web_search','file_read','file_write','shell','browser','evidence','handoff','review'][i],
 instructions:['필요한 최신 사실을 검색하고 원 출처와 확인 시점을 남긴다.','허용된 파일을 읽고 경로·구간·원문 근거를 보존한다.','허용된 범위에서 변경하고 기존 사용자 작업을 보존하며 결과를 확인한다.','허용된 명령을 실행하고 종료 코드와 검증 결과를 기록한다.','허용된 화면 작업을 수행하고 로그인·민감한 확정 단계는 사용자에게 연결한다.','관측 사실, 추정, 미확인 사항을 구분하고 출처를 연결한다.','목표·완료 조건·현재 상태·결과물·남은 일을 명시해 인계한다.','과업의 지시와 수행 품질을 근거에 따라 평가하고 구체적 개선 행동을 제안한다.'][i]
}));
let skillsLost=location.search.includes('skills-lost'),skillsConflict=location.search.includes('skills-conflict');
const agent={skill_config:{disabled:[],custom:[],deny_tools:[]},id:'fixture-agent',name:'소라',role:'문서 검토',owner_id:me.id,revision:0,character_id:'sora',capability_status:'configured_only',binding:{}};
let sampleClaude=false;
const sampleOrca=[
 {orcaSessionId:'qa-first-937de1',title:'설계 검토',agent:'Claude',workspace:'Dorka',state:'idle'},
 {orcaSessionId:'qa-other-a38912',title:'설계 검토',agent:'Codex',workspace:'Dorka',state:'done'},
 {orcaSessionId:'qa-working-88113a',title:'요청 기록 정리',agent:'Codex',workspace:'작업실',state:'running'}
];
const agents:any[]=[agent];const connections:any[]=[];
const rooms=[{id:'a',name:'첫 작업실'},{id:'b',name:'두 번째 작업실'},{id:'c',name:'빈 작업실'}];

if(location.search.includes('room-list'))for(let n=4;n<=60;n++){
 const name=[49,50].includes(n)?'모바일 검수':(n%2?'배포':'설계')+' 작업실 '+n;
 rooms.push({id:'room-'+String(n).padStart(4,'0'),name});
}
let simulateConflict=location.search.includes('draft-conflict');
let loseReceipt=location.search.includes('lost-receipt');
const localConnections:any[]=[];
if(location.search.includes('picker-demo')){
  localConnections.push({name:'작업실 서버',id:'local-demo',base_url:'http://127.0.0.1:11434/v1',models:['dorka-small','dorka-large','dorka-vision-2026-12'],revision:1,check:null});
  Object.assign(agent,{capability_status:'local_api',revision:2,binding:{provider:'local_api',connection_id:'local-demo',model:'dorka-small'}});
}
const simulatedThreads:any[]=[];
const simulatedDeployments=new Map<string,{id:string;room_id:string}>();
const loggedInto=new Set<string>();
const placements=new Map<string,{id:string;room_id:string}>();
let receiptLost=location.search.includes('lost-placement');
const uploadedFiles=new Map<string,string>();
const drafts=new Map<string,any>();const messages:any[]=[];const tasks:any[]=[];
const approvals:any[]=[];
const flows:any[]=[];
const attentionDemo=location.search.includes('issues');
if(preview||location.search.includes('crew')){
 for(const [id,name,role,state] of [['work','아리','구현','running'],['wait','노아','검토','running'],['queue','루나','검토','queued'],['error','미오','조사','failed']]){
  agents.push({...agent,id,name,role,capability_status:'codex',character_id:({work:'ari',wait:'noah',queue:'rin',error:'kai'} as Record<string,string>)[id],binding:{provider:'codex'}});
  tasks.push({room_id:'a',id:`task-${id}`,agent_id:id,agent_name:name,can_stop:state==='queued'||state==='running',can_recover:state==='failed',title:id==='work'?'프로젝트 가져오기 흐름 검토':id==='queue'?'검색 결과 비교':id==='wait'?'모바일 회귀 테스트':'대화 목록 동기화',state,result:null});
 }
 approvals.push({id:'fixture-approval',task_id:'task-wait',kind:'명령 실행 승인',details:{command:'npm test',cwd:'Dorka / web',reason:'체험용 예시입니다. 승인해도 명령을 실행하지 않습니다.'}});
}
if(location.search.includes('card-decision')){
 const queued=tasks.find(t=>t.state==='queued');if(queued)queued.queue_position=3;
 if(location.search.includes('file-only')&&approvals[0])
   Object.assign(approvals[0],{kind:'item/fileChange/requestApproval',details:{grantRoot:'Dorka / web / components',reason:'모바일 레이아웃 수정'}});
}
if(location.search.includes('moderation')){
 const mismatch=location.search.includes('mod-error'),noRights=location.search.includes('member-view'),active=location.search.includes('pending-stop');
 const text='작업실에서 접은 화면의 카드 높이만 줄여 주세요. 색과 버튼 순서는 유지하세요.';
 const note=mismatch?'관찰 결과 확인 필요 · 개입 근거 발화와 수정 지시를 확인할 수 없습니다.':'요청에 없던 색상과 버튼 순서 변경을 제안했습니다.';
 const task={room_id:'a',created:Date.now()/1000,can_stop:false};
 tasks.push({...task,id:'work-done',agent_id:'work',title:'카드 높이 조절',state:'completed',result:{text:'카드 높이를 36px로 조절했습니다.'}},
 {...task,id:'review-active',agent_id:'wait',title:'검토 · 카드 높이 조절',state:active?'stop_requested':'stopped',result:{text:'버튼 위치와 색도 바꾸겠습니다.'}},
 {...task,id:'blocked-worker',agent_id:'queue',title:'대화 제목 변경',state:'completed',result:{text:'대화 제목 예시입니다.'}});
 flows.push({id:'held-review',room_id:'a',state:'held',request_text:text,worker_task_id:'work-done',review_task_id:'review-active',
   reviewer_id:'wait',moderator_id:'error',note,can_stop:!noRights,checks:[{action:'continue',source_task_id:'work-done',observed:'카드 높이를 36px로 조절했습니다.',reason:'요청 범위 안입니다.'},
    {action:mismatch?'error':'hold',source_task_id:'review-active',observed:'1차 결과 검토가 끝났습니다. 버튼 위치와 색도 바꾸겠습니다.',reason:note,
      correction:mismatch?'':'높이만 검토하고 색상과 버튼 순서는 유지하세요.'}]},
 {id:'blocked-stage',room_id:'a',state:'blocked',worker_task_id:'blocked-worker',note:'검토자 설정 또는 연결이 변경되어 자동 인계를 보류했습니다.',request_text:'대화 제목을 변경하세요.',can_stop:!noRights,checks:[]});
}
if(attentionDemo&&approvals.length){
  const when=Date.now()/1000;
  const file='Dorka / web / '+('디자인가이드-'.repeat(16))+'설정';
  Object.assign(approvals[0],{expires:when+254,kind:'item/commandExecution/requestApproval',
    details:{command:'npm run test -- '+('profile '.repeat(28)),cwd:file,reason:'모바일 목록에서 상태가 올바르게 보이는지 확인합니다.',threadId:'sample-thread',turnId:'sample-turn',itemId:'sample-item'}});
  approvals.push({id:'file-change',task_id:'task-wait',kind:'item/fileChange/requestApproval',expires:when+114,
    details:{grantRoot:'Dorka / web / components',reason:'좁은 화면에서 작업 카드가 잘리지 않도록 수정합니다.'}});
  approvals.push({id:'other-command',task_id:'task-work',kind:'item/commandExecution/requestApproval',expires:when+32,
    details:{command:'npm run build',reason:'웹 빌드를 확인합니다.'}});
  if(location.search.includes('same-kind')){
    approvals.push({id:'scoped-command',task_id:'task-wait',kind:'item/commandExecution/requestApproval',expires:when+160,
      details:{command:'npm run test',cwd:'Dorka / desktop',additionalPermissions:{fileSystem:{read:['reports']}}}});
  }
  if(location.search.includes('expired'))approvals[0].expires=when-1;
  flows.push({id:'flow-1',state:'held',worker_task_id:'task-wait',reason:'작업 범위를 벗어난 변경이 있어 검토가 필요합니다.'});
  flows.push({id:'flow-2',state:'blocked',worker_task_id:'task-queue',note:'담당자가 아직 연결되지 않았습니다.'});
}
if(location.search.includes('long')&&tasks.length){
 rooms[0].name='모바일에서 프로젝트와 대화 가져오기 점검 회의';
 agents[1].name='프로젝트연동검토담당';
 tasks[0].title='프로젝트와 대화 내역을 불러온 다음 마지막 요청을 정상적으로 표시하는지 검토';
 tasks[0].result={text:'https://example.test/'+ 'unbroken'.repeat(20)};
}
if(location.search.includes('archive')&&tasks.length){
  for(let i=1;i<=85;i++)tasks.push({room_id:'a',id:'arch-'+i,agent_id:'work',state:'completed',title:'모바일 접근성 검토 '+i,
    elapsed_seconds:i*7,requester_name:'운영자',created:1765000000-i*6300,
    result:{text:i===1?'검토 결과입니다.\n\n'+('안전 영역과 화면 너비를 점검했습니다.\n'.repeat(60))+'검토 끝.':'기록 '+i+' 정리 완료'}});
}
if(location.search.includes('stopping')&&tasks.length){tasks[0].state='stop_requested';tasks[0].can_stop=false;}
if(location.search.includes('profile-mix')&&tasks.length){
  tasks.push({room_id:'a',id:'held',agent_id:'work',title:'디자인 가이드 적용',state:'failed'},
    {room_id:'a',id:'older',agent_id:'work',title:'지난 검증',state:'failed'});
  flows.push({id:'held-1',worker_task_id:'held',state:'held',reason:'승인 범위 확인 필요'});
}
if(location.search.includes('private-agent')&&tasks.length){
  Object.assign(agents[1],{owner_id:'another',shared:1,binding:{connected:false}});
}
const appendMessage=(id:string,body:string,props:Record<string,unknown>={})=>{
 const m={room_id:id,id:crypto.randomUUID(),seq:messages.filter(row=>row.room_id===id).length+1,
   sender_name:me.name,sender_id:me.id,target_name:'모두',target_kind:'all',body,created:Date.now()/1000,...props};
 messages.push(m);return m;
};
if(location.search.includes('timeline')){
 const when=Date.now()/1000-40000;
 const deep=location.search.includes('origin-deep');
 const original='모바일 작업실 확인\n접고 펼쳐도 마지막으로 본 문장과 초안이 유지되는지 확인해 주세요.'+
   (location.search.includes('origin-full')?Array.from({length:32},(_,i)=>'\n'+(i+1)+'. 화면을 접고 회사 작업실에서 사용하던 초안의 담당자가 같은지 비교해 주세요.').join(''):'');
 const second='모바일 작업실 확인\n두 번째 요청에서는 하단 메뉴의 표시 순서를 확인해 주세요.';
 if(deep){
   tasks.push({id:'old-worker',agent_id:'work',room_id:'a',state:'completed',created:when+160,ended:when+301*80+10,
     title:'모바일 작업실 확인',result:{text:'접기 전과 같은 문장과 초안이 남았습니다.'}},
     {id:'old-review',agent_id:'review',agent_name:'노아',room_id:'a',state:'completed',created:when+301*80+11,ended:when+301*80+20,
     title:'검토 · 모바일 작업실 확인',result:{text:location.search.includes('answer-full')?Array.from({length:40},(_,i)=>(i+1)+'. 담당자와 초안이 일치하고 펼친 대화에서 답변을 이어 읽었습니다.').join('\n'):'두 화면에서 동일한 초안을 확인했습니다.'}});
   flows.push({id:'old-flow',room_id:'a',state:'completed',message_id:'m2',request_text:original,worker_task_id:'old-worker',review_task_id:'old-review'});
 }
 for(let seq=1;seq<=301;seq++){
  const peer=seq%3===0;
  appendMessage('a',deep&&seq===2?original:deep&&seq===3?second:seq===299?'목록에서 선택한 대화를 다시 열 때 위치도 복원해 주세요.':
    seq===300?'모바일에서 먼저 확인할게요.':seq===301?'방금 새 버전을 확인했어요.':'메시지 '+seq+' · 시안과 작업 내용을 확인했습니다.',{
      id:'m'+seq,created:when+seq*80,...(peer?{sender_name:'유진',sender_id:'peer'}:{}),
      ...(seq===299?{target_name:'아리',target_kind:'agent',target_id:'work'}:{})});
 }
 tasks.forEach((t,i)=>{t.created=when+2000-i*60;});
 tasks.push({id:'task-reply',agent_id:'work',room_id:'a',state:'completed',created:when+299*80,ended:when+300*80+12,
   title:'목록에서 선택한 대화를 다시 열 때 위치도 복원해 주세요.',result:{text:'대화별로 마지막에 읽은 위치를 저장했습니다.\n\n다른 작업실에 다녀와도 읽던 메시지에서 이어집니다.'}});
 flows.push({id:'flow-reply',room_id:'a',state:'completed',message_id:'m299',worker_task_id:'task-reply'});
}
if(location.search.includes('lengthy')&&tasks.length){
  tasks.push({room_id:'a',id:'long-answer',agent_id:'work',state:'completed',created:Date.now()/1000,
    title:'최종 점검 보고서',result:{text:Array.from({length:52},(_,i)=>'검토 항목 '+(i+1)+' · 대화 위치를 확인했습니다.').join('\n')}});
}
if(location.search.includes('fold-read')){
 const paragraph=' · 대화와 상세 내역에서 화면 전환 이후에도 같은 문장을 확인하고 이어서 읽을 수 있는지 점검했습니다.';
 const count=location.search.includes('brief-fold')?16:52;
 const lines=Array.from({length:count},(_,i)=>'검토 '+(i+1)+paragraph);
 const text=location.search.includes('fold-code')?['## 확인한 값','```ts',...lines.map((_,i)=>'// 검토 '+(i+1)), '```'].join('\n'):lines.join(location.search.includes('fold-prose')?' ':'\n');
 tasks.push({room_id:'a',id:'fold-read',agent_id:'work',state:'completed',created:Date.now()/1000,
    title:'화면 크기별 확인 결과',result:{text}});
}
if(location.search.includes('render-result')){
 const code='const status = checks.filter(item => item.passed).map(item => item.title).join(", ");';
 const text=['## 모바일 작업실 점검','접은 화면과 펼친 화면에서 같은 작업을 이어갈 수 있습니다.','',
   '| 화면 | 작업 기록 | 담당자 |','| --- | ---: | --- |','| 커버 | 13 | 아리 |','| 가로 | 12 | 노아 |',
   '','### 점검 코드','```js',code,'if (status) {','  console.log(status);','}','```',
   '','- 작성하던 내용 유지','- 승인 위치와 결과 확인','',...Array.from({length:15},(_,i)=>'검토 '+(i+1)+' · 폭 변경 후 표시 상태를 확인했습니다.')].join('\n');
 tasks.push({id:'formatted',room_id:'a',agent_id:'work',state:'completed',title:'작업실 표시 검토',requester_name:'한결',elapsed_seconds:78,result:{text},created:Date.now()/1000});
}
if(location.search.includes('answer-set')){
 agents[1].name=agents[2].name='한별';
 ['문장'.repeat(58),'가'.repeat(720),'나'.repeat(721),Array(10).fill('열 줄').join('\n'),Array(11).fill('열한 줄').join('\n'),
  '검토한 결과는 다음과 같습니다.\r\n'+('공백없는파일이름'.repeat(100))+'🙂',
  '```py\r\nprint("완료🙂")\r\n```\r\n'+'검토 완료\n'.repeat(14)].forEach((text,i)=>{
  tasks.push({id:i?'case-'+(i-1):'measure-short',agent_id:i%2?'work':'wait',room_id:'a',state:'completed',created:1800000000+i,
    title:i>4?'작업실의 접힌 화면과 펼친 화면에 대한 접근성 및 긴 문장 검사 · v2.0'+(i-1):i?'경계 사례 '+(i-1):'줄바꿈 측정',result:{text}});
 });
}
if(location.search.includes('huge-result')){
 for(let i=0;i<4;i++)tasks.push({id:'huge'+i,room_id:'a',agent_id:'work',state:'completed',title:'긴 점검 결과 '+i,
   result:{text:('검토 결과 🙂\n').repeat(22000)+'마지막 확인 '+i},created:Date.now()/1000+i});
}
const reviewRoot={task_id:'review',root:'C:/fixture',cwd:'C:/fixture',read_only:true,attribution:'current_worktree'};
const reviewFiles=[
 ['src/mobile/Composer.tsx','MM'],['app/styles.css',' M'],['tests/mobile/검색 결과.ts','R ','tests/query.ts'],
 ['assets/icon.png','??'],['assets/bundle.js','??'],['tests/changes.txt',' M'],['src/mobile/empty.ts','A '],
 ...Array.from({length:location.search.includes('many-files')?493:25},(_,i)=>['src/mobile/'+i+'/상세 보기 폴더/CompactComposerWithProjectAndTeamContext.ts',' M'])
].map(([path,status,original_path])=>({path,status,original_path:original_path??null,staged:![' ','?'].includes(status[0]),unstaged:status[1]!==' '}));
if(location.search.includes('git-review')){
 const execution_checks=[['completed',0,1073],['failed',1,43],['completed',null,0],['completed',0,68],['declined',null,null]]
  .map(([status,exitCode,durationMs],i)=>({id:'command-'+i,status,exitCode,durationMs}));
 tasks.push({id:'review',room_id:'a',agent_id:'work',state:'completed',title:'모바일 입력창 수정',requester_name:'한결',elapsed_seconds:78,
  can_inspect_changes:true,result:{text:'입력창 높이를 줄이고 폴드 화면 테스트를 추가했습니다. 일부 명령의 실패 원인을 확인해 주세요.',execution_checks},created:Date.now()/1000});
}
if(location.search.includes('roster')){
 for(let n=1;n<=55;n++){
   const duplicate=n<3;
   const id='crew-'+n.toString().padStart(4,'0');
   const profile={...agent,id,name:duplicate?'한별':n===55?'마지막 분석가':n===4?'문서 전담':n===5?'외부 코덱스':n===6?'연결 종료 예정':'모바일 화면 개발팀 작업자 '+n,
     role:duplicate?'품질 검토':n%2?'검토':'개발',character_id:n%2?'ari':'noah',
     owner_id:n===2||n===5?'other':me.id,owner_name:n===2||n===5?'협업 계정':'검증 계정',
     shared:true,capability_status:n===4?'configured_only':duplicate?'local_api':'codex',
     binding:n===2||n===5?{connected:false}:{provider:duplicate?'local_api':n===4?'':'codex'}};
   if(n<=3)agents.splice(n-1,0,profile);
   else agents.push(profile);
 }
}
if(location.search.includes('invalid-role'))drafts.set('a',{content:{...emptyDraft(),mode:true,recipient:'work',text:'역할 변경 점검',moderator:'crew-0004'},revision:2,updated:1});
if(location.search.includes('keyboard')){
  const text=Array.from({length:16},(_,i)=>`문단 ${i+1} · 폴드 두 화면에서 한글🙂 입력을 확인합니다.`).join('\n');
  const end=new TextEncoder().encode(text).length;
  drafts.set('a',{content:{...emptyDraft(),mode:true,text,recipient:'work',reviewer:'wait',moderator:'error',source_task:'formatted',
    selection_start:end,selection_end:end,scroll:420},revision:4,updated:1});
  agents.find(a=>a.id==='work').name='모바일 인터페이스 개발 담당자 아리';
}
if(firstVisit){rooms.length=0;agents.length=0;}
if(location.search.includes('skills')&&agents.length>1){
  agents[1].skill_config={disabled:['browser'],deny_tools:['file_write'],custom:Array.from({length:location.search.includes('skills-many')?20:1},(_,i)=>({
    id:'custom_'+i,name:i?'품질 확인 지침 '+(i+1):'원문 보존',instructions:i?'출력 결과를 확인하세요.':'근거와 원문을 함께 보존하세요.',enabled:true}))};
}
if(location.search.includes('picker-demo')){
  const a=agents.find(a=>a.id==='work');
  if(a){connections.push({id:'sample-codex',name:'업무용 Codex',mode:'existing',cwd:'C:/fixture',account:{},status:'ready'});a.thread_title='폴드 화면 검수';a.chat_paused=false;a.chat_rooms=1;a.binding={provider:'codex',connection_id:'sample-codex',target_id:'sample-thread'};a.revision=3;}
}
const memberships=new Map<string,Set<string>>([['a',new Set(agents.map(a=>a.id))],['b',new Set([agent.id])]]);
const members=(id:string)=>agents.filter(a=>memberships.get(id)?.has(a.id));
const refreshSample=location.search.includes('room-refresh');
let compactCount=0;
if(refreshSample)for(let i=1;i<=100;i++){
 tasks.push({id:'refresh-'+i,room_id:'a',agent_id:'work',state:'completed',title:'보고서 '+i,
   result:{text:'점검 결과 '+i+'\n'+'대화와 프로젝트의 자료를 확인했습니다.\n'.repeat(1100)},created:Date.now()/1000+i});
}
const roomTasks=(id:string)=>tasks.filter(t=>t.room_id===id);
const goalWrites=new Map<string,any>();
const goals:any[]=[];
const awards:any[]=[];
let lostGoal=location.search.includes('goal-lost');
if(location.search.includes('score')){
  goals.push({room_id:'a',id:'bugs',name:'남은 오류',criterion:'재현되는 화면 겹침 수',baseline:20,value:15,target:0,unit:'건',revision:2},
    {room_id:'a',id:'success',name:'과거 대화 가져오기 성공률',criterion:'같은 대화 100건을 가져온 결과',baseline:80,value:78,target:100,unit:'%',revision:2});
  for(const [i,id] of ['work','wait'].entries()){
    const title=i?'가져오기 조건 검토':'화면 겹침 확인';
    const task_id='score-task-'+i;
    tasks.push({id:task_id,room_id:'a',title,agent_id:id,agent_name:i?'노아':'아리',state:'completed',result:{text:i?'가져오기 성공 78건':'미해결 15건',engine:'codex',usage:{totalTokens:i?0:3582}}});
    flows.push({id:'score-flow-'+i,room_id:'a',state:'completed',agent_id:id,worker_task_id:task_id,request_text:title,checks:[]});
    awards.push({id:'award-'+i,metric_id:goals[i].id,collaboration_id:'score-flow-'+i,old_value:goals[i].baseline,value:goals[i].value,
      points:i?-10:25,evidence:i?'100건 중 78건 성공':'재검증에서 오류 5건 해소',created:Date.now()/1000,shares:{[id]:1}});
  }
}
const assessments:any[]=[];
const creditWrites=new Map<string,any>();
let lostCredit=location.search.includes('credit-lost');
if(location.search.includes('credit')||location.search.includes('peer')){
 if(!goals.length)goals.push({room_id:'a',id:'quality',name:'검증 통과율',criterion:'같은 조건에서 다시 확인한 테스트',baseline:50,value:50,target:100,unit:'%',revision:1});
 for(const [id,agent_id,agent_name,title,totalTokens] of [['building','work','아리','프로젝트 열기 수정',2300],['reviewing','wait','노아','수정 내용 검토',720]]){
    tasks.push({id,room_id:'a',agent_id,agent_name,title,state:'completed',result:{text:'검증 10건 중 9건 통과',engine:'codex',usage:{totalTokens}}});
 }
 flows.unshift({id:'building-flow',room_id:'a',state:'completed',agent_id:'work',worker_task_id:'building',review_task_id:'reviewing',reviewer_id:'wait',request_text:'프로젝트 열기 수정과 검증',checks:[]});
}
if(location.search.includes('linked-decision')){
 for(const t of tasks.filter(t=>approvals.some(a=>a.task_id===t.id))){
  const msg=appendMessage('a',t.title,{target_kind:'agent',target_id:t.agent_id,target_name:t.agent_name});
  const existing=flows.find(f=>f.worker_task_id===t.id);
  if(existing)existing.message_id=msg.id;
  else flows.push({id:'linked-'+t.id,room_id:'a',state:'working',message_id:msg.id,worker_task_id:t.id});
 }
}
if(location.search.includes('identity')){
 const same='모바일 인터페이스 디자인 한별';
 const pair=new Map([['work','aaa14f2b'],['wait','bbb24f2b']]);
 const mapId=(id:string)=>pair.get(id)??id;
 for(const a of agents)if(pair.has(a.id)){a.id=mapId(a.id);a.name=same;}
 memberships.set('a',new Set(agents.map(a=>a.id)));
 for(const t of tasks)if(pair.has(t.agent_id)){t.agent_id=mapId(t.agent_id);t.agent_name=same;}
 for(const f of flows){
   f.agent_id=mapId(f.agent_id);
   if(f.reviewer_id)f.reviewer_id=mapId(f.reviewer_id);
 }
 for(const m of messages)if(pair.has(m.target_id)){m.target_id=mapId(m.target_id);m.target_name=same;}
 tasks.push({id:'past-name',room_id:'a',agent_id:'ccc34f2b',agent_name:same,
   title:'수정 전 시안 기록',state:'stopped',created:Date.now()/1000,result:{}});
}
function scores(id:string){
  const metrics=goals.filter(g=>g.room_id===id),evaluations=awards.filter(a=>metrics.some(g=>g.id===a.metric_id));
  const list=roomTasks(id);
  const agents=[...new Set(list.map(t=>t.agent_id))].map(aid=>{
    const rows=list.filter(t=>t.agent_id===aid);
    const known=rows.filter(t=>Number.isInteger(t.result?.usage?.totalTokens));
    return {id:aid,name:rows[0].agent_name,points:evaluations.reduce((p,e)=>p+e.points*(e.shares[aid]??0),0),
      known_usage_tasks:known.length,known_tokens:known.reduce((p,t)=>p+t.result.usage.totalTokens,0),
      unknown_usage_tasks:rows.filter(t=>t.state!=='queued'&&!known.includes(t)).length,
      tasks:rows.length,completed:rows.filter(t=>t.state==='completed').length};
  });
  return {metrics,evaluations,agents,assessments:assessments.filter(a=>a.room_id===id),flows:flows.filter(f=>(f.room_id??'a')===id).map(f=>{
    const jobs=list.filter(t=>t.id===f.worker_task_id||t.id===f.review_task_id);
    const extra=assessments.filter(a=>a.collaboration_id===f.id).flatMap(a=>[a.grade_task_id,a.audit_task_id]);
    return {id:f.id,title:f.request_text,state:f.state,participants:jobs.map(t=>t.agent_id),tasks:[...jobs,...list.filter(t=>extra.includes(t.id))].map(t=>({task_id:t.id,agent_id:t.agent_id,state:t.state,engine:t.result?.engine??'codex',tokens:t.result?.usage?.totalTokens??null}))};
  })};
}
function summary(room:typeof rooms[number]){
 const list=roomTasks(room.id);
 return {...room,activity:{
  running:list.filter(t=>t.state==='running').length,
  queued:list.filter(t=>t.state==='queued').length,
  attention:list.filter(t=>t.state==='failed'||approvals.some(a=>a.task_id===t.id)||flows.some(f=>(f.review_task_id||f.worker_task_id)===t.id&&['held','blocked'].includes(f.state))).length,
  latest_title:list[0]?.title??''
 },participants:members(room.id).map(({id,name,role,character_id})=>({id,name,role,character_id}))};
}
let revisedHistory=false;
const historyProjects:any[]=[];let historyJob:any=null;
if(!firstVisit&&(preview||location.search.includes('cards')))historyProjects.push({id:'fixture-project',name:'Dorka 프로젝트',path:'C:/fixture',room_id:'b',chat_count:1});
const historyCandidate={id:'fixture-candidate',title:'프로젝트 설계 검토',provider:'codex',project_path:'C:/fixture/dorka'};
const library=[{id:'fixture-chat',title:historyCandidate.title,provider:'codex',project_id:'fixture-project',project_name:'Dorka 프로젝트'}];
if(location.search.includes('many')){
 for(let i=2;i<=65;i++)library.push({...library[0],id:'fixture-chat-'+i,title:'모바일 작업 '+i,provider:i%2?'codex':'claude'});
 if(historyProjects[0])historyProjects[0].chat_count=library.length;
}
const twins=location.search.includes('twins');
if(twins&&historyProjects[0]){
 rooms[0].name=rooms[1].name=historyProjects[0].name;
 historyProjects.push({...historyProjects[0],id:'mirror-project',room_id:'a',path:'C:/other/fixture',chat_count:1});
 library.push({...library[0],id:'mirror-2cb1',project_id:'mirror-project'});
 if(library.length>54)library[53]={...library[53],title:library[51].title,provider:library[51].provider};
}
const historyMessages=[{role:'user',text:'작업실 설계를 확인해주세요.'},{role:'assistant',text:'정리된 레이아웃과 상태 표시를 우선 검토했습니다.'}];
if(location.search.includes('many'))for(let i=3;i<=83;i++)historyMessages.push({role:i%2?'user':'assistant',text:'모바일 테스트 메시지 '+i});
if(location.search.includes('excerpt-limit')){
 historyMessages[0].text='가'.repeat(3992)+'🙂넘침';
 historyMessages[1].text='  단계 1\n    들여쓰기\n\n마지막 문단';
}
const candidates=library.map((c,i)=>({id:i?'candidate-'+i:historyCandidate.id,title:c.title,provider:c.provider,
 project_path:i<10?historyCandidate.project_path:'C:/fixture/research/project-'+Math.floor(i/10),
 modified:1765000000-i*600}));
// PC rows survive both hiding and deleting a Dorka copy. Only a fresh import
// creates a new timestamp, so an old confirmation cannot remove a newer copy.
const historyCopies=new Map<string,number>();
let importedAt=1765000000.125;
if(historyProjects.length||simulateConflict)library.forEach((chat,i)=>historyCopies.set(chat.id,importedAt-i));
const hiddenCandidates=new Set<string>();
const historyJobs=new Map<string,any>();
let activeScan='',jobSequence=0;
function saveHistoryJob(kind:string,result:Record<string,unknown>,progress:number,running=false){
  if(historyJob?.status==='running')throw new ApiError(409,'진행 중인 기록 작업을 먼저 마치세요.');
  const id=(++jobSequence).toString(16).padStart(32,'0');
  if(kind==='scan')activeScan=id;
  historyJob={id,kind,scan_id:activeScan,status:running?'running':'completed',progress,result};
  historyJobs.set(id,historyJob);
  return {id};
}
function clearHistoryPreview(id:string){
  for(const job of historyJobs.values())if(job.kind==='preview'&&job.result.candidate_id===id)
    job.result={message:'미리보기를 닫았습니다.'};
}
function historySummary(){
  const {id,kind,status,progress}=historyJob??{};
  return {projects:historyProjects.filter(p=>p.chat_count>0),job:id?{id,kind,status,progress}:null,onboarding_complete:false};
}
function historyLines(chatId:string){
  return historyMessages.map((m,i)=>revisedHistory&&i===historyMessages.length-1?
    {role:'assistant',text:'다시 가져온 대화의 최신 발췌입니다.'}:
    twins&&i===0?{...m,text:'검증 스레드 '+chatId}:twins&&i===43?{...m,text:'긴 대화에서 위치 확인 '.repeat(77)}:m);
}
function updateChatCounts(){
  for(const p of historyProjects)p.chat_count=library.filter(c=>c.project_id===p.id&&historyCopies.has(c.id)).length;
}
function candidateSelection(ids:unknown,allowHidden=false):string[]{
  if(!Array.isArray(ids)||!ids.length||ids.length>30||ids.some(id=>typeof id!=='string'))
    throw new ApiError(422,'대화를 1~30개 선택하세요.');
  if(!historyJobs.get(activeScan)?.progress||ids.some(id=>!candidates.some(c=>c.id===id)))
    throw new ApiError(404,'기록 없음');
  if(!allowHidden&&ids.some(id=>hiddenCandidates.has(id)))throw new ApiError(409,'숨긴 대화를 먼저 복원하세요.');
  return [...new Set(ids)];
}
let lostFeedback=location.search.includes('peer-lost'),lostDispute=location.search.includes('dispute-lost');
const feedback:any[]=[],peerReceipts=new Map<string,string>();
if(location.search.includes('peer')){
 const first=tasks.find(t=>t.id==='building');
 first.requester_name='유진';first.requester_id='human-1';
 first.result.text='검증 10건 중 9건 통과\n화면 위치를 확인했습니다. 🙂\n'+Array.from({length:30},(_,i)=>'결과 '+(i+1)+' · 모바일 보기와 입력을 검토했습니다.').join('\n');
 const count=location.search.includes('peer-many')?101:1;
 first.peer_count=count;
 for(let i=0;i<count;i++)feedback.push({id:'peer-'+i,task_id:'building',subject_id:'work',subject_kind:'agent',dimension:'execution',
   author_id:'wait',author_name:'노아',author_kind:'agent',source:'result',rating:4,evidence:'검증 10건 중 9건 통과',
   improvement:(count>1?(i+1)+'차 · ':'')+'실패한 조건과 재현 순서를 함께 남겨 주세요.',created:Date.now()/1000-i,disputes:[]});
}
const makeTransport=(owner:string)=>({request:async(method:string,path:string,body?:any):Promise<any>=>{
 if(path==='/api/auth/status')return {authenticated,me:authenticated?me:null,google:{configured:true,phase:loginPhase,message:''}};
 if(path==='/api/auth/google/start'){if(location.search.includes('wait-for-login'))loginPhase='waiting';else authenticated=true;return {};}
 if(path==='/api/auth/google/cancel'){loginPhase='idle';return {};}
 if(path==='/api/auth/logout'){authenticated=false;return {};}
 if(!authenticated)throw new ApiError(401,'로그인이 필요합니다.');
 if(owner!==me.id)throw new ApiError(409,'계정 변경','account_changed');
 if(/^\/api\/tasks\/[^/]+\/feedback/.test(path)){
  const task=tasks.find(t=>t.id===path.split('/')[3]);
  if(!task)throw new ApiError(404,'작업 없음');
  const request=flows.find(f=>f.worker_task_id===task.id)?.request_text??'';
  const result=task.result?.text??'';
  if(method==='GET'){
    const items=feedback.filter(f=>f.task_id===task.id);
    const cursor=new URLSearchParams(path.split('?')[1]).get('before');
    const offset=cursor?items.findIndex(f=>f.id===cursor)+1:0;
    return structuredClone({room_id:task.room_id,task_id:task.id,owner_id:me.id,agent_id:task.agent_id,requester_id:task.requester_id||me.id,
      request,result,total:items.length,items:items.slice(offset,offset+20),next_cursor:items.length>offset+20?items[offset+19].id:''});
  }
  if(peerReceipts.has(body.client_id))return {id:peerReceipts.get(body.client_id)};
  const id=crypto.randomUUID();
  feedback.unshift({...body,id,task_id:task.id,author_kind:'human',author_name:me.name,author_id:me.id,created:Date.now()/1000,disputes:[],
     source:request.includes(body.evidence)?'request':'result'});
  task.peer_count=(task.peer_count||0)+1;
  peerReceipts.set(body.client_id,id);
  if(lostFeedback){lostFeedback=false;throw new ApiError(0,'응답 유실');}
  return {id};
 }
 if(method==='POST'&&path.startsWith('/api/feedback/')){
   if(peerReceipts.has(body.client_id))return {id:peerReceipts.get(body.client_id)};
   const id=crypto.randomUUID();
   const f=feedback.find(i=>i.id===path.split('/')[3]);
   f.disputes.push({id,author_name:me.name,author_id:me.id,text:body.text});
   peerReceipts.set(body.client_id,id);
   if(lostDispute){lostDispute=false;throw new ApiError(0,'응답 유실');}
   return {id};
 }
 if(method==='GET'&&path.startsWith('/api/collaborations/')){
   const f=flows.find(f=>f.id===path.split('/')[3]);
   if(!f)throw new ApiError(404,'협업 기록이 없습니다.');
   const steps=tasks.filter(t=>t.id===f.worker_task_id||t.id===f.review_task_id);
   return structuredClone({...f,room_id:'a',steps,agent_id:steps.find(t=>t.id===f.worker_task_id)?.agent_id,
    settled:steps.every(t=>['failed','stopped','completed'].includes(t.state)),checks:(f.checks??[]).map((c:any)=>c.action==='hold'?{...c,quote:'버튼 위치와 색도 바꾸겠습니다.'}:c)});
 }
 if(method==='POST'&&path.startsWith('/api/collaborations/')&&path.includes('/stop')){
   const f=flows.find(f=>f.id===path.split('/')[3]);
   if(!f?.can_stop)throw new ApiError(403,'종료 권한이 없습니다.');
   f.state='stopped';for(const t of tasks)if(t.id===f.worker_task_id||t.id===f.review_task_id)t.stopped_flow_id=f.id;
   if(location.search.includes('stop-lost'))throw new ApiError(0,'응답 유실');
   return {ok:true};
 }
 if(method==='GET'&&path==='/api/tasks/review/changes')return {...reviewRoot,files:reviewFiles,truncated:reviewFiles.length===500};
 if(method==='GET'&&path.startsWith('/api/tasks/review/changes/diff?')){
   const params=new URLSearchParams(path.split('?')[1]),name=params.get('path')||'',staged=params.get('staged')==='true';
   if(location.search.includes('review-error'))throw new ApiError(409,'목록을 새로고침하세요.');
   const binary=name.endsWith('.png'),large=name.endsWith('bundle.js'),truncated=large||name.endsWith('changes.txt');
   const diff=['--- before/'+name,'+++ after/'+name,'@@ -1,3 +1,3 @@',' const active = true;',
   '-const height = '+(staged?44:36)+';','+const height = '+(staged?36:28)+';',
   ' const input = createComposerWithLongNameAndOptions(height, active, selectedRoom, taskId);',
   ...Array.from({length:28},(_,i)=>['@@ -'+(i*9+10)+' +'+(i*9+10)+' @@','-export const mobile'+i+' = false;','+export const mobile'+i+' = true;']).flat()].join('\n');
   return {...reviewRoot,path:name,staged,binary,truncated,diff:binary||large||name.endsWith('empty.ts')?'':diff};
 }
 if(method==='GET'&&/^\/api\/tasks\/[^/]+$/.test(path)){const t=tasks.find(t=>t.id===path.split('/')[3]);if(!t)throw new ApiError(404,'작업 없음');
  const f=flows.find(f=>f.room_id===t.room_id&&(f.worker_task_id===t.id||f.review_task_id===t.id));
  const m=f&&messages.find(m=>m.room_id===t.room_id&&m.id===f.message_id);
  if(location.search.includes('sent-history'))return {...structuredClone(t),history_attachment:location.search.includes('legacy')?
   {archived:false}:{archived:true,provider:'codex',title:'디자인 시스템 점검 · 폴드 커버와 가로 화면에서 글자 크기 비교',tag:'3fce',
    reference:'[읽기 전용 과거 대화 · 실행 재개 아님 · codex · 디자인 시스템 점검 · 폴드 커버와 가로 화면에서 글자 크기 비교]\n[user] 목록의 행 높이를 확인해 주세요.\n\n[assistant] 커버 화면에서 36px입니다.'}};
  return structuredClone(m?{...t,original_request:{room_id:m.room_id,message_id:m.id,seq:m.seq,text:m.body,role:f.review_task_id===t.id?'reviewer':'worker'}}:t);}
 if(method==='POST'&&/^\/api\/tasks\/[^/]+\/(stop|recover)$/.test(path.split('?')[0])){
  const t=tasks.find(t=>t.id===path.split('/')[3]);
  const stop=path.split('?')[0].endsWith('/stop');
  const expected=new URLSearchParams(path.split('?')[1]).get('expected_state');
  if(stop&&expected&&expected!==t?.state)throw new ApiError(409,'작업 상태가 바뀌었습니다.');
  if(!t||!(stop?t.can_stop:t.can_recover))throw new ApiError(409,'이미 처리된 작업입니다.');
  t.can_stop=false;t.can_recover=false;t.state=stop?'stopped':'completed';
  t.result={text:stop?'체험용 작업을 중지했습니다.':'체험용 저장 결과를 복구했습니다.'};
  for(let i=approvals.length-1;i>=0;i--)if(approvals[i].task_id===t.id)approvals.splice(i,1);
  return {};
 }
 if((method==='GET'&&/^\/api\/rooms\/[^/]+\/tasks\?/.test(path))||(method==='POST'&&path.endsWith('/tasks/search'))){
  const params=method==='POST'?new URLSearchParams(body):new URLSearchParams(path.split('?')[1]);
  const query=params.get('q')??'',state=params.get('state')??'',room_id=path.split('/')[3];
  const hits=roomTasks(room_id).map(t=>{
   if(!query)return t;
   const link=flows.find(f=>f.room_id===room_id&&(f.worker_task_id===t.id||f.review_task_id===t.id));
   const request=link&&messages.find(m=>m.room_id===room_id&&m.id===link.message_id)?.body;
   for(const [source,value] of [['title',t.title],[link?.review_task_id===t.id?'review':'request',request],['result',t.result?.text]]){
     if(typeof value!=='string')continue;
     const offset=value.toLowerCase().indexOf(query.toLowerCase());
     if(offset<0)continue;
     const end=offset+query.length;
     return {...t,search_hit:{source,offset,prefix:value.slice(Math.max(0,offset-32),offset),match:value.slice(offset,end),suffix:value.slice(end,end+52)}};
   }
   return t;
  }).filter(t=>{
   const pending=approvals.some(a=>a.task_id===t.id);
   const held=flows.some(f=>['held','blocked'].includes(f.state)&&(f.review_task_id||f.worker_task_id)===t.id);
   const attention=pending||held||['failed','interrupted','detached'].includes(t.state);
   return (!state||state===t.state||(state==='approval'&&pending)||(state==='active'&&!pending&&!held&&t.state==='running')||
     (state==='held'&&held&&!pending)||(state==='attention'&&attention))&&
     (!query||!!t.search_hit);
  });
  const before=params.get('before')??'',limit=Number(params.get('limit')||40),offset=before?hits.findIndex(t=>t.id===before)+1:0;
  const page=hits.slice(offset,offset+limit);
  return structuredClone({room_id,owner_id:me.id,tasks:page,query,state,before,next_cursor:page.at(-1)?.id??'',has_more:hits.length>offset+limit});
 }
 if(method==='POST'&&(path.endsWith('/assessments')||path.endsWith('/evaluate')||path.startsWith('/api/assessments/'))){
  if(location.search.includes('guest'))throw new ApiError(403,'관리자 전용');
  const key=body.client_id||path;
  if(creditWrites.has(key))return creditWrites.get(key);
  const decision=path.startsWith('/api/assessments/');
  let a=decision?assessments.find(x=>x.id===path.split('/')[3]):null;
  const payload=a?.payload??body;
  const metric=goals.find(g=>g.id===(payload.metric_id||path.split('/')[3]));
  const flow=flows.find(f=>f.id===payload.collaboration_id);
  if(!metric||!flow||metric.revision!==payload.expected_revision)throw new ApiError(409,'변경된 목표');
  let receipt={id:crypto.randomUUID()};
  if(path.endsWith('/assessments')){
    const participants=[...new Set(scores(metric.room_id).flows.find(f=>f.id===flow.id)!.participants)];
    const shares=Object.fromEntries(participants.map(id=>[id,1/participants.length]));
    const job=(agent_id:string,title:string)=>{
      const id=crypto.randomUUID();
      tasks.push({id,agent_id,agent_name:agents.find(x=>x.id===agent_id)?.name,title,room_id:metric.room_id,state:'completed',result:{text:'체험판 예시 · 모델 실행 없음'}});return id;
    };
    a={...receipt,room_id:metric.room_id,collaboration_id:flow.id,grade_task_id:job(payload.moderator_id,'기여도 평가'),payload,
      audit_task_id:payload.auditor_id?job(payload.auditor_id,'독립 감사'):null,shares,state:payload.auditor_id?'published':'ready',reason:'체험판 예시 · 참여자에게 균등 배분',created:Date.now()/1000};
    assessments.unshift(a);
  }
  if(path.endsWith('/dismiss'))a.state='dismissed';
  if(path.endsWith('/confirm'))a.state='published';
  if(!a||a.state==='published'){
    const points=100*(payload.value-metric.value)/(metric.target-metric.baseline);
    awards.unshift({id:a?crypto.randomUUID():receipt.id,metric_id:metric.id,collaboration_id:flow.id,old_value:metric.value,value:payload.value,
      points,evidence:payload.evidence,created:Date.now()/1000,shares:a?.shares??body.shares,publication:a?{assessment_id:a.id,authority:payload.auditor_id?'오디터':'사람 확인',moderator_reason:a.reason,audit_reason:payload.auditor_id?'체험판 감사 승인 예시':''}:undefined});
    metric.value=payload.value;metric.revision++;
  }
  creditWrites.set(key,receipt);
  if(lostCredit){lostCredit=false;throw new ApiError(0,'결과 유실');}
  return receipt;
 }
 if(method==='POST'&&path.endsWith('/metrics')){
  const room_id=path.split('/')[3];
  if(location.search.includes('guest'))throw new ApiError(403,'관리자 전용');
  if(goalWrites.has(body.client_id))return goalWrites.get(body.client_id);
  const id=crypto.randomUUID();
  goals.push({...body,room_id,id,value:body.baseline,revision:1});
  goalWrites.set(body.client_id,{id});
  if(lostGoal){lostGoal=false;throw new ApiError(0,'접수 결과 유실');}
  return {id};
 }
 if(method==='POST'&&path.endsWith('/character')){
   const a=agents.find(v=>v.id===path.split('/')[3]&&v.owner_id===me.id);
   if(!a||a.revision!==body.revision||a.character_id!==body.expected_character_id)throw new ApiError(409,'프로필을 다시 확인하세요.');
   a.character_id=body.character_id;return {character_id:a.character_id,revision:a.revision};
 }
 if(method==='POST'&&path.endsWith('/chat-control')){
   const a=agents.find(v=>v.id===path.split('/')[3]&&v.owner_id===me.id);
   if(!a||body.revision!==a.revision)throw new ApiError(409,'연결 상태를 다시 확인하세요.');
   a.chat_paused=body.paused;a.revision++;
   return {revision:a.revision,paused:a.chat_paused};
 }
 if(method==='PUT'&&/^\/api\/agents\/[^/]+\/skills$/.test(path)){
  const target=agents.find(a=>a.id===path.split('/')[3]);
  if(!target||target.owner_id!==me.id)throw new ApiError(403,'스킬을 수정할 수 없습니다.');
  if(skillsConflict){
    skillsConflict=false;target.revision++;target.skill_config.custom[0].instructions='다른 창의 지침입니다.';
  }
  if(body.revision!==target.revision)throw new ApiError(409,'프로필 변경');
  const {disabled,custom,deny_tools}=body;
  target.skill_config=structuredClone({disabled,custom,deny_tools});target.revision++;
  if(skillsLost){skillsLost=false;throw new ApiError(0,'응답 유실');}
  return {ok:true};
 }
 if(path==='/api/state'&&(failedRead||location.search.includes('offline-state'))){failedRead=false;throw new ApiError(0,'목록을 불러오지 못했습니다.');}
 if(path==='/api/state')return structuredClone({me,claude_code:true,can_connect_orca:true,common_skills:commonSkills,rooms:rooms.map(summary),agents,connections,local_connections:localConnections,history:historySummary()});
 if(method==='POST'&&path.startsWith('/api/approvals/')){const index=approvals.findIndex(a=>a.id===path.split('/')[3]);if(index<0)throw new ApiError(409,'이미 처리됨');
    if(location.search.includes('uncertain'))throw new ApiError(0,'전송 결과 불명');
    const [a]=approvals.splice(index,1);
    if(location.search.includes('ack-lost'))throw new ApiError(0,'응답 유실');const t=tasks.find(t=>t.id===a.task_id);if(approvals.some(other=>other.task_id===a.task_id))return {};t.state=body.decision==='approve'?'completed':'stopped';t.can_stop=false;t.result={text:(body.decision==='approve'?'승인':'거절')+' 처리 완료 · 체험판에서는 실제 명령을 실행하지 않습니다.'};return {};}
 if(path.startsWith('/api/history/')){
  const [route,query]=path.split('?'),params=new URLSearchParams(query);
  const rowId=route.split('/').at(-1)!;
  const offset=Number(params.get('offset')||0),q=params.get('q')?.toLowerCase()??'';
  const latest=(messages=historyMessages)=>params.get('include_latest')==='true'?
    {latest_text:Array.from((messages.at(-1)?.text??'').trim().replace(/\s+/g,' ')).slice(0,120).join('')}:{};
  if(route==='/api/history/scan'){
    const slow=location.search.includes('import-pending');
    const count=slow||location.search.includes('no-matches')?0:candidates.length;
    return saveHistoryJob('scan',slow?{}:{message:'기록 '+count+'개 찾음'},count,slow);
  }
  if(route.startsWith('/api/history/jobs/')){
    const job=historyJobs.get(route.split('/')[4]);
    if(!job)throw new ApiError(404,'작업 없음');
    if(route.endsWith('/cancel')){
      if(job.status==='running')job.status='cancelled';
      return {};
    }
    if(job.kind!=='scan')return structuredClone(job);
    const rows=job.progress?candidates:[];
    const hidden=params.get('hidden')==='true',limit=Number(params.get('limit')||50);
    const scoped=rows.filter(c=>hiddenCandidates.has(c.id)===hidden);
    return {...job,result:{...job.result,total:scoped.length,offset,hidden_total:rows.filter(c=>hiddenCandidates.has(c.id)).length,
      candidates:scoped.slice(offset,offset+limit).map(c=>({...c,...latest()}))}};
  }
  if(method!=='GET'&&historyJob?.status==='running')throw new ApiError(409,'진행 중인 기록 작업을 먼저 마치세요.');
  if(route==='/api/history/candidates/visibility'){
    if(body?.scan_id!==activeScan)throw new ApiError(409,'PC 기록 목록이 바뀌었습니다. 다시 열어 주세요.');
    if(typeof body.hidden!=='boolean')throw new ApiError(422,'숨김 여부를 선택하세요.');
    for(const id of candidateSelection(body.candidate_ids,true)){
      if(body.hidden){
        hiddenCandidates.add(id);
        clearHistoryPreview(id);
      }else hiddenCandidates.delete(id);
    }
    return {hidden:body.hidden};
  }
  if(route.endsWith('/preview')){
    const [id]=candidateSelection([route.split('/').at(-2)]);
    const candidate=candidates.find(c=>c.id===id);
    const messages=historyMessages.length>10?[historyMessages[0],...historyMessages.slice(-9)]:historyMessages;
    return saveHistoryJob('preview',{messages,candidate_id:id,metadata:candidate,
      preview_omitted:historyMessages.length-messages.length,message:'읽기 전용 미리보기'},1);
  }
  if(route==='/api/history/import'){
    const selected=candidateSelection(body?.candidate_ids);
    const failed=location.search.includes('import-error')?selected.slice(-1):[];
    const failures=failed.map(id=>({id,message:'기록이 변경되었습니다. 다시 탐색하세요.'}));
    const imported=selected.filter(id=>!failed.includes(id)).map(candidate_id=>{
      const chat=library[candidates.findIndex(c=>c.id===candidate_id)];
      if(firstVisit&&!rooms.some(r=>r.id==='b')){rooms.unshift({id:'b',name:'Dorka 프로젝트'});memberships.set('b',new Set());}
      if(!historyProjects.length)historyProjects.push({id:'fixture-project',name:'Dorka 프로젝트',path:'C:/fixture',room_id:'b',chat_count:0});
      historyCopies.set(chat.id,++importedAt);
      return {id:chat.id,candidate_id,project_id:chat.project_id,room_id:historyProjects.find(p=>p.id===chat.project_id)?.room_id};
    });
    updateChatCounts();
    return saveHistoryJob('import',{imported,failures,message:'대화 '+imported.length+'개 가져옴'+
      (failures.length?' · 확인 필요 '+failures.length+'개':'')},selected.length);
  }
  const copies=library.filter(c=>historyCopies.has(c.id)).sort((a,b)=>historyCopies.get(b.id)!-historyCopies.get(a.id)!);
  const chatTags=tagsFor(copies.map(c=>({id:c.id,name:c.title})));
  const summaryOf=(c:typeof library[number])=>({id:c.id,title:c.title,provider:c.provider,imported:historyCopies.get(c.id),
    tag:chatTags.get(c.id),...latest(revisedHistory?historyLines(c.id):historyMessages)});
  if(route==='/api/history/projects'){
    const chatOffset=Number(params.get('chat_offset')||0);
    const projects=historyProjects.filter(p=>(p.name+' '+(p.path||historyCandidate.project_path)).toLowerCase().includes(q));
    const hits=historyProjects.length&&params.get('search_chats')==='true'&&q?copies.filter(chat=>chat.title.toLowerCase().includes(q)):[];
    return {projects:structuredClone(projects.slice(offset,offset+50)),total:projects.length,offset,
      matches:hits.slice(chatOffset,chatOffset+25).map(c=>({...c,...summaryOf(c),
        project_room_id:historyProjects.find(p=>p.id===c.project_id)?.room_id})),match_total:hits.length};
  }
  if(route.startsWith('/api/history/projects/')){
    const chats=copies.filter(c=>c.project_id===rowId&&c.title.toLowerCase().includes(q));
    return {chats:chats.slice(offset,offset+50).map(summaryOf),total:chats.length,offset};
  }
  if(route.startsWith('/api/history/chats/')){
    const chat=copies.find(c=>c.id===rowId);
    if(!chat)throw new ApiError(404,'기록 없음');
    const imported=historyCopies.get(chat.id)!;
    if(method==='DELETE'){
      const raw=params.get('imported')?.trim();
      if(!raw||!Number.isFinite(Number(raw))||Number(raw)<0)throw new ApiError(422,'가져온 시각을 확인하세요.');
      if(Number(params.get('imported'))!==imported)throw new ApiError(409,'대화가 변경되었습니다. 다시 열어 주세요.');
      if([...drafts.values()].some(d=>d.content.history_chat_id===chat.id))throw new ApiError(409,'먼저 초안에서 이 대화의 참조를 해제하세요.');
      historyCopies.delete(chat.id);
      updateChatCounts();
      clearHistoryPreview(candidates[library.indexOf(chat)].id);
      for(const {result} of historyJobs.values())if(result.imported?.some((r:{id:string})=>r.id===chat.id)){
        result.imported=result.imported.filter((r:{id:string})=>r.id!==chat.id);
        result.message='남은 대화 '+result.imported.length+'개 · '+result.failures.length+'개 확인 필요';
      }
      return {deleted:true};
    }
    if(params.has('summary_only'))return {id:chat.id,tag:chatTags.get(chat.id),title:chat.title,provider:chat.provider};
    if(twins&&chat.id==='fixture-chat-52')await new Promise(resolve=>setTimeout(resolve,4100));
    if(twins&&chat.id==='fixture-chat-52'&&location.search.includes('late-error'))throw new ApiError(404,'늦은 읽기 오류');
    const lines=historyLines(chat.id);
    const selected=lines.length>6?[lines[0],...lines.slice(-5)]:lines;
    const reference='[읽기 전용 과거 대화 · 실행 재개 아님 · '+chat.provider+' · '+chat.title+']\n'+Array.from(selected.map(m=>'['+m.role+'] '+m.text).join('\n\n')).slice(0,4000).join('');
    return {...chat,imported,tag:chatTags.get(chat.id),reference,history_version:revisedHistory?'revision2':'revision1',
      room_id:revisedHistory&&location.search.includes('history-moved')?'a':historyProjects.find(p=>p.id===chat.project_id)?.room_id??'b',body:{messages:lines.slice(offset,offset+40)},total:lines.length,offset};
  }
 }
 if(path.startsWith('/api/local-api')){
  if(body?.api_key)throw new ApiError(422,'체험판에서는 키 입력을 지원하지 않습니다.');
  const [, , ,cid,action]=path.split('/');
  const existing=localConnections.find(c=>c.id===cid);
  if(!cid&&method==='POST'){
   const next={id:crypto.randomUUID(),api_kind:body.api_kind,name:body.name,base_url:body.base_url,models:body.models,has_key:0,revision:1,check:null};
   localConnections.push(next);return {id:next.id};
  }
  if(!existing||body?.revision!==existing.revision)throw new ApiError(409,'설정을 다시 확인하세요.');
  if(method==='PUT'){
   Object.assign(existing,{name:body.name,base_url:body.base_url,models:body.models,revision:existing.revision+1,check:null});
   return {id:cid};
  }
  const check={id:crypto.randomUUID(),connection_id:cid,current:true,revision:existing.revision,model:body.model??'',
    kind:action,status:'completed',result:action==='models'?{models:existing.api_kind==='gemini'?['gemini-sample','gemini-sample-fast']:existing.api_kind==='anthropic'?['claude-sample','claude-sample-fast']:['sample-small','sample-large','sample-code']}:{ok:true}};
  existing.check=check;return {id:check.id};
 }
 if(method==='POST'&&path==='/api/connections'){
  const id=connections.length?'fixture-connection-'+connections.length:'fixture-connection';
  connections.push({id,name:body.name,mode:body.mode,cwd:body.cwd||'C:/fixture',status:'not_checked',account:{}});return {id};
 }
 if(path==='/api/connections/sample-codex/models')return {models:[
   {model:'codex-sample',efforts:['low','medium','high'],default_effort:'medium',images:true},
   ...(location.search.includes('many-models')?Array.from({length:30},(_,i)=>({model:'codex-for-mobile-usability-2026-build-'+(100+i),efforts:['low','medium','high'],default_effort:'medium',images:true})):[]),
   {model:'codex-text-sample',efforts:['low','high'],default_effort:'low',images:false}
 ]};
 if(path.startsWith('/api/connections/')){
  const [,, ,cid,op]=path.split('?')[0].split('/');
  const conn=connections.find(c=>c.id===cid);
  if(!conn)throw new ApiError(404,'알 수 없는 연결입니다.');
  if(op==='device'){
    loggedInto.add(cid);
    return {attempt:'a'.repeat(32),verification_url:'https://auth.openai.com/codex/device',user_code:'SAMPLE-ONLY',ttl_seconds:300};
  }
  if(op==='device-cancel'){loggedInto.delete(cid);return {ok:true};}
  if(op==='login'){loggedInto.add(cid);return {message:'체험판 로그인 완료 · 계정을 확인하세요.'};}
  if(op==='refresh'){
    const login=conn.mode==='isolated'&&!loggedInto.has(cid);
    conn.status=login?'login_required':'connected';conn.account=login?{}:{email:cid==='fixture-connection'?'fixture@example.test':'sample@example.test'};
    return {status:conn.status,account:conn.account};
  }
  if(op==='targets'){
    if(method==='POST'){
      const id=crypto.randomUUID();
      simulatedThreads.unshift({id,external_id:id,connection_id:cid,cwd:conn.cwd,title:'Dorka 새 대화'});
      return {id,external_id:id};
    }
    const targets=simulatedThreads.filter(t=>t.connection_id===cid);
    targets.push({id:'target-'+cid,connection_id:cid,external_id:'test-thread',title:'기존 Codex 대화',cwd:'C:/fixture'});
    if(location.search.includes('threads'))for(let i=1;i<40;i++)targets.push({
       id:cid+'item'+i,connection_id:cid,external_id:'long-external-'+i,title:i<3?'모바일 작업실 검토':'실행 기록 '+i,
       cwd:'C:/examples/'+(i===1?'design':'frontend'),status:{type:i===1?'active':'idle'}
    });
    return {targets,next_cursor:null};
  }
 }
 if(path==='/api/orca/sessions')return {sessions:sampleOrca};
 if(path==='/api/claude/refresh'||path==='/api/claude/login'){
   if(path.endsWith('/login'))sampleClaude=true;
   if(!sampleClaude)return {status:'login_required',account:{},targets:[]};
   return {status:'connected',account:{email:'sample@example.test',planType:'예시'},targets:
     agents.filter(a=>a.binding?.claude_target_id).map(a=>({id:a.binding.claude_target_id,agent_id:a.id,revision:a.revision,title:a.thread_title,model:a.binding.model,state:'ready'}))};
 }
 if(path.endsWith('/claude/deploy')||path.endsWith('/orca/deploy')){
   if(simulatedDeployments.has(body.client_id))return simulatedDeployments.get(body.client_id);
   const room=path.split('/')[3],claude=path.endsWith('/claude/deploy');
   const session=sampleOrca.find(t=>t.orcaSessionId===body.orca_session_id);
   const old=agents.find(a=>claude?body.target_id&&a.binding?.claude_target_id===body.target_id:a.id===body.agent_id);
   const provider=claude?'claude_code':'orca';
   const added=old??{...agent,id:crypto.randomUUID(),name:body.name,role:claude?'Claude 대화':'Orca 대화',revision:1,
     private_chat:true,chat_paused:false,chat_rooms:1,character_id:claude?'noah':'rin',owner_id:me.id,thread_title:claude?body.title:session?.title,capability_status:provider,
     binding:{provider,connected:true,...(claude?{claude_target_id:crypto.randomUUID(),model:body.model}:{orca_session_id:session?.orcaSessionId,chat_agent:session?.agent})}};
   if(!old)agents.push(added);
   const roster=memberships.get(room)??new Set<string>();roster.add(added.id);memberships.set(room,roster);
   const receipt={id:added.id,room_id:room,target_id:added.binding.claude_target_id};simulatedDeployments.set(body.client_id,receipt);return receipt;
 }
 if(path.endsWith('/deploy')){
  if(simulatedDeployments.has(body.client_id))return simulatedDeployments.get(body.client_id);
  const [, , ,room, ,cid]=path.split('/');
  const existing=agents.find(a=>a.id===body.agent_id);
  if(body.agent_id&&(!existing||existing.revision!==body.revision))throw new ApiError(409,'작업자가 변경되었습니다.');
  const added=existing??{...agent,id:crypto.randomUUID(),name:body.name,role:body.role};
  if(added.binding?.target_id!==body.target_id){
    added.binding={provider:'codex',connection_id:cid,target_id:body.target_id,connected:true};
    added.chat_paused=false;added.chat_rooms=1;added.capability_status='codex';added.revision++;
    added.thread_title=simulatedThreads.find(t=>t.id===body.target_id)?.title||(body.target_id==='target-'+cid?'기존 Codex 대화':'Codex 대화');
  }
  if(!existing)agents.push(added);
  const roster=memberships.get(room)??new Set<string>();roster.add(added.id);memberships.set(room,roster);
  const receipt={id:added.id,room_id:room};simulatedDeployments.set(body.client_id,receipt);return receipt;
 }
 const id=path.split('?')[0].split('/')[3];
 if(method==='GET'&&path.includes('/receipts?')){
   const q=new URLSearchParams(path.split('?')[1]),client_id=q.get('client_id'),kind=q.get('kind');
   const flow=flows.find(f=>f.room_id===id&&f.client_id===client_id);
   const msg=messages.find(m=>m.room_id===id&&m.client_id===client_id);
   if(location.search.includes('receipt-offline'))throw new ApiError(503,'접수 확인 불가');
   return {owner_id:me.id,room_id:id,kind,client_id,receipt:kind==='messages'?msg&&{id:msg.id,seq:msg.seq}:
      flow&&{id:flow.id,task_id:flow.worker_task_id,message_id:flow.message_id}};
 }
 if(method==='POST'&&path==='/api/rooms'){
  if(body.client_id&&roomWrites.has(body.client_id))return roomWrites.get(body.client_id);
  const created={id:crypto.randomUUID(),name:body.name.trim()};
  rooms.unshift(created);
  if(body.client_id)roomWrites.set(body.client_id,created);
  if(lostRoom){lostRoom=false;throw new ApiError(0,'응답을 받지 못했습니다.');}
  if(location.search.includes('after-create'))failedRead=true;
  return created;
 }
 if(method==='POST'&&path.endsWith('/placements')){
  if(location.search.includes('guest'))throw new ApiError(403,'관리자만 배치할 수 있습니다.');
  if(placements.has(body.client_id))return placements.get(body.client_id);
  const placed=body.profile?{...agent,...body.profile,id:crypto.randomUUID()}:agents.find(a=>a.id===body.agent_id);
  if(!placed)throw new ApiError(409,'프로필을 다시 선택하세요.');
  if(body.local_model){
    const b=body.local_model;
    if(!localConnections.some(c=>c.id===b.connection_id&&c.revision===b.revision&&c.models.includes(b.model)))throw new ApiError(409,'모델을 다시 확인하세요.');
    placed.binding={provider:'local_api',api_kind:localConnections.find(c=>c.id===b.connection_id)?.api_kind,connection_id:b.connection_id,model:b.model,connected:true};
    placed.owner_only=['anthropic','gemini'].includes(placed.binding.api_kind);
    placed.capability_status='local_api';placed.revision++;
  }
  if(body.profile)agents.push(placed);
  const roster=memberships.get(id)??new Set<string>();
  roster.add(placed.id);memberships.set(id,roster);
  const receipt={id:placed.id,room_id:id};placements.set(body.client_id,receipt);
  if(receiptLost){receiptLost=false;throw new ApiError(0,'배치 결과를 받지 못했습니다.');}
  return receipt;
 }
 if(method==='POST'&&path==='/api/agents'){
  const created={...agent,id:crypto.randomUUID(),name:body.name,role:body.role};
  agents.push(created);return {id:created.id};
 }
 if(method==='POST'&&path.endsWith('/members')){
  const roster=memberships.get(id)??new Set<string>();
  roster.add(body.participant_id);memberships.set(id,roster);return {};
 }
 if(path.includes('/files')){
  if(method==='POST'){
    const key=crypto.randomUUID().replaceAll('-','');
    const raw=Uint8Array.from(atob(body.data),c=>c.charCodeAt(0));
    const ext=body.name.split('.').at(-1).toLowerCase();
    const kind=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'} as Record<string,string>)[ext]||'text';
    if(ext==='pdf')throw new ApiError(422,'PDF 추출은 로그인 서버에서 사용할 수 있습니다.');
    uploadedFiles.set(key,kind==='text'?new TextDecoder('utf8',{fatal:true}).decode(raw):'data:'+kind+';base64,'+body.data);
    return {id:key,name:body.name,size:raw.length,kind};
  }
  const key=path.split('/').at(-1)!;
  if(method==='DELETE'){uploadedFiles.delete(key);return {ok:true};}
  return {content:uploadedFiles.get(key)};
 }
 if(path.endsWith('/draft')){
  const current=drafts.get(id)??{content:emptyDraft(),revision:0,updated:null};
  if(method==='GET')return structuredClone({...current,mode_recipients:true,request_options:true,task_files:true,codex_models:true,consume_on_send:location.search.includes('slow-send')});
  if(simulateConflict){
   simulateConflict=false;
   drafts.set(id,{content:{...emptyDraft(),recipient:agent.id,history_chat_id:library[0].id,text:'한글🙂 초안',selection_start:3,selection_end:10,reversed:true},revision:current.revision+1,updated:1});
   throw new ApiError(409,'다른 화면에서 변경됨');
  }
  if(body.revision!==current.revision)throw new ApiError(409,'다른 화면에서 변경됨');
  drafts.set(id,{content:structuredClone(body.content),revision:current.revision+1,updated:1});return {revision:current.revision+1};
 }
 if(method==='POST'&&path.endsWith('/correction')){
   const f=flows.find(f=>f.id===path.split('/')[5]);
   if(!f?.can_stop)throw new ApiError(403,'수정 권한이 없습니다.');
   if(f.correction_client_id===body.client_id)return {id:'fix-'+body.client_id,task_id:f.correction_task_id};
   if(!['held','blocked'].includes(f.state))throw new ApiError(409,'이미 처리된 협업입니다.');
   const taskId='fix-'+body.client_id;
   const message=appendMessage(id,body.text,{target_kind:'agent',target_id:body.agent_id});
   tasks.unshift({room_id:id,id:taskId,agent_id:body.agent_id,title:body.text.split('\n')[0],created:message.created,
      state:'completed',result:{text:'수정 요청을 접수했습니다. 체험판에서는 모델을 호출하지 않습니다.'},corrects_flow_id:f.id});
   f.state='stopped';f.correction_client_id=body.client_id;f.correction_task_id=taskId;
   for(const t of tasks)if(t.id===f.worker_task_id||t.id===f.review_task_id)t.stopped_flow_id=f.id;
   flows.push({id:'flow-'+taskId,room_id:id,worker_task_id:taskId,request_text:body.text,message_id:message.id,state:'completed'});
   if(loseReceipt){loseReceipt=false;throw new ApiError(0,'응답 유실');}
   return {id:'flow-'+taskId,task_id:taskId};
 }
 if(method==='POST'&&(path.endsWith('/messages')||path.endsWith('/collaborations'))){
  if(messages.some(m=>m.id===body.client_id&&m.room_id===id))return {id:body.client_id};
  const collab=path.endsWith('/collaborations');
  if(collab&&body.history_chat_id&&body.history_version==='revision1'&&/history-(revised|moved)/.test(location.search)){
    revisedHistory=true;
    throw new ApiError(409,'기록을 다시 확인하세요.','history_changed');
  }
  if(location.search.includes('slow-send')&&body.draft_revision){
    const draft=drafts.get(id);
    if(draft?.revision!==body.draft_revision)throw new ApiError(409,'초안 변경','draft_changed');
    drafts.set(id,{...draft,revision:draft.revision+1,content:{...draft.content,text:'',selection_start:0,selection_end:0,
      reversed:false,scroll:0,...(collab?{files:[],files_for:undefined,run_model:undefined,source_message:'',source_task:'',history_chat_id:'',history_version:undefined}:{})}});
    await new Promise(resolve=>setTimeout(resolve,3600));
  }
  const target=members(id).find(a=>a.id===(collab?body.agent_id:body.target_id));
  const m=appendMessage(id,collab?body.text:body.body,{id:body.client_id,client_id:collab?undefined:body.client_id,target_kind:target?'agent':'all',target_id:target?.id??'',target_name:target?.name??'모두'});
  if(collab){
   const taskId='fixture-'+body.client_id;
   const file_kinds=body.file_ids?.map((key:string)=>uploadedFiles.get(key)?.match(/^data:(image\/[^;]+);/)?.[1]||'text');
   for(const key of body.file_ids??[])uploadedFiles.delete(key);
   const account=[...connections,...localConnections].find(a=>a.id===target?.binding?.connection_id)?.name;
   const input_route=account?{service:target?.binding?.provider,account,thread:target?.thread_title}:undefined;
   tasks.unshift({room_id:id,id:taskId,title:body.text.split('\n')[0].slice(0,100),agent_id:body.agent_id,state:'completed',
     file_kinds,input_route,requested_model:body.run_model?.model||target?.binding?.model,requested_effort:body.run_model?.effort,input_file_count:body.file_ids?.length,
     created:m.created,ended:m.created+.01,can_stop:false,result:{text:'요청을 접수했습니다. 체험판에서는 모델을 호출하지 않습니다.'}});
   flows.push({room_id:id,client_id:body.client_id,id:'flow-'+body.client_id,worker_task_id:taskId,message_id:m.id,state:'completed'});
  }
  if(loseReceipt){loseReceipt=false;throw new ApiError(0,'응답을 받지 못했습니다.');}
  return {id:m.id};
 }
 if(method==='POST'&&path.endsWith('/messages/search')){
  const q=body.query.toLowerCase();
  const matches=messages.filter(m=>m.room_id===id&&(!body.before||m.seq<body.before)&&m.body.toLowerCase().includes(q)).reverse();
  const results=matches.slice(0,24).map(m=>{
    const pos=m.body.toLowerCase().indexOf(q),end=pos+q.length;
    return {id:m.id,seq:m.seq,sender_id:m.sender_id,sender_name:m.sender_name,created:m.created,
      prefix:m.body.slice(Math.max(0,pos-24),pos),match:m.body.slice(pos,end),suffix:m.body.slice(end,end+48)};
  });
  return {room_id:id,results,next_before:matches.length>24?results[23].seq:0};
 }
 if(method==='GET'&&path.startsWith('/api/rooms/')){
  const params=new URLSearchParams(path.split('?')[1]);
  const rows=messages.filter(m=>m.room_id===id);
  if(path.includes('/messages?')){
   const after=Number(params.get('after')||0),limit=Number(params.get('limit')||100);
   const page=rows.filter(m=>m.seq>after).slice(0,limit);
   if(location.search.includes('incoming')&&after===101&&rows.length===301){
     for(let i=302;i<=506;i++)appendMessage(id,'새 메시지 '+i,{id:'m'+i,sender_name:'유진',sender_id:'peer'});
   }
   const next=page.at(-1)?.seq??after;
   return structuredClone({messages:page,next_seq:next,latest_seq:rows.length,has_more:next<rows.length});
  }
  const testing=refreshSample&&id==='a'&&roomTasks(id).length===104;
  const unchanged=testing&&params.get('known_results')==='a'.repeat(64);
  if(unchanged)compactCount++;
  const list=roomTasks(id).map(t=>{
    if(!unchanged)return t;
    const {result,...meta}=t;
    if(t.id==='refresh-100')meta.title='보고서 100 · 갱신 '+compactCount;
    return meta;
  });
  return structuredClone({...(testing?{result_digest:'a'.repeat(64),results_unchanged:unchanged}:{}),room:{...rooms.find(r=>r.id===id),owner_id:location.search.includes('guest')?'someone':me.id},members:members(id).map(a=>({kind:'agent',participant_id:a.id,profile:a,draining:a.id==='crew-0006'||location.search.includes('draining')&&a.id===agent.id})),
    messages:params.get('include_messages')==='false'?[]:rows.slice(-100),latest_message_seq:rows.length,tasks:list,
    scoreboard:scores(id),approvals:id==='a'?approvals:[],collaborations:flows.filter(f=>(f.room_id??'a')===id),server_time:Date.now()/1000,objects:[]});
 }
 throw new ApiError(400,`테스트에서 지원하지 않는 요청: ${path}`);
}});
createRoot(document.getElementById('root')!).render(<>{!preview&&<div style={{position:'fixed',bottom:0,right:0,zIndex:10000,fontSize:10,background:'#542522',color:'white'}}>UI 검증 대역 · 실제 인증/실행 아님</div>}<LiveApp makeTransport={makeTransport} previewTools={ManualChecklist} demo={preview}/></>);
