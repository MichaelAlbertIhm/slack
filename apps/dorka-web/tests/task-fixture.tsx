// Offline browser fixture. Never imported by the production entry.
import React from 'react';
import {createRoot} from 'react-dom/client';
import '@mantine/core/styles.css';
import '../src/style.css';import '../src/fonts.css';import '../src/layout.css';import '../src/agent-rail.css';
import {LiveApp} from '../src/LiveApp';
import {emptyDraft} from '../src/draft';
import {ApiError} from '../src/api';
const me={id:'task-test-owner',name:'합성 화면 검증'};
const agent={id:'agent',name:'소라',role:'구현 담당',owner_id:me.id,revision:1,character_id:'sora',capability_status:'codex',binding:{provider:'codex'}};
const tasks=Array.from({length:85},(_,i)=>({id:`fixture-${i}`,room_id:'room',title:i===0?'오래된 과업 · 복구 확인':`구현 결과 ${String(i).padStart(3,'0')}`,state:i===0?'interrupted':'completed',agent_id:'agent',can_stop:true,can_recover:i===0,can_inspect_changes:true,result:{text:i===0?'':'합성 검증 결과입니다.'}})).reverse();
const makeTransport=(owner:string)=>({request:async(method:string,path:string,body?:any):Promise<any>=>{
 if(path==='/api/auth/status')return {authenticated:true,me,google:{configured:true,phase:'idle',message:''}};
 if(owner!==me.id)throw new ApiError(403,'격리 검증 계정만 사용');
 if(path==='/api/state')return {me,rooms:[{id:'room',name:'작업 복구·변경 검토'}],agents:[agent],connections:[],history:{projects:[],job:null,onboarding_complete:true}};
 if(path==='/api/rooms/room/draft')return {content:emptyDraft(),revision:0,updated:null};
 if(path.startsWith('/api/rooms/room/tasks?')){
  const url=new URL(path,'http://test'),query=url.searchParams.get('q')??'',state=url.searchParams.get('state')??'',before=url.searchParams.get('before')??'';
  let rows=tasks.filter(t=>(!query||t.title.includes(query))&&(!state||t.state===state));if(before)rows=rows.slice(rows.findIndex(t=>t.id===before)+1);
  return structuredClone({room_id:'room',owner_id:me.id,tasks:rows.slice(0,40),query,state,before,has_more:rows.length>40,next_cursor:rows.length>40?rows[39].id:''});
 }
 if(path.startsWith('/api/tasks/')){
  const id=path.split('/')[3],task=tasks.find(t=>t.id===id);if(!task)throw new ApiError(404,'작업 없음');
  if(path.endsWith('/recover')){task.state='completed';task.can_recover=false;task.result={text:'저장된 실행의 합성 결과를 복구했습니다. 새 프롬프트는 보내지 않았습니다.'};return {id,resent:false};}
  if(path.endsWith('/changes'))return {root:'C:/fixture/project',cwd:'C:/fixture/project',attribution:'current_worktree',truncated:false,files:[{path:'src/app.ts',original_path:null,status:' M',staged:false,unstaged:true}]};
  if(path.includes('/changes/diff?'))return {path:'src/app.ts',staged:false,binary:false,truncated:false,diff:'--- before/src/app.ts\n+++ after/src/app.ts\n@@ -1 +1 @@\n-const ready = false;\n+const ready = true;\n'};
  return structuredClone(task);
 }
 if(path==='/api/rooms/room')return {room:{id:'room',name:'작업 복구·변경 검토'},members:[{kind:'agent',participant_id:'agent',profile:agent}],messages:[],tasks:structuredClone(tasks.slice(0,40)),approvals:[],collaborations:[],objects:[]};
 throw new ApiError(400,'검증에서 지원하지 않는 요청');
}});
createRoot(document.getElementById('root')!).render(<><div style={{position:'fixed',bottom:0,left:0,zIndex:10000,padding:4,fontSize:11,background:'#542522',color:'white'}}>합성 화면 검증 · 실제 계정·모델·Git 호출 없음</div><LiveApp makeTransport={makeTransport}/></>);
