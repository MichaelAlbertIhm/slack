// Browser-only test entry. It is not imported or served by the production build.
import React from 'react';
import {createRoot} from 'react-dom/client';
import '@mantine/core/styles.css';
import '../src/style.css';import '../src/fonts.css';import '../src/layout.css';import '../src/agent-rail.css';
import {LiveApp} from '../src/LiveApp';
import {ApiError} from '../src/api';
import {emptyDraft} from '../src/draft';
let authenticated=false;
const me={id:'fixture-alice',name:'검증 계정'};
const agent={id:'fixture-agent',name:'소라',role:'문서 검토',owner_id:me.id,revision:0,character_id:'sora',capability_status:'configured_only',binding:{}};
const agents:any[]=[agent];const connections:any[]=[];
const rooms=[{id:'a',name:'첫 작업실'},{id:'b',name:'두 번째 작업실'},{id:'c',name:'빈 작업실'}];
const members=(id:string)=>id==='a'?agents:id==='b'?[agent]:[];
const drafts=new Map<string,any>();const messages:any[]=[];const tasks:any[]=[];
const approvals:any[]=[];
if(location.search.includes('crew')){
 for(const [id,name,role,state] of [['work','아리','구현','running'],['wait','노아','검토','running'],['queue','루나','검토','queued'],['error','미오','조사','failed']]){
  agents.push({...agent,id,name,role,capability_status:'codex',character_id:id==='work'?'ari':'sora',binding:{provider:'codex'}});
  tasks.push({id:`task-${id}`,agent_id:id,title:id==='work'?'프로젝트 가져오기 흐름 검토':id==='queue'?'다음 검토 작업':'공개 응답 확인',state,result:null});
 }
 approvals.push({id:'fixture-approval',task_id:'task-wait',kind:'도구 실행 확인',details:{command:'fixture only'}});
}
if(location.search.includes('long')&&tasks.length){
 rooms[0].name='모바일에서 프로젝트와 대화 가져오기 점검 회의';
 agents[1].name='프로젝트연동검토담당';
 tasks[0].title='프로젝트와 대화 내역을 불러온 다음 마지막 요청을 정상적으로 표시하는지 검토';
 tasks[0].result={text:'https://example.test/'+ 'unbroken'.repeat(20)};
}
const historyProjects:any[]=[];let historyJob:any=null;
if(location.search.includes('cards'))historyProjects.push({id:'fixture-project',name:'Dorka 프로젝트',room_id:'b',chat_count:1});
const historyCandidate={id:'fixture-candidate',title:'프로젝트 설계 검토',provider:'codex',project_path:'C:/fixture/dorka'};
const historyMessages=[{role:'user',text:'작업실 설계를 확인해주세요.'},{role:'assistant',text:'정리된 레이아웃과 상태 표시를 우선 검토했습니다.'}];
const makeTransport=(owner:string)=>({request:async(method:string,path:string,body?:any):Promise<any>=>{
 if(path==='/api/auth/status')return {authenticated,me:authenticated?me:null,google:{configured:true,phase:'idle',message:''}};
 if(path==='/api/auth/google/start'){authenticated=true;return {};}
 if(path==='/api/auth/logout'){authenticated=false;return {};}
 if(!authenticated)throw new ApiError(401,'로그인이 필요합니다.');
 if(owner!==me.id)throw new ApiError(409,'계정 변경','account_changed');
 if(method==='GET'&&/^\/api\/tasks\/[^/]+$/.test(path)){const t=tasks.find(t=>t.id===path.split('/')[3]);if(!t)throw new ApiError(404,'작업 없음');return {...t,room_id:'a',can_stop:false,can_recover:false,can_inspect_changes:false};}
 if(method==='GET'&&/^\/api\/rooms\/[^/]+\/tasks\?/.test(path))return {room_id:path.split('/')[3],owner_id:me.id,tasks,query:'',state:'',before:'',next_cursor:'',has_more:false};
 if(path==='/api/state')return structuredClone({me,rooms:rooms.map(r=>({...r,activity:{running:r.id==='a'?tasks.filter(t=>t.state==='running').length:0,queued:r.id==='a'?tasks.filter(t=>t.state==='queued').length:0,attention:r.id==='a'?tasks.filter(t=>t.state==='failed'||approvals.some(a=>a.task_id===t.id)).length:0,latest_title:r.id==='a'?tasks[0]?.title??'':''},participants:members(r.id).map(({id,name,role,character_id})=>({id,name,role,character_id}))})),agents,connections,history:{projects:historyProjects,job:historyJob,onboarding_complete:false}});
 if(method==='POST'&&path.startsWith('/api/approvals/')){const index=approvals.findIndex(a=>a.id===path.split('/')[3]);if(index<0)throw new ApiError(409,'이미 처리됨');const [a]=approvals.splice(index,1);const t=tasks.find(t=>t.id===a.task_id);t.state=body.decision==='approve'?'completed':'stopped';t.result={text:'검증 대역 승인 처리 결과'};return {};}
 if(path.startsWith('/api/history/')){
  if(path.startsWith('/api/history/projects?'))return {projects:historyProjects,total:historyProjects.length,offset:0};
  if(path==='/api/history/scan'){historyJob={id:'fixture-scan',kind:'scan',status:'completed',progress:1,result:{message:'기록 1개 찾음',candidates:[historyCandidate]}};return {id:historyJob.id};}
  if(path.endsWith('/preview')){historyJob={id:'fixture-preview',kind:'preview',status:'completed',result:{messages:historyMessages,message:'읽기 전용 미리보기'}};return {id:historyJob.id};}
  if(path==='/api/history/import'){if(!historyProjects.length)historyProjects.push({id:'fixture-project',name:'Dorka 프로젝트',room_id:'b',chat_count:1});historyJob={id:'fixture-import',kind:'import',status:'completed',result:{imported:[{id:'fixture-chat'}],message:'대화 1개 가져옴'}};return {id:historyJob.id};}
  if(path.includes('/jobs/'))return historyJob;
  if(path.startsWith('/api/history/projects/'))return {chats:[{id:'fixture-chat',title:historyCandidate.title,provider:'codex'}],total:1,offset:0};
  if(path.startsWith('/api/history/chats/'))return {id:'fixture-chat',title:historyCandidate.title,provider:'codex',room_id:'b',body:{messages:historyMessages},total:2,offset:0};
 }
 if(method==='POST'&&path==='/api/connections'){connections.push({id:'fixture-connection',name:body.name,mode:body.mode,cwd:body.cwd,status:'not_checked',account:{}});return {id:'fixture-connection'};}
 if(method==='POST'&&path.endsWith('/refresh')){connections[0].status='connected';connections[0].account={email:'fixture@example.test'};return {status:'connected',account:connections[0].account};}
 if(path.endsWith('/targets'))return method==='GET'?{targets:[{id:'fixture-target',connection_id:'fixture-connection',external_id:'test-thread',title:'기존 Codex 대화',cwd:'C:/fixture'}],next_cursor:null}:{id:'fixture-target',external_id:'test-thread'};
 if(path.endsWith('/deploy')){const added={...agent,id:'fixture-connected',name:body.name,role:body.role,capability_status:'codex',binding:{provider:'codex',connection_id:'fixture-connection',target_id:body.target_id}};if(!agents.some(a=>a.id===added.id))agents.push(added);return {id:added.id,room_id:'a'};}
 const id=path.split('/')[3];
 if(path.endsWith('/draft')){
  const current=drafts.get(id)??{content:emptyDraft(),revision:0,updated:null};
  if(method==='GET')return structuredClone(current);
  if(body.revision!==current.revision)throw new ApiError(409,'다른 화면에서 변경됨');
  drafts.set(id,{content:structuredClone(body.content),revision:current.revision+1,updated:1});return {revision:current.revision+1};
 }
 if(method==='POST'&&path.endsWith('/messages')){messages.push({id:body.client_id,sender_name:me.name,target_name:'모두',body:body.body});return {id:body.client_id};}
 if(method==='POST'&&path.endsWith('/collaborations')){tasks.unshift({id:body.client_id,title:body.text,agent_id:body.agent_id,state:'completed',can_stop:false,result:{text:'검증용 결과 · 실제 모델 호출 없음'}});return {id:body.client_id};}
 if(method==='GET'&&path.startsWith('/api/rooms/'))return {room:rooms.find(r=>r.id===id),members:members(id).map(a=>({kind:'agent',participant_id:a.id,profile:a})),messages:id==='a'?messages:[],tasks:id==='a'?tasks:[],approvals:id==='a'?approvals:[],collaborations:[],objects:[]};
 throw new ApiError(400,`테스트에서 지원하지 않는 요청: ${path}`);
}});
createRoot(document.getElementById('root')!).render(<><div style={{position:'fixed',bottom:0,right:0,zIndex:10000,fontSize:10,background:'#542522',color:'white'}}>UI 검증 대역 · 실제 인증/실행 아님</div><LiveApp makeTransport={makeTransport}/></>);
