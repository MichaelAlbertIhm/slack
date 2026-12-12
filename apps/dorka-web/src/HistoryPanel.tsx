import {useEffect,useState} from 'react';
import {Alert,Badge,Button,Checkbox,Group,Modal,Stack,Text,TextInput} from '@mantine/core';
import {HistoryBrowser} from './history';
import type {Workspace} from './workspace';
import './history.css';
import {ProjectCard} from './WorkCards';

export function HistoryPanel({model,opened,onClose,onRequest,reference}:{model:Workspace;opened:boolean;onClose:()=>void;onRequest:()=>void;reference:string}){
  const [history]=useState(()=>new HistoryBrowser(model));const [,render]=useState(0);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [discover,setDiscover]=useState(false);const [query,setQuery]=useState('');
  const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'기록을 읽지 못했습니다.');}finally{setBusy(false);render(v=>v+1);}};
  useEffect(()=>{if(opened)void run(async()=>{await history.projectsPage();await history.recover();if(reference){await history.read(reference);setDiscover(false);}});},[opened,reference]);
  useEffect(()=>{if(!opened||history.job?.status!=='running'||busy)return;const timer=setTimeout(()=>void run(()=>history.poll()),800);return()=>clearTimeout(timer);});
  const running=history.job?.status==='running';const locked=busy||running;
  const filtered=history.candidates.filter(c=>`${c.title} ${c.project_path} ${c.provider}`.toLowerCase().includes(query.toLowerCase()));
  const groups=new Map<string,typeof filtered>();for(const c of filtered)groups.set(c.project_path,[...(groups.get(c.project_path)??[]),c]);
  const job=history.job;
  return <Modal opened={opened} onClose={onClose} title="프로젝트·대화" size={800} centered><Stack gap={16} className="history-panel">
    <Group justify="space-between"><Text size="sm" c="dimmed">과거 기록을 읽고 새 작업의 맥락으로 연결하세요.</Text><Button variant="subtle" size="xs" disabled={busy} onClick={()=>{setDiscover(!discover);setQuery('');}}>{discover?'가져온 기록 보기':'로컬 기록 찾기'}</Button></Group>
    {error&&<Alert color="orange">{error}</Alert>}
    {job&&<div className="history-job" role="status"><Group justify="space-between"><Text size="sm">{running?`기록 확인 중 · ${job.progress}개 처리`:job.result.message||({cancelled:'중단됨 · 완료된 가져오기는 유지됩니다.',interrupted:'앱 종료로 중단됨',failed:'기록을 확인하지 못했습니다.'}[job.status]??'기록 확인 완료')}</Text>{running&&<Button variant="subtle" size="xs" disabled={busy} onClick={()=>void run(()=>history.cancel())}>중단</Button>}</Group>{job.result.limited&&<Text size="xs" c="dimmed">탐색 한도 내 최신 기록만 표시합니다.</Text>}{!!job.result.failures?.length&&<details><summary>가져오지 못한 항목 {job.result.failures.length}개</summary>{job.result.failures.map(f=><Text size="sm" key={f.id}>{history.candidates.find(c=>c.id===f.id)?.title??'대화'} · {f.message}</Text>)}</details>}</div>}
    {discover?<>
      <Text size="xs" c="dimmed">이 호스트의 Codex·Claude 기록을 읽습니다. 원본 파일은 변경하지 않습니다.</Text>
      <Group wrap="nowrap"><TextInput className="history-search" aria-label="후보 검색" placeholder="프로젝트·대화 검색" value={query} onChange={e=>setQuery(e.currentTarget.value)}/><Button variant="default" disabled={locked} onClick={()=>void run(()=>history.start('scan'))}>기록 찾기</Button></Group>
      <div className="history-list">{[...groups].map(([path,items])=><section key={path}><Text fw={600} size="sm">{path.replaceAll('\\','/').split('/').filter(Boolean).at(-1)}</Text><Text size="xs" c="dimmed" className="history-path">{path}</Text>{items.map(c=><div className="history-row" key={c.id}><Checkbox aria-label={`${c.title} 선택`} checked={history.selected.has(c.id)} disabled={locked} onChange={e=>{try{history.choose(c.id,e.currentTarget.checked);setError('');}catch(e){setError((e as Error).message);}render(v=>v+1);}}/><button disabled={locked} onClick={()=>void run(()=>history.start('preview',c.id))}><span>{c.title||'제목 없는 대화'}</span><Badge size="xs" color="gray">{c.provider}</Badge></button></div>)}</section>)}{!filtered.length&&<Text size="sm" c="dimmed">{history.candidates.length?'검색에 맞는 대화가 없습니다.':'기록 찾기를 눌러 가져올 대화를 선택하세요.'}</Text>}</div>
      {job?.kind==='preview'&&job.status==='completed'&&<details open><summary>읽기 전용 미리보기</summary><Transcript messages={job.result.messages??[]}/>{!!job.result.preview_omitted&&<Text size="xs" c="dimmed">중간 메시지 {job.result.preview_omitted}개 생략</Text>}</details>}
      <Button className="history-primary" disabled={locked||!history.selected.size} onClick={()=>void run(()=>history.start('import'))}>선택 {history.selected.size}개 가져오기</Button>
    </>:<>
      <form onSubmit={e=>{e.preventDefault();void run(()=>history.projectsPage(query));}}><Group wrap="nowrap"><TextInput className="history-search" aria-label="가져온 프로젝트 검색" placeholder="프로젝트 이름·경로 검색" value={query} onChange={e=>setQuery(e.currentTarget.value)}/><Button type="submit" variant="default" disabled={busy}>찾기</Button></Group></form>
      <div className="history-library"><nav aria-label="가져온 프로젝트">{history.projects.map(p=><ProjectCard key={p.id} project={p} room={model.state?.rooms.find(r=>r.id===p.room_id)} active={history.projectId===p.id} disabled={busy||model.busy} onBrowse={()=>void run(()=>history.project(p.id))} onOpen={()=>void run(async()=>{if(await model.selectRoom(p.room_id)){onClose();onRequest();}})}/>)}{history.projects.length<history.projectTotal&&<Button variant="subtle" disabled={busy} onClick={()=>void run(()=>history.projectsPage(history.projectQuery,true))}>프로젝트 더 보기</Button>}</nav><div className="history-list">{history.chats.map(c=><button className={`history-chat ${history.chat?.id===c.id?'active':''}`} key={c.id} disabled={busy} onClick={()=>void run(()=>history.read(c.id))}><span className="history-chat-copy"><strong>{c.title}</strong><small>{c.provider} · 읽기 전용</small></span><span className="history-chat-action">기록 읽기 →</span></button>)}{history.chats.length<history.chatTotal&&<Button variant="subtle" disabled={busy} onClick={()=>void run(()=>history.project(history.projectId,true))}>대화 더 보기</Button>}{!history.chats.length&&<Text size="sm" c="dimmed">{history.projects.length?'프로젝트를 선택하세요.':'가져온 기록이 없습니다. 로컬 기록 찾기에서 시작하세요.'}</Text>}</div></div>
      {history.chat&&<section><Group gap={8}><Text fw={600} size="sm">{history.chat.title}</Text><Badge color="gray" size="sm">읽기 전용</Badge></Group><details><summary>공개 대화 보기 · {history.chat.total}개 메시지</summary><Transcript messages={history.chat.body.messages}/>{history.chat.body.messages.length<history.chat.total&&<Button variant="subtle" disabled={busy} onClick={()=>void run(()=>history.read(history.chat!.id,true))}>메시지 더 보기</Button>}</details><Text size="xs" c="dimmed">새 요청에 첫 메시지와 최근 5개 메시지의 최대 4,000자 발췌를 참조합니다. 기존 실행을 재개하지 않습니다.</Text></section>}
      <Button className="history-primary" disabled={busy||!history.chat} onClick={()=>void run(async()=>{await history.prepare();onClose();onRequest();})}>이 맥락으로 요청 작성</Button>
    </>}
  </Stack></Modal>;
}
function Transcript({messages}:{messages:{role:string;text:string}[]}){return <div className="history-transcript">{messages.map((m,i)=><article key={i}><Text size="xs" c="dimmed">{m.role==='user'?'사용자':'에이전트'}</Text><Text size="sm" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{m.text}</Text></article>)}</div>;}
