import React,{useEffect,useRef,useState} from 'react';
import {ActionIcon,Alert,AppShell,Badge,Button,Drawer,Group,MantineProvider,Modal,ScrollArea,Select,Stack,Text,Textarea,TextInput,Title,createTheme} from '@mantine/core';
import {useMediaQuery} from '@mantine/hooks';
import {IconArrowUp,IconDeviceDesktop,IconBrandGoogle,IconRocket,IconUsers,IconPlus,IconFolder,IconListCheck,IconMessages,IconBell,IconAdjustmentsHorizontal} from '@tabler/icons-react';
import {Api,ApiError} from './api';
import type {Auth,Task,Transport} from './api';
import {Workspace,restoreSelection,selectionFromInput} from './workspace';
import {LayoutLayers} from './LayoutLayers';
import {CodexSettings} from './CodexSettings';
import {HistoryPanel,HistoryReference} from './HistoryPanel';
import {TaskPanel} from './TaskPanel';
import shipDeck from './assets/ship-deck-v1.png';
import {CrewCards} from './CrewCards';
import {roomCrew,crewStates} from './crew';
import {Participants} from './Participants';
import {ChatCard,WorkCard} from './WorkCards';
import {characterImage} from './characters';
import './live.css';

const theme=createTheme({primaryColor:'teal',autoContrast:true,defaultRadius:'md',
  fontFamily:'"Noto Sans KR", "Noto Sans", sans-serif',fontFamilyMonospace:'"Intel One Mono", "Noto Sans KR", monospace',
  colors:{dark:['#e5edf2','#c7d4df','#a4b5c4','#71899d','#40566c','#293d50','#1b2d3f','#142334','#0e1a29','#09131f']},primaryShade:4});
const status:Record<string,string>={queued:'대기열',running:'작업 중',stop_requested:'중지 요청됨',completed:'완료',stopped:'중지됨',failed:'실패',interrupted:'중단됨',detached:'연결 끊김'};
const errorText=(e:unknown)=>e instanceof Error?e.message:'요청 처리에 실패했습니다.';
const transport=(owner:string)=>{const api=new Api();api.owner=owner;return api;};

export function LiveApp({makeTransport=transport,demo=false}:{demo?:boolean;makeTransport?:(owner:string)=>Transport}){
  const [,render]=useState(0);const [auth,setAuth]=useState<Auth|null>(null);const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);const [config,setConfig]=useState('');
  const publicApi=useRef(makeTransport('')).current;
  const sessions=useRef(new Map<string,Workspace>());
  const refresh=async()=>{const next=await publicApi.request<Auth>('GET','/api/auth/status');setAuth(next);setError('');};
  useEffect(()=>{document.documentElement.dataset.style='ship';let disposed=false,timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{try{const next=await publicApi.request<Auth>('GET','/api/auth/status');if(!disposed){setAuth(next);setError('');}}catch(e){if(!disposed)setError(errorText(e));}finally{if(!disposed)timer=setTimeout(poll,5000);}};
    void poll();return()=>{disposed=true;clearTimeout(timer);};
  },[publicApi]);
  const action=async(fn:()=>Promise<unknown>)=>{setBusy(true);try{await fn();await refresh();}catch(e){setError(errorText(e));}finally{setBusy(false);}};
  let workspace:Workspace|undefined;
  if(auth?.authenticated&&auth.me){
    workspace=sessions.current.get(auth.me.id);
    if(!workspace){workspace=new Workspace(makeTransport(auth.me.id),auth.me.id,()=>render(v=>v+1));sessions.current.set(auth.me.id,workspace);}
  }
  return <MantineProvider theme={theme} forceColorScheme="dark">
    {workspace?<LiveWorkspace demo={demo} key={workspace.owner} model={workspace} accountName={auth!.me!.name}
      onExpired={()=>{setAuth(null);void refresh().catch(e=>setError(errorText(e)));}}
      onLogout={()=>action(async()=>{if(!await workspace.flushAll())throw new Error('초안을 저장하지 못해 로그아웃을 멈췄습니다. 충돌 또는 연결 상태를 확인하세요.');await workspace.api.request('POST','/api/auth/logout');})}/>:<main className="live-login">
      <section className="login-panel">
        <div className="login-art" style={{backgroundImage:`url("${shipDeck}")`}} aria-hidden="true"/>
        <Stack gap={16} className="login-body">
        <Title order={1}><IconRocket size={28} aria-hidden/>Dorka</Title>
        <Text className="login-subtitle">{demo?'실제 로그인이나 모델 실행 없이 둘러보세요.':'작업실에 로그인해 팀과 대화를 이어가세요.'}</Text>
        {!demo&&auth?.google.configured&&<div className="login-handoff" role="status"><IconDeviceDesktop size={20} aria-hidden/>
          <div><strong>{auth.google.phase==='waiting'?'PC에서 승인을 기다리고 있어요':'Google 인증은 PC에서 진행해요'}</strong>
          <p>{auth.google.phase==='waiting'?'5분 안에 PC 브라우저에서 계정을 선택하면 이 화면이 자동으로 열립니다.':'로그인 버튼을 누르면 Dorka가 실행 중인 PC에 인증 창이 열립니다.'}</p></div>
        </div>}
      {error&&<Alert color="red">{error}</Alert>}
      {!auth&&!error?<Text role="status">연결 확인 중…</Text>:!auth?<Button loading={busy} onClick={()=>action(refresh)}>연결 다시 확인</Button>:<>
        {auth.google.configured?<Button className="login-primary" leftSection={!demo&&<IconBrandGoogle size={20}/>} loading={busy} disabled={auth.google.phase==='waiting'} onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/start'))}>{demo?'체험 시작':auth.google.phase==='waiting'?'PC에서 승인 대기 중':'Google로 로그인'}</Button>:<><Text size="sm">이 호스트에 Dorka Google 로그인을 설정하세요.</Text><TextInput label="OAuth 클라이언트 파일 경로" value={config} onChange={e=>setConfig(e.currentTarget.value)}/><Button loading={busy} disabled={!config.trim()} onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/configure',{path:config.trim()}))}>로그인 설정</Button></>}
        {auth.google.phase==='waiting'&&<Button variant="subtle" onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/cancel'))}>로그인 취소</Button>}
        {auth.google.message&&auth.google.phase!=='waiting'&&<Text size="sm">{auth.google.message}</Text>}
        {!demo&&<Text size="sm" c="dimmed" ta="center">에이전트 계정은 로그인 후 연결할 수 있어요.</Text>}
      </>}
    </Stack></section></main>}
    {workspace&&error&&<div className="live-connection-error" role="status">{error}</div>}
  </MantineProvider>;
}

function ApprovalDetails({details}:{details:Record<string,unknown>}){
  const labels:Record<string,string>={command:'실행할 명령',cwd:'작업 폴더',reason:'요청 사유',grantRoot:'변경 허용 경로'};
  return <div className="approval-details">{Object.entries(details).map(([key,value])=>
    <div key={key}>
      <Text size="xs" c="dimmed">{Object.hasOwn(labels,key)?labels[key]:key}</Text>
      <pre className="live-json">{typeof value==='string'&&value.trim()?value:JSON.stringify(value,null,2)}</pre>
    </div>
  )}</div>;
}

function LiveWorkspace({model,accountName,onLogout,onExpired,demo}:{demo:boolean;model:Workspace;accountName:string;onLogout:()=>void;onExpired:()=>void}){
  const mobile=useMediaQuery('(max-width: 47.99em)');
  const [chooseRecipient,setChooseRecipient]=useState(false);
  const recipientInput=useRef<HTMLInputElement>(null);
  const [attentionOpen,setAttentionOpen]=useState(false);
  const [flowId,setFlowId]=useState('');
  const [tasksOpen,setTasksOpen]=useState(false);
  const [approvalId,setApprovalId]=useState('');const [approving,setApproving]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(false);const [historyReference,setHistoryReference]=useState('');
  const [,render]=useState(0);const [error,setError]=useState('');const [sending,setSending]=useState(false);
  const [codexOpen,setCodexOpen]=useState(false);const [menu,setMenu]=useState(false);const [rail,setRail]=useState(false);const [newRoom,setNewRoom]=useState(false);const [roomName,setRoomName]=useState('');
  const [selectedTask,setSelectedTask]=useState<Task|null>(null);const [agentSelection,setSelectedAgent]=useState<{room:string;id:string}|null>(null);const [options,setOptions]=useState(false);
  const [team,setTeam]=useState(false);const [agentChoice,setAgentChoice]=useState<string|null>(null);const [agentName,setAgentName]=useState('');const [agentRole,setAgentRole]=useState('구현 담당');
  const composer=useRef<HTMLTextAreaElement>(null);const timeline=useRef<HTMLDivElement>(null);const saveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);const composing=useRef(false);
  const fail=(e:unknown)=>{setError(errorText(e));if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))onExpired();};
  const run=async(fn:()=>Promise<unknown>)=>{try{await fn();setError('');}catch(e){fail(e);}finally{render(v=>v+1);}};
  useEffect(()=>{let disposed=false;let timer:ReturnType<typeof setTimeout>;model.notify=()=>{if(!disposed)render(v=>v+1);};
    const poll=async()=>{try{await model.refresh();if(!model.selected&&model.state?.rooms[0])await model.selectRoom(model.state.rooms[0].id);}catch(e){if(!disposed)fail(e);}finally{if(!disposed)timer=setTimeout(poll,3000);}};
    void poll();return()=>{disposed=true;clearTimeout(timer);clearTimeout(saveTimer.current);model.notify=()=>{};};
  },[model]);
  useEffect(()=>{if(composer.current&&model.draft?.loaded)restoreSelection(composer.current,model.draft.content);},[model.selected]);
  useEffect(()=>{setSelectedAgent(null);setApprovalId('');setFlowId('');setAttentionOpen(false);setSelectedTask(null);setTasksOpen(false);setChooseRecipient(false);setOptions(false);},[model.selected]);
  useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if([...model.drafts.values()].some(d=>d.dirty)||model.submissions.size){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[model]);
  const draft=model.draft;const room=model.room;const agents=room?.members.filter(m=>m.kind==='agent').map(m=>m.profile)??[];
  const crew=room?roomCrew(room):[];
  const selectedApproval=room?.approvals.find(a=>a.id===approvalId);
  const decideApproval=async(decision:'approve'|'deny')=>{
    if(!selectedApproval||approving)return;setApproving(true);
    try{await model.api.request('POST',`/api/approvals/${selectedApproval.id}`,{decision});setApprovalId('');await model.refresh();}
    catch(e){fail(e);}finally{setApproving(false);}
  };
  const selectedAgent=agentSelection?.room===room?.room.id?agents.find(a=>a.id===agentSelection?.id):undefined;
  const selectedCrew=crew.find(a=>a.id===selectedAgent?.id);
  const openProfile=(id:string)=>{if(room){setRail(false);setSelectedAgent({room:room.room.id,id});}};
  const edit=(change:Parameters<NonNullable<typeof draft>['edit']>[0])=>{if(!draft?.loaded)return;draft.edit(change);clearTimeout(saveTimer.current);saveTimer.current=setTimeout(()=>void run(()=>draft.flush()),500);};
  const recipientMissing=!!draft?.content.mode&&!draft.content.recipient&&!model.submissions.has(model.selected);
  const pickWorker=()=>{
    if(!agents.length)setTeam(true);
    else {recipientInput.current?.focus();setChooseRecipient(true);}
  };
  const send=async()=>{
    if(sending||composing.current||(!draft?.content.text.trim()&&!model.submissions.has(model.selected)))return;
    if(recipientMissing){
      if(!agents.length)setTeam(true);
      else {recipientInput.current?.focus();setChooseRecipient(true);}
      return;}
    setSending(true);try{await model.submit();setError('');}catch(e){fail(e);}finally{setSending(false);}};
  const selectRoom=(id:string)=>run(async()=>{if(await model.selectRoom(id)){setMenu(false);setSelectedAgent(null);setSelectedTask(null);}});
  const holds=room?.collaborations.filter(c=>['held','blocked'].includes(c.state))??[];
  const selectedFlow=holds.find(c=>c.id===flowId);
  const failures=room?.tasks.filter(t=>['failed','interrupted','detached'].includes(t.state)&&!holds.some(c=>[c.worker_task_id,c.review_task_id].includes(t.id)))??[];
  const attentionCount=(room?.approvals.length??0)+holds.length+failures.length;
  const showAttention=()=>{setRail(false);setError('');setAttentionOpen(true);};
  const taskLabel=(id:string)=>{
    const task=room?.tasks.find(t=>t.id===id);
    const name=agents.find(a=>a.id===task?.agent_id)?.name??task?.agent_name;
    return [name,task?.title].filter(Boolean).join(' · ')||'작업 상세';
  };
  const agentAction=(id:string)=>{
    const current=room?.tasks.find(t=>t.agent_id===id&&['running','stop_requested'].includes(t.state))??room?.tasks.find(t=>t.agent_id===id&&t.state==='queued');
    setRail(false);
    if(current)setSelectedTask(current);
    else{edit({mode:true,recipient:id});requestAnimationFrame(()=>composer.current?.focus());}
  };
  const showAgentAttention=(id:string)=>{
    const tasks=room?.tasks.filter(t=>t.agent_id===id)??[];
    const approval=room?.approvals.find(a=>tasks.some(t=>t.id===a.task_id));
    if(approval){setRail(false);setError('');setApprovalId(approval.id);return;}
    const hold=holds.find(c=>tasks.some(t=>t.id===c.worker_task_id||t.id===c.review_task_id));
    if(hold){setRail(false);setFlowId(hold.id);return;}
    setRail(false);setSelectedTask(tasks.find(t=>['failed','interrupted','detached'].includes(t.state))??null);
  };
  const agentRail=<div className="agent-rail-content"><header className="agent-rail-heading"><Text fw={600} size="sm">이 대화의 에이전트</Text><Badge size="sm" color="gray">{agents.length}명</Badge></header>
    {agents.length===0&&<Text size="sm" c="dimmed">이 작업실에 배치된 에이전트가 없습니다.</Text>}
    {room&&<CrewCards onAdd={()=>{setRail(false);setTeam(true);}} agents={crew} onSelect={openProfile} onAttention={showAgentAttention} onAction={agentAction}/>}<Text className="agent-rail-footnote" size="xs" c="dimmed">{demo?'샘플 작업 · 실제 모델 호출 없음':'작업실 상태 · 3초마다 갱신'}</Text></div>;
  const navigation=<>
    <Stack className="nav-tools" gap={4}>
      <Button leftSection={<IconPlus size={18}/>} variant="light" onClick={()=>{setMenu(false);setNewRoom(true);}}>새 작업실</Button>
      <Button leftSection={<IconFolder size={18}/>} variant="subtle" color="gray" onClick={()=>{setMenu(false);setHistoryReference('');setHistoryOpen(true);}}>프로젝트·대화 찾기</Button>
      {!mobile&&<Button leftSection={<IconListCheck size={18}/>} variant="subtle" color="gray" disabled={!model.selected} onClick={()=>setTasksOpen(true)}>작업 기록 · 결과</Button>}
    </Stack>
    <div className="nav-caption">대화 <span>{model.state?.rooms.length??0}</span></div>
    <ScrollArea className="nav-scroll">{model.state?.rooms.map(r=><ChatCard key={r.id} room={r.id===room?.room.id?{...r,participants:agents}:r} active={r.id===model.selected} disabled={model.busy} onOpen={()=>void selectRoom(r.id)}/>)}</ScrollArea>
    <div className="nav-footer"><Group justify="space-between" wrap="nowrap"><Text size="sm" truncate>{accountName}</Text>{mobile&&<LayoutLayers/>}</Group>
      <Group gap={4}><Button variant="subtle" color="gray" onClick={()=>{setMenu(false);setCodexOpen(true);}}>Codex 연결</Button><Button variant="subtle" color="gray" onClick={onLogout}>로그아웃</Button></Group>
    </div></>;
  return <><AppShell className="dorka ship live" style={{'--ship-art':`url("${shipDeck}")`}} header={{height:mobile?56:64}} navbar={{width:256,breakpoint:'sm',collapsed:{mobile:true}}} aside={{width:256,breakpoint:1280,collapsed:{mobile:true}}} padding={0} transitionDuration={0}>
    <AppShell.Header><Group h="100%" px={16} wrap="nowrap">
      <Text className="header-brand" fw={600}><IconRocket size={22}/>Dorka</Text>
      <Text className="header-title" title={room?.room.name} truncate>{room?.room.name||'작업실'}</Text>
      {demo&&<span className="demo-tag" title="샘플 데이터로만 동작하며 실제 모델을 호출하지 않습니다">체험판</span>}
      {!mobile&&<><LayoutLayers/><ActionIcon className="agent-rail-trigger" variant="subtle" aria-label="에이전트 상태" onClick={()=>setRail(true)}><IconUsers size={18}/></ActionIcon></>}
      {attentionCount>0&&<button className="attention-trigger" onClick={showAttention}><IconBell size={17}/>확인 필요 {attentionCount}</button>}
    </Group></AppShell.Header>
    {!mobile&&<AppShell.Navbar>{navigation}</AppShell.Navbar>}
    <AppShell.Aside className="agent-rail"><ScrollArea h="100%">{agentRail}</ScrollArea></AppShell.Aside>
    <AppShell.Main><section className="conversation" aria-label="대화">{room&&(agents.length>0||room.tasks.length>0||room.messages.length>0)&&<Participants onAll={()=>setRail(true)} agents={crew} onSelect={openProfile} onManage={()=>setTeam(true)}/>}<ScrollArea className="timeline" viewportRef={timeline}><div className="chat-column">
      {error&&<Alert color="red" title="확인이 필요합니다">{error}</Alert>}
      {!room&&<div className="empty-state"><Title order={3}>함께 일할 작업실을 만드세요</Title><Text size="sm" c="dimmed">대화와 요청 초안이 계정별로 보관됩니다.</Text><Button mt={16} onClick={()=>setNewRoom(true)}>작업실 만들기</Button></div>}
      {room&&!room.messages.length&&!room.tasks.length&&<div className="room-start">
        {agents.length?<span className="start-crew" aria-hidden>{agents.slice(0,3).map(a=><img key={a.id} src={characterImage(a.character_id)} alt=""/>)}</span>:<IconUsers size={32} aria-hidden/>}
        <Text fw={600}>{draft?.content.history_chat_id&&draft.content.mode?'이전 대화를 참조합니다':agents.length?'첫 대화를 시작하세요':'함께 일할 에이전트를 선택하세요'}</Text>
        {draft?.content.history_chat_id&&draft.content.mode&&<Text size="sm" c="dimmed">아래에서 첨부할 내용을 확인하세요.</Text>}
        {!agents.length?<Button leftSection={<IconPlus size={18}/>} onClick={()=>setTeam(true)}>작업자 배치</Button>
         :recipientMissing&&agents.length===1?<Button onClick={()=>agentAction(agents[0].id)}>{agents[0].name}에게 요청 작성</Button>
         :recipientMissing?<Button onClick={pickWorker}>담당자 선택</Button>
         :<Text size="sm" c="dimmed">{draft?.content.mode?'아래에 맡길 일을 적어 주세요.':'아래에 첫 메시지를 적어 주세요.'}</Text>}
      </div>}
      {room?.messages.map(m=><article className="message user" key={m.id}><div className="message-content"><Text size="xs" c="dimmed" mb={8}>{m.sender_name} → {m.target_name}</Text><div className="message-text">{m.body}</div></div></article>)}
      {room?.tasks.map(t=><WorkCard key={t.id} task={t} room={room} onOpen={()=>setSelectedTask(t)} onApproval={id=>{setError('');setApprovalId(id);}} onProblem={setFlowId}/>)}
    </div></ScrollArea>
    {draft?.loaded&&<div className="composer-zone"><div className="chat-column">
      {(draft.error||draft.conflict)&&<Alert color="orange" title="초안을 저장하지 못했습니다"><Text size="sm">{draft.error}</Text>{draft.conflict?<Button variant="default" onClick={()=>void run(()=>draft.inspectConflict())}>저장된 초안과 비교</Button>:<Button variant="default" onClick={()=>void run(()=>draft.flush())}>저장 재시도</Button>}</Alert>}
      {draft.remote&&<Alert color="orange" title="다른 화면의 초안"><pre className="live-json">{draft.remote.content.text}</pre><Group><Button onClick={()=>{draft.useRemote();if(composer.current)requestAnimationFrame(()=>restoreSelection(composer.current!,draft.content));}}>저장된 내용 사용</Button><Button variant="default" onClick={()=>void run(()=>draft.keepLocal())}>내 내용으로 저장</Button></Group></Alert>}
      <div className="composer-box">{draft.content.history_chat_id&&<HistoryReference key={draft.content.history_chat_id} id={draft.content.history_chat_id} model={model}
        active={draft.content.mode} open={()=>{setHistoryReference(draft.content.history_chat_id);setHistoryOpen(true);}} remove={()=>edit({history_chat_id:''})}/>}{(draft.content.source_message||draft.content.source_task)&&<div className="history-reference"><Badge color="gray">기존 메시지·작업 참조</Badge><ActionIcon variant="subtle" aria-label="기존 참조 해제" onClick={()=>edit({source_message:'',source_task:''})}>×</ActionIcon></div>}<Textarea ref={composer} className="composer-input" aria-label="요청 작성" variant="unstyled" placeholder={draft.content.mode?"어떤 작업을 맡길까요?":"메시지를 입력하세요…"} autosize minRows={mobile?1:2} maxRows={mobile?4:7} maxLength={6000} value={draft.content.text}
        onChange={e=>edit(selectionFromInput(e.currentTarget))} onSelect={e=>{const change=selectionFromInput(e.currentTarget);if(change.selection_start!==draft.content.selection_start||change.selection_end!==draft.content.selection_end||change.reversed!==draft.content.reversed)edit(change);}}
        onScroll={e=>{if(e.currentTarget.scrollTop!==draft.content.scroll)edit({scroll:e.currentTarget.scrollTop});}}
        onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}
        onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!composing.current){e.preventDefault();void send();}}}/>
        {draft.content.mode&&options&&<Group className="composer-options"><Select label="검토자" clearable data={agents.map(a=>({value:a.id,label:a.name}))} value={draft.content.reviewer||null} onChange={id=>edit({reviewer:id??''})}/><Select label="모더레이터" clearable data={agents.map(a=>({value:a.id,label:a.name}))} value={draft.content.moderator||null} onChange={id=>edit({moderator:id??''})}/></Group>}
        <Group className="composer-toolbar" justify="space-between" wrap="nowrap"><Group gap={8} wrap="nowrap"><Select className="mode-picker" aria-label="메시지 종류" variant="unstyled" data={[{value:'message',label:'일반 대화'},{value:'task',label:'작업 요청'}]} value={draft.content.mode?'task':'message'} onChange={v=>{setChooseRecipient(false);edit({mode:v==='task'});}} allowDeselect={false}/><Select className="worker-picker" ref={recipientInput} aria-label="담당자"
            comboboxProps={{position:'top',width:mobile?'min(300px, calc(100vw - 32px))':300,offset:mobile?40:8}}
            maxDropdownHeight="min(288px, 53dvh)"
            renderOption={({option})=>{
              const profile=crew.find(a=>a.id===option.value);
              return profile?<span className="worker-option">
                <span className="task-portrait"><img alt="" src={characterImage(profile.character)}/></span>
                <span className="worker-option-name"><strong>{profile.name}</strong><small>{profile.role} · {profile.provider}</small></span>
                <span data-status={profile.state}>{crewStates[profile.state].label}</span>
              </span>:option.label;
            }}
            clearButtonProps={{'aria-label':'담당자 선택 해제'}}
            dropdownOpened={chooseRecipient} onDropdownOpen={()=>setChooseRecipient(true)} onDropdownClose={()=>setChooseRecipient(false)} nothingFoundMessage="참여한 에이전트가 없습니다" placeholder={draft.content.mode?'담당자 선택':'모두'} variant="unstyled" clearable value={draft.content.recipient||null} data={agents.map(a=>({value:a.id,label:a.name}))} onChange={id=>{setChooseRecipient(false);edit({recipient:id??''});}}/>{draft.content.mode&&<ActionIcon variant="subtle" aria-label="작성 옵션" aria-expanded={options} onClick={()=>setOptions(!options)}><IconAdjustmentsHorizontal size={19}/></ActionIcon>}</Group><ActionIcon aria-label={model.submissions.has(model.selected)?'같은 요청 재시도':recipientMissing?(agents.length?'담당자 선택':'작업자 배치'):'요청 보내기'} loading={sending} disabled={!draft.content.text.trim()&&!model.submissions.has(model.selected)} title={recipientMissing?(agents.length?'담당자를 선택하세요':'작업자를 배치하세요'):undefined} onClick={()=>void send()}>{recipientMissing&&draft.content.text.trim()?<IconUsers size={19}/>:<IconArrowUp size={19}/>}</ActionIcon></Group>
      </div><Text size="xs" className="composer-hint" hidden={mobile&&!model.submissions.has(model.selected)}>{model.submissions.has(model.selected)?'전송 결과 미확인 · 같은 요청으로 재시도합니다':draft.saving?'초안 저장 중':draft.dirty?'초안 저장 대기':'초안 저장됨'}{!mobile&&' · Ctrl+Enter로 전송'}</Text>
    </div></div>}
    {mobile&&<nav className="mobile-dock" aria-label="작업실 메뉴">
      <button onClick={()=>setMenu(true)}><IconMessages size={19}/>대화</button>
      <button disabled={!model.selected} onClick={()=>setTasksOpen(true)}><IconListCheck size={19}/>작업 기록</button>
      <button disabled={!room} onClick={()=>setRail(true)}><IconUsers size={19}/>에이전트</button>
    </nav>}
    </section></AppShell.Main>
  </AppShell>
  {mobile&&<Drawer keepMounted opened={menu} onClose={()=>setMenu(false)} title="대화 목록" position="left" size="min(360px, 94vw)" classNames={{body:'mobile-chats'}}>{navigation}</Drawer>}
  <Modal opened={attentionOpen} onClose={()=>setAttentionOpen(false)} title="확인 필요한 작업" centered>
    <Stack gap={8}>
      {!attentionCount&&<Text>확인할 작업이 없습니다.</Text>}
      {room?.approvals.map(a=><button key={a.id} className="issue-row" onClick={()=>{setAttentionOpen(false);setApprovalId(a.id);}}><span>승인 대기</span>{taskLabel(a.task_id)}</button>)}
      {holds.map(c=><button key={c.id} className="issue-row" onClick={()=>{setAttentionOpen(false);setFlowId(c.id);}}><span>협업 보류</span>{taskLabel(c.worker_task_id)}</button>)}
      {failures.map(t=><button key={t.id} className="issue-row failed" onClick={()=>{setAttentionOpen(false);setSelectedTask(t);}}><span>{status[t.state]}</span>{taskLabel(t.id)}</button>)}
    </Stack>
  </Modal>
  <Modal zIndex={350} opened={!!selectedFlow} onClose={()=>setFlowId('')} title="협업 보류" centered>
    {selectedFlow&&<Stack><Text fw={600}>{taskLabel(selectedFlow.worker_task_id)}</Text><Text>{selectedFlow.reason||selectedFlow.note||'후속 작업이 보류됐습니다.'}</Text><details><summary>개입 근거</summary><pre className="live-json">{JSON.stringify(selectedFlow.moderation??selectedFlow,null,2)}</pre></details></Stack>}
  </Modal>
  <CodexSettings model={model} opened={codexOpen} onClose={()=>setCodexOpen(false)} onRequest={()=>requestAnimationFrame(()=>composer.current?.focus())}/>
  <HistoryPanel model={model} opened={historyOpen} reference={historyReference} onClose={()=>setHistoryOpen(false)} onRequest={()=>requestAnimationFrame(()=>composer.current?.focus())}/>
  <Modal opened={newRoom} onClose={()=>setNewRoom(false)} title="새 작업실" centered><form onSubmit={e=>{e.preventDefault();void run(async()=>{if(await model.createRoom(roomName)){setNewRoom(false);setRoomName('');}});}}><Stack><TextInput autoFocus label="이름" maxLength={80} required value={roomName} onChange={e=>setRoomName(e.currentTarget.value)}/><Button type="submit" disabled={model.busy||!roomName.trim()}>만들기</Button></Stack></form></Modal>
  <Modal opened={team} onClose={()=>{setTeam(false);setAgentChoice(null);}} title="작업자 배치" centered><Stack><Select label="작업자" placeholder="기존 프로필 선택 또는 새로 만들기" value={agentChoice} onChange={setAgentChoice} data={[...(model.state?.agents.filter(a=>!agents.some(m=>m.id===a.id)).map(a=>({value:a.id,label:`${a.name} · ${a.role}`}))??[]),{value:'new',label:'+ 새 프로필'}]}/>{agentChoice==='new'&&<><TextInput label="이름" value={agentName} maxLength={40} onChange={e=>setAgentName(e.currentTarget.value)}/><TextInput label="역할" value={agentRole} maxLength={80} onChange={e=>setAgentRole(e.currentTarget.value)}/><Text size="xs" c="dimmed">새 프로필은 문서 검사 전용입니다. LLM 연결은 별도로 필요합니다.</Text></>}<Button disabled={!agentChoice||(agentChoice==='new'&&(!agentName.trim()||!agentRole.trim()))} onClick={()=>void run(async()=>{const id=agentChoice==='new'?(await model.api.request<{id:string}>('POST','/api/agents',{name:agentName,role:agentRole,character_id:'sora'})).id:agentChoice;await model.api.request('POST',`/api/rooms/${model.selected}/members`,{kind:'agent',participant_id:id});await model.refresh();setTeam(false);setAgentChoice(null);setAgentName('');setAgentRole('구현 담당');})}>이 작업실에 배치</Button></Stack></Modal>
  <Drawer opened={rail} onClose={()=>setRail(false)} title="에이전트 상태" position="right" size={360} className="agent-rail-drawer">{agentRail}</Drawer>
    <Drawer opened={!!selectedAgent} onClose={()=>setSelectedAgent(null)} title={selectedAgent?.name??'에이전트'} position="right"><Stack>{selectedAgent&&<Group><img className="participant-profile-image" src={characterImage(selectedAgent.character_id)} alt={`${selectedAgent.name} 캐릭터`}/><Stack gap={8}><Text>{selectedAgent.role}</Text>{selectedCrew&&<Badge color={crewStates[selectedCrew.state].color}>{crewStates[selectedCrew.state].label}</Badge>}</Stack></Group>}<Text size="sm" c="dimmed">{selectedAgent?.capability_status==='configured_only'?'문서 검사 전용 · LLM 연결 필요':`${selectedAgent?.binding.provider||'LLM'} 연결 설정`}</Text>{selectedCrew&&<Text size="sm">{selectedCrew.detail}</Text>}{room?.tasks.filter(t=>t.agent_id===selectedAgent?.id).map(t=><Button variant="default" key={t.id} onClick={()=>{setSelectedAgent(null);setSelectedTask(t);}}>{t.title} · {status[t.state]??t.state}</Button>)}</Stack></Drawer>
  <TaskPanel key={model.selected} live={room} reviewing={!!selectedApproval||!!selectedFlow} onApproval={id=>{setError('');setApprovalId(id);}} onProblem={setFlowId} api={model.api} owner={model.owner} room={model.selected} opened={tasksOpen||!!selectedTask} initial={selectedTask} onClose={()=>{setTasksOpen(false);setSelectedTask(null);}} onUpdated={()=>model.refresh()}/>
  <Modal zIndex={350} opened={!!selectedApproval} onClose={()=>{if(!approving)setApprovalId('');}} title="실행 요청 검토" centered><Stack className="approval-review"><Text size="sm" fw={600}>{selectedApproval&&taskLabel(selectedApproval.task_id)}</Text><Text size="xs" c="dimmed">{selectedApproval?.kind==='item/commandExecution/requestApproval'?'명령 실행 승인':selectedApproval?.kind==='item/fileChange/requestApproval'?'파일 변경 승인':selectedApproval?.kind}</Text>{selectedApproval?.details&&<ApprovalDetails details={selectedApproval.details}/>} {error&&<Alert color="red">{error}</Alert>}<Group justify="flex-end"><Button variant="default" disabled={approving} onClick={()=>void decideApproval('deny')}>거절</Button><Button loading={approving} onClick={()=>void decideApproval('approve')}>이번 요청 승인</Button></Group></Stack></Modal>
  </>;
}
