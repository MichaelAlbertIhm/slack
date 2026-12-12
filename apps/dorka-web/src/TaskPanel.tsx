import {useEffect,useMemo,useState} from 'react';
import {Alert,Badge,Button,Drawer,Group,Select,Stack,Text,TextInput,Title} from '@mantine/core';
import type {Task,Transport} from './api';
import {TaskArchive} from './tasks';
import './tasks.css';

const labels:Record<string,string>={queued:'대기',running:'실행 중',stop_requested:'중지 요청',completed:'실행 완료',stopped:'중지됨',failed:'실패',interrupted:'중단됨',detached:'수신 중지'};
export function TaskPanel({api,owner,room,opened,initial,onClose,onUpdated}:{api:Transport;owner:string;room:string;opened:boolean;initial:Task|null;onClose:()=>void;onUpdated:()=>Promise<unknown>}){
  const [,render]=useState(0);const archive=useMemo(()=>new TaskArchive(api,owner,room,()=>render(v=>v+1)),[api,owner,room,opened]);
  const [browsing,setBrowsing]=useState(!initial);
  const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);try{await fn();setError('');}catch(e){setError(e instanceof Error?e.message:'요청 실패');}finally{setBusy(false);}};
  useEffect(()=>{if(opened&&room){setQuery('');setFilter('');setBrowsing(!initial);void run(async()=>{if(initial)await archive.select(initial.id);else await archive.load();});}},[opened,archive,initial?.id]);
  useEffect(()=>{if(!opened||browsing)return;const timer=setInterval(()=>{if(archive.selected&&['running','queued','stop_requested'].includes(archive.selected.state))void archive.refresh().catch(e=>setError(String(e)));},3000);return()=>clearInterval(timer);},[opened,archive,browsing]);
  const task=archive.selected,result=task?.result;
  const text=typeof result?.text==='string'?result.text:'';const reason=typeof result?.reason==='string'?result.reason:'';
  return <Drawer opened={opened} onClose={onClose} title="작업 기록 · 결과" position="right" size={760} classNames={{body:'task-archive'}}><Stack gap={16}>
    {error&&<Alert color="red" role="alert">{error}</Alert>}
    {!browsing&&<Button variant="subtle" size="sm" disabled={busy} onClick={()=>void run(async()=>{if(!archive.page)await archive.load();setBrowsing(true);})}>← 작업 목록</Button>}
    {browsing&&<>
    <form className="archive-search" onSubmit={e=>{e.preventDefault();void run(()=>archive.load(query,filter));}}><Group align="end"><TextInput label="제목 · 요청 · 결과 검색" value={query} maxLength={200} onChange={e=>setQuery(e.currentTarget.value)} style={{flex:1,minWidth:160}}/><Select label="상태" value={filter} onChange={v=>setFilter(v??'')} data={[{value:'',label:'전체'},...Object.entries(labels).map(([value,label])=>({value,label}))]} w={136}/><Button type="submit" disabled={busy}>검색</Button></Group></form>
    <Group gap={8}><Text size="xs" c="dimmed">{archive.cursors.length||1}페이지 · {archive.page?.tasks.length??0}건</Text>{(archive.page?.has_more||archive.cursors.length>1)&&<><Button size="xs" variant="default" disabled={busy||archive.cursors.length<2} onClick={()=>void run(()=>archive.previous())}>이전</Button><Button size="xs" variant="default" disabled={busy||!archive.page?.has_more} onClick={()=>void run(()=>archive.next())}>다음 기록</Button></>}</Group>
    <div className="task-archive-list">{archive.page?.tasks.map(t=><Button fullWidth disabled={busy} justify="space-between" variant={task?.id===t.id?'light':'subtle'} color="gray" key={t.id} onClick={()=>void run(async()=>{await archive.select(t.id);setBrowsing(false);})}><Text size="sm" truncate>{t.title}</Text><Badge color="gray">{labels[t.state]??t.state}{t.queue_position?` · 순번 ${t.queue_position}`:''}</Badge></Button>)}</div>
    {archive.page?.tasks.length===0&&<Text size="sm" c="dimmed">검색된 작업이 없습니다.</Text>}
    </>}
    {!browsing&&!task&&busy&&<Text role="status">작업 불러오는 중…</Text>}
    {!browsing&&task&&<><Title order={4}>{task.title}</Title><Group><Badge>{labels[task.state]??task.state}</Badge>{task.queue_position&&<Text size="sm">실행 대화 대기 순번 {task.queue_position}</Text>}<Button size="xs" variant="subtle" disabled={busy} onClick={()=>void run(()=>archive.refresh())}>상태 새로고침</Button></Group>
      {reason&&<Alert color="orange">{reason}</Alert>}<Text size="sm" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text||'아직 공개된 응답이 없습니다.'}</Text>
      <Group>{task.can_recover&&<Button disabled={busy||archive.busy} onClick={()=>void run(async()=>{await archive.act('recover');await onUpdated();})}>저장된 실행 결과 복구</Button>}{task.can_stop&&['queued','running','stop_requested'].includes(task.state)&&<Button variant="default" disabled={busy||archive.busy} onClick={()=>void run(async()=>{await archive.act('stop');await onUpdated();})}>{task.state==='queued'?'대기 요청 취소':'수신·실행 중지 요청'}</Button>}</Group>
      {task.can_recover&&<Text size="xs" c="dimmed">기존 실행의 결과만 조회합니다. 새 프롬프트를 전송하지 않습니다.</Text>}
      {Array.isArray(result?.execution_checks)&&<details><summary>관측된 명령 실행 상태 · {(result.execution_checks as unknown[]).length}건</summary><Text size="xs" c="dimmed">명령 종료 상태이며 테스트 통과를 뜻하지는 않습니다.</Text><pre className="live-json">{JSON.stringify(result.execution_checks,null,2)}</pre></details>}
      {task.can_inspect_changes&&<Button variant="default" disabled={busy} onClick={()=>void run(()=>archive.inspect())}>Git 변경 파일 검토</Button>}
      {archive.changes&&<><Alert color="gray" title="현재 작업 폴더의 변경 · 읽기 전용"><Text size="xs">이 작업이 만든 변경만을 뜻하지 않습니다. 다른 작업의 변경도 포함될 수 있습니다.</Text><Text size="xs" style={{overflowWrap:'anywhere'}}>{archive.changes.cwd}</Text></Alert>{archive.changes.files.length===0&&<Text size="sm">현재 변경 파일이 없습니다.</Text>}{archive.changes.truncated&&<Text c="orange" size="xs">처음 500개 파일만 표시합니다.</Text>}{archive.changes.files.map(f=><Group key={f.path} justify="space-between"><Text size="sm" style={{overflowWrap:'anywhere',flex:1}}>{f.status} {f.path}</Text>{f.staged&&<Button size="xs" variant="default" disabled={busy} onClick={()=>void run(()=>archive.compare(f.path,true))}>스테이징 비교</Button>}{f.unstaged&&<Button size="xs" variant="default" disabled={busy} onClick={()=>void run(()=>archive.compare(f.path,false))}>작업 파일 비교</Button>}</Group>)}</>}
      {archive.diff&&<section><Text size="sm" fw={600}>{archive.diff.path}</Text>{archive.diff.binary?<Text size="sm">바이너리 파일은 본문을 비교하지 않습니다.</Text>:<pre className="live-json" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:480,overflow:'auto'}}>{archive.diff.diff||'표시할 텍스트 차이가 없습니다.'}</pre>}{archive.diff.truncated&&<Text size="xs" c="orange">크기 제한으로 전체 차이를 표시하지 않았습니다.</Text>}</section>}
    </>}
  </Stack></Drawer>;
}
