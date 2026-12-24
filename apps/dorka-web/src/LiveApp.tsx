import {profileOrigin,returnToList,returnToChip,type ProfileOrigin} from './profileTrail';
import {MessageFinder} from './MessageFinder';
import {PreviewGuide} from './PreviewGuide';
import React,{useEffect,useRef,useState} from 'react';
import {ActionIcon,Alert,AppShell,Badge,Button,Drawer,Group,MantineProvider,Modal,ScrollArea,Stack,Text,TextInput,Title,createTheme} from '@mantine/core';
import {useMediaQuery} from '@mantine/hooks';
import {IconDeviceDesktop,IconBrandGoogle,IconRocket,IconUsers,IconPlus,IconListCheck,IconMessages,IconBell,IconSearch,IconCube} from '@tabler/icons-react';
import {Api,ApiError} from './api';
import type {Auth,Task,Transport} from './api';
import {Workspace} from './workspace';
import {TabRoom} from './tab-room';
import {LayoutLayers} from './LayoutLayers';
import type {ApiKind} from './api';
import {LocalSettings,ModelChooser} from './LocalSettings';
import {ChatSettings} from './ChatSettings';
import {CodexSettings} from './CodexSettings';
import {HistoryPanel} from './HistoryPanel';
import {ModerationPanel} from './ModerationPanel';
import {TaskPanel} from './TaskPanel';
import {AttentionPanel,ApprovalReview} from './AttentionPanel';
import {attentionItems,approvalRoute} from './attention';
import shipDeck from './assets/ship-deck-v1.png';
import {CrewCards} from './CrewCards';
import {useKeyboardFrame} from './useKeyboardFrame';
import {Composer} from './Composer';
import {roomCrew,assignmentPlan} from './crew';
import {Welcome,NewRoomDialog} from './Welcome';
import {TeamPanel} from './TeamPanel';
import {AgentProfile} from './AgentProfile';
import {Participants} from './Participants';
import {RoomList,type RoomTrail} from './RoomList';
import {fullName,tagsFor} from './identity';
import {Timeline} from './ConversationFeed';
import {available} from './placement';
import {roomStart} from './room-start';
import {Workroom3D} from './world3d/Workroom3D';
import './live.css';
import './typography.css';

const mainSize='var(--text-main)',subSize='var(--text-sub)';
const theme=createTheme({fontSizes:{xs:subSize,sm:mainSize,md:mainSize,lg:mainSize,xl:mainSize},
  headings:{fontWeight:'500',sizes:{h1:{fontSize:mainSize},h2:{fontSize:mainSize},h3:{fontSize:mainSize}}},primaryColor:'teal',autoContrast:true,defaultRadius:'md',
  fontFamily:'"Noto Sans KR", "Noto Sans", sans-serif',fontFamilyMonospace:'"Intel One Mono", "Noto Sans KR", monospace',
  colors:{dark:['#e5edf2','#c7d4df','#a4b5c4','#71899d','#40566c','#293d50','#1b2d3f','#142334','#0e1a29','#09131f']},primaryShade:4});
const errorText=(e:unknown)=>e instanceof Error?e.message:'요청 처리에 실패했습니다.';
const transport=(owner:string)=>{const api=new Api();api.owner=owner;return api;};

type PreviewTools=React.ComponentType<{actions:Record<string,()=>void>;model:Workspace}>;
export function LiveApp({makeTransport=transport,demo=false,previewTools}:{previewTools?:PreviewTools;demo?:boolean;makeTransport?:(owner:string)=>Transport}){
  const [,render]=useState(0);const [auth,setAuth]=useState<Auth|null>(null);const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);const [config,setConfig]=useState('');
  const publicApi=useRef(makeTransport('')).current;
  const sessions=useRef(new Map<string,Workspace>());
  // A status poll started before login or cancellation must not restore an older phase.
  const authVersion=useRef(0);
  const changingAuth=useRef(false);
  const refresh=async()=>{
    const ticket=++authVersion.current;
    try{
      const next=await publicApi.request<Auth>('GET','/api/auth/status');
      if(ticket===authVersion.current){setAuth(next);setError('');}
    }catch(e){if(ticket===authVersion.current)setError(errorText(e));}
  };
  useEffect(()=>{
    document.documentElement.dataset.style='ship';
    let disposed=false,timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      if(!changingAuth.current)await refresh();
      if(!disposed)timer=setTimeout(poll,5000);
    };
    void poll();return()=>{disposed=true;++authVersion.current;clearTimeout(timer);};
  },[publicApi]);
  const action=async(fn:()=>Promise<unknown>)=>{
    if(changingAuth.current)return;
    changingAuth.current=true;++authVersion.current;setBusy(true);
    try{await fn();await refresh();}
    catch(e){setError(errorText(e));}
    finally{changingAuth.current=false;setBusy(false);}
  };
  const waiting=auth?.google.phase==='waiting';
  const verifying=auth?.google.phase==='verifying';
  let workspace:Workspace|undefined;
  if(auth?.authenticated&&auth.me){
    workspace=sessions.current.get(auth.me.id);
    if(!workspace){workspace=new Workspace(makeTransport(auth.me.id),auth.me.id,()=>render(v=>v+1),demo?undefined:new TabRoom(auth.me.id));sessions.current.set(auth.me.id,workspace);}
  }
  return <MantineProvider theme={theme} forceColorScheme="dark">
    {workspace?<LiveWorkspace previewTools={previewTools} demo={demo} key={workspace.owner} model={workspace} accountName={auth!.me!.name}
      onExpired={()=>{setAuth(null);void refresh();}}
      onLogout={()=>action(async()=>{
        await workspace.logout();sessions.current.delete(workspace.owner);setAuth(null);
      })}/>:<main className="live-login">
      <section className="login-panel">
        <div className="login-art" style={{backgroundImage:`url("${shipDeck}")`}} aria-hidden="true"/>
        <Stack gap={12} className="login-body">
        <Title order={1}><IconRocket size={19} aria-hidden/>Dorka
          <span>{demo?'체험판 · 실제 모델 실행 없음':'에이전트 계정은 별도 연결'}</span>
        </Title>
        {!demo&&auth?.google.configured&&<div className="login-handoff" role="status">
          <IconDeviceDesktop size={16} aria-hidden/>
          <span>{waiting?'5분 안에 PC 브라우저에서 Google 계정을 선택하세요.':verifying?'Google 계정을 확인하고 있습니다.':'Dorka가 실행 중인 PC에서 Google 로그인을 승인하세요.'}</span>
        </div>}
      {error&&<Alert color="red">{error}</Alert>}
      {!auth&&!error?<Text role="status">연결 확인 중…</Text>:!auth?<Button loading={busy} onClick={()=>void refresh()}>연결 다시 확인</Button>:<>
        {auth.google.configured?<Button className="login-primary" leftSection={!demo&&<IconBrandGoogle size={20}/>} loading={busy} disabled={waiting||verifying} onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/start'))}>{demo?'체험 시작':verifying?'계정 확인 중…':waiting?'PC에서 승인 대기 중':'Google로 로그인'}</Button>:<><Text size="sm">이 호스트에 Dorka Google 로그인을 설정하세요.</Text><TextInput label="OAuth 클라이언트 파일 경로" value={config} onChange={e=>setConfig(e.currentTarget.value)}/><Button loading={busy} disabled={!config.trim()} onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/configure',{path:config.trim()}))}>로그인 설정</Button></>}
        {waiting&&<Button disabled={busy} variant="subtle" onClick={()=>action(()=>publicApi.request('POST','/api/auth/google/cancel'))}>로그인 취소</Button>}
        {auth.google.message&&!waiting&&!verifying&&<Text size="sm">{auth.google.message}</Text>}
      </>}
    </Stack></section></main>}
    {workspace&&error&&<div className="live-connection-error" role="status">{error}</div>}
  </MantineProvider>;
}

function LiveWorkspace({model,accountName,onLogout,onExpired,demo,previewTools:Tools}:{previewTools?:PreviewTools;demo:boolean;model:Workspace;accountName:string;onLogout:()=>void;onExpired:()=>void}){
  useKeyboardFrame();
  const mobile=useMediaQuery('(max-width: 47.99em)');
  const showRail=useMediaQuery('(min-width:80em)');
  const [groupBy,setGroupBy]=useState<'state'|'role'>('state');
  const picker=useRef<HTMLButtonElement>(null);
  const [approvalPick,setApprovalPick]=useState('');
  const [attentionOpen,setAttentionOpen]=useState(false);
  const [flowId,setFlowId]=useState('');
  const finderTrigger=useRef<HTMLButtonElement>(null);
  const libraryTrigger=useRef<HTMLButtonElement>(null);
  const mobileChats=useRef<HTMLButtonElement>(null);
  const libraryOrigin=useRef<HTMLElement|null>(null);
  const [searchRoom,setSearchRoom]=useState('');
  const [tasksOpen,setTasksOpen]=useState(false);
  const [approvalId,setApprovalId]=useState('');const [archiveFilter,setArchiveFilter]=useState('');
  const [historyOpen,setHistoryOpen]=useState(false);const [historyReference,setHistoryReference]=useState('');
  const [,render]=useState(0);const [error,setError]=useState('');
  const connectDraft=useRef<Workspace['draft']>(undefined);
  const [models,setModels]=useState<'choose'|ApiKind|''>('');
  const [chat,setChat]=useState<'claude'|'orca'|''>('');
  const [codexOpen,setCodexOpen]=useState(false);const [menu,setMenu]=useState(false);const [rail,setRail]=useState(false);const [newRoom,setNewRoom]=useState(false);const [startImport,setStartImport]=useState(false);
  const [selectedTask,setSelectedTask]=useState<Pick<Task,'id'>|null>(null);const [agentSelection,setSelectedAgent]=useState<ProfileOrigin|null>(null);
  const [team,setTeam]=useState(false);
  const [stageOpen,setStageOpen]=useState(false);
  const [teamQuery,setTeamQuery]=useState('');
  const composer=useRef<HTMLTextAreaElement>(null);const saveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const fail=(e:unknown)=>{setError(errorText(e));if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))onExpired();};
  const run=async(fn:()=>Promise<unknown>)=>{try{await fn();setError('');}catch(e){fail(e);}finally{render(v=>v+1);}};
  const [loadError,setLoadError]=useState('');
  const loadWorkspace=async(active=()=>true,retry=false)=>{
    try{
      await model.refresh();
      if(!active())return;
      await model.openInitial(retry);
      if(active())setLoadError('');
    }catch(e){
      if(!active())return;
      if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))onExpired();
      else setLoadError(errorText(e));
    }
  };
  useEffect(()=>{let disposed=false;let timer:ReturnType<typeof setTimeout>;model.notify=()=>{if(!disposed)render(v=>v+1);};
    const poll=async()=>{await loadWorkspace(()=>!disposed);if(!disposed)timer=setTimeout(poll,3000);};
    void poll();return()=>{disposed=true;clearTimeout(timer);clearTimeout(saveTimer.current);model.notify=()=>{};};
  },[model]);
  useEffect(()=>{setRail(false);back.current=null;restoreTrigger.current=false;setSearchRoom('');setStageOpen(false);setTeam(false);setTeamQuery('');setSelectedAgent(null);setApprovalId('');setFlowId('');setApprovalPick('');setAttentionOpen(false);setSelectedTask(null);setTasksOpen(false);setArchiveFilter('');},[model.selected]);
  useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(model.creating||[...model.peers.values()].some(d=>d.dirty)||[...model.credits.values()].some(c=>c.dirty)||[...model.goalEntries.values()].some(g=>g.dirty)||[...model.corrections.values()].some(c=>c.changed&&!c.sent)||[...model.drafts.values()].some(d=>d.dirty)||model.submissions.size||[...model.placements.values()].some(p=>p.pending)){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[model]);
  useEffect(()=>{if(!mobile&&model.state?.rooms.length)setMenu(false);},[mobile,model.state?.rooms.length]);
  useEffect(()=>{if(showRail)setRail(false);},[showRail]);
  const draft=model.draft;const room=model.room;const agents=room?.members.filter(m=>m.kind==='agent').map(m=>m.profile)??[];
  const crew=room?roomCrew(room,model.owner):[];
  const selectedApproval=room?.approvals.find(a=>a.id===approvalId);
  const selectedCrew=agentSelection?.room===room?.room.id?crew.find(a=>a.id===agentSelection?.id):undefined;
  const planFor=(id:string)=>assignmentPlan(id,crew,draft?.content,model.submissions.has(model.selected),!!draft?.conflict);
  const railContent=useRef<HTMLDivElement>(null);
  const back=useRef<ProfileOrigin|null>(null);
  const restoreTrigger=useRef(false);
  const openProfile=(id:string,fromList=false)=>{
    if(!room)return;
    back.current=null;
    setSelectedAgent(profileOrigin(room.room.id,id,fromList?railContent.current:null));
    setRail(false);
  };
  const closeProfile=()=>{
    if(!agentSelection)return;
    back.current=agentSelection;
    setSelectedAgent(null);
    if(agentSelection.list&&!showRail)setRail(true);
  };
  useEffect(()=>{
    if(agentSelection?.room===room?.room.id&&agentSelection&&!selectedCrew)closeProfile();
  },[agentSelection,selectedCrew,room?.room.id]);
  const focusOrigin=()=>{
    const origin=back.current;
    if(!origin||origin.room!==model.selected||agentSelection)return;
    if(origin.list){
      if(!railContent.current||!showRail&&!rail)return;
      returnToList(railContent.current,origin);
    }else returnToChip(origin.id);
    back.current=null;
  };
  useEffect(()=>{
    if(!back.current||agentSelection||back.current.list&&!showRail)return;
    const frame=requestAnimationFrame(focusOrigin);
    return ()=>cancelAnimationFrame(frame);
  },[agentSelection,showRail,model.selected]);
  const edit=(change:Parameters<NonNullable<typeof draft>['edit']>[0])=>{if(!draft?.loaded)return;draft.edit(change);clearTimeout(saveTimer.current);saveTimer.current=setTimeout(()=>void run(()=>draft.flush()),500);};
  const pickWorker=()=>picker.current?.click();
  const selectRoom=(id:string)=>run(async()=>{
    if(await model.selectRoom(id)){setLoadError('');setMenu(false);setSelectedAgent(null);setSelectedTask(null);}
    else if(model.draft?.dirty)setMenu(false);
  });
  const issues=room?attentionItems(room):[];
  const knownIssues=model.state?.rooms.find(r=>r.id===model.selected)?.activity?.attention??0;
  const attentionCount=Math.max(issues.length,knownIssues);
  const showAttention=()=>{setApprovalPick('');setRail(false);setError('');setAttentionOpen(true);};
  const openReview=(id:string)=>{
    const route=room&&approvalRoute(room,id);
    if(!route)return false;
    setError('');setApprovalPick(route.pick);
    if(route.pick)setAttentionOpen(true);
    else setApprovalId(route.id);
    return true;
  };
  const assignAgent=(id:string,confirmed=false,fromList=false)=>{
    if(!room||model.selected!==room.room.id||!draft?.loaded||!model.room||model.draft!==draft)return;
    // Deployment can finish before the next React render. Use the refreshed room.
    const plan=assignmentPlan(id,roomCrew(model.room,model.owner),draft.content,model.submissions.has(model.selected),draft.conflict);
    if(plan.reason||((plan.change||plan.release)&&!confirmed)){if(!confirmed)openProfile(id,fromList);return;}
    setSelectedAgent(null);setRail(false);edit({mode:true,recipient:id,...(plan.release?{[plan.release]:''}:{})});
    requestAnimationFrame(()=>{if(model.draft===draft)composer.current?.focus();});
  };
  const agentAction=(id:string)=>{
    const agent=crew.find(a=>a.id===id);
    if(!agent)return;
    const current=room?.tasks.find(t=>t.id===agent.taskId&&t.agent_id===id);
    if(!current){assignAgent(id,false,true);return;}
    const issue=issues.find(i=>i.task.id===current.id);
    if(issue&&issues.filter(i=>i.task.agent_id===id).length>1){openProfile(id,true);return;}
    setRail(false);
    if(issue?.approvals.length)openReview(issue.approvals[0].id);
    else if(issue?.holds.length)setFlowId(issue.holds[0].id);
    else setSelectedTask(current);
  };
  const canPlace=room?.room.owner_id===model.owner;
  const start=room&&!room.messages.length&&!room.tasks.length?roomStart({
    draft:draft?.loaded?draft.content:undefined,crew,canPlace:!!canPlace,demo:!!demo,
    hasCandidates:!crew.length&&!!available(model.state?.agents??[],room,model.owner).length,
    interrupted:!!draft?.conflict||!!draft?.error||model.submissions.has(model.selected)
  }):null;
  const listTrigger=useRef<HTMLElement|null>(null);
  const closeList=()=>{
    back.current=null;
    restoreTrigger.current=true;
    setRail(false);
  };
  const focusTrigger=()=>{
    if(!restoreTrigger.current)return;
    restoreTrigger.current=false;
    if(listTrigger.current?.offsetWidth)listTrigger.current.focus({preventScroll:true});
    else {
      const fallback=document.querySelector<HTMLElement>('.show-crew,.agent-rail-trigger');
      if(fallback?.offsetWidth)fallback.focus({preventScroll:true});
      else returnToChip('');
    }
  };
  const showPeople=()=>{
    if(!showRail){
      listTrigger.current=document.activeElement instanceof HTMLButtonElement?document.activeElement:null;
      restoreTrigger.current=false;
      setRail(true);
      return;
    }
    const first=railContent.current?.querySelector<HTMLElement>('.roster-search input, .crew-open');
    first?.focus();first?.scrollIntoView({block:'nearest'});
  };
  const agentRail=<div ref={railContent} className="agent-rail-content" tabIndex={-1} role="region" aria-label="이 대화의 에이전트"><header className="agent-rail-heading"><Text fw={600} size="sm">이 대화의 에이전트</Text><Badge size="sm" color="gray">{agents.length}명</Badge></header>
    {agents.length===0&&<Text size="sm" c="dimmed">이 작업실에 배치된 에이전트가 없습니다.</Text>}
    {room&&<CrewCards key={room.room.id} resume={back.current?.list&&back.current.room===room.room.id?{id:back.current.id,query:back.current.list.query}:undefined} groupBy={groupBy} onGroup={setGroupBy} onAdd={canPlace?()=>{setRail(false);setTeam(true);}:undefined} agents={crew} onSelect={id=>openProfile(id,true)} onAttention={agentAction} onAction={agentAction}/>}<Text className="agent-rail-footnote" size="xs" c="dimmed">{demo?'샘플 작업 · 실제 모델 호출 없음':'작업실 상태 · 3초마다 갱신'}</Text></div>;
  const first=!room&&!model.state?.rooms.length;
  const standalone=first||(!room&&!!model.creating);
  const accountDrawer=mobile||standalone;
  const create=()=>{setMenu(false);setNewRoom(true);};
  const rememberLibraryOrigin=()=>{
    libraryOrigin.current=document.activeElement instanceof HTMLButtonElement?document.activeElement:null;
  };
  const closeHistory=()=>{
    setHistoryOpen(false);
    const origin=libraryOrigin.current;
    libraryOrigin.current=null;
    requestAnimationFrame(()=>{
      const target=[origin,libraryTrigger.current,mobileChats.current,finderTrigger.current].find(el=>el?.isConnected&&el.offsetWidth&&!el.closest('[aria-hidden=true]'));
      target?.focus({preventScroll:true});
    });
  };
  const openHistory=(scan=false)=>{rememberLibraryOrigin();setMenu(false);setHistoryReference('');setStartImport(scan);setHistoryOpen(true);};
  const [trail]=useState<RoomTrail>(()=>({query:''}));
  const rooms=model.state?.rooms??[];
  const tags=React.useMemo(()=>tagsFor(rooms),[rooms]);
  const title=room?fullName({...room.room,tag:tags.get(room.room.id)}):'';
  const blocking=!!(searchRoom||approvalId||flowId||newRoom||team||rail||models||chat||codexOpen||tasksOpen||selectedTask||attentionOpen||historyOpen||agentSelection||stageOpen);
  const previousMobile=useRef(mobile);
  React.useLayoutEffect(()=>{
    const folded=previousMobile.current===false&&mobile;
    previousMobile.current=mobile;
    if(blocking||standalone){trail.focus=undefined;return;}
    if(folded&&trail.focus&&!model.busy)setMenu(true);
  },[mobile,blocking,standalone,trail,model]);
  const navigation=<>
    {!standalone&&<Stack className="nav-tools" gap={4}>
      <Button leftSection={<IconPlus size={18}/>} variant="light" onClick={create}>{model.creating?'생성 결과 확인':'새 작업실'}</Button>
      <Button ref={libraryTrigger} aria-label="프로젝트·대화 찾기" leftSection={<IconSearch size={18}/>} variant="subtle" color="gray" onClick={()=>openHistory()}>프로젝트·대화<span className="nav-qualifier">&nbsp;찾기</span></Button>
      {!mobile&&<Button aria-label="작업 기록 · 결과" leftSection={<IconListCheck size={18}/>} variant="subtle" color="gray" disabled={!model.selected} onClick={()=>setTasksOpen(true)}>작업 기록<span className="nav-qualifier">&nbsp;· 결과</span></Button>}
    </Stack>}
    {!standalone&&<RoomList trail={trail} rooms={rooms.map(r=>r.id===room?.room.id?{...r,participants:agents}:r)}
      tags={tags} enabled={!blocking&&(!mobile||menu)} active={model.selected} busy={model.busy} onOpen={selectRoom}/>}
    <div className="nav-footer"><Group justify="space-between" wrap="nowrap"><Text size="sm" truncate>{accountName}</Text>{mobile&&<LayoutLayers/>}</Group>
      <Group gap={4}>{(!room||agents.length>0||room.tasks.length>0||room.messages.length>0||!canPlace)&&<Button variant="subtle" color="gray" onClick={()=>{setMenu(false);setModels('choose');}}>계정·대화 연결</Button>}<Button variant="subtle" color="gray" onClick={onLogout}>로그아웃</Button></Group>
    </div></>;
  return <><AppShell className="dorka ship live" header={{height:'max(36px, 1.5rem)'}} navbar={{width:'var(--shell-sidebar)',breakpoint:'sm',collapsed:{mobile:true,desktop:standalone}}} aside={{width:'var(--shell-rail)',breakpoint:1280,collapsed:{mobile:true,desktop:!room}}} padding={0} transitionDuration={0}>
    <AppShell.Header><Group h="100%" px={16} wrap="nowrap">
      {demo&&Tools&&<Tools model={model} actions={{
        ...(accountDrawer?{rooms:()=>setMenu(true)}:{}),create,history:()=>openHistory(),
        models:()=>setModels('choose'),...(room?{compose:()=>composer.current?.focus(),people:showPeople,
          team:()=>setTeam(true),tasks:()=>setTasksOpen(true),alerts:showAttention,search:()=>setSearchRoom(room.room.id)}:{})
      }}/>}
      <Text className="header-brand" fw={500}><IconRocket size={18}/>Dorka</Text>
      {room?<button type="button" ref={finderTrigger} className="header-title" aria-label={title+' 메시지 검색'} aria-haspopup="dialog"
        title={title+' 메시지 검색'} onClick={()=>setSearchRoom(room.room.id)}>
        <span>{room.room.name}</span>{tags.has(room.room.id)&&<em className="library-tag">#{tags.get(room.room.id)}</em>}<IconSearch size={14} aria-hidden/>
      </button>:<Text className="header-title" truncate>{mobile?'Dorka':''}</Text>}
      {demo&&<PreviewGuide model={model}/>}
      {accountDrawer&&!room&&(!model.chooseRoom||standalone)&&<Button variant="subtle" onClick={()=>setMenu(true)}>{standalone?'내 계정':'대화 목록'}</Button>}
      {!mobile&&<><LayoutLayers/>{room&&<ActionIcon variant="subtle" aria-label="작업실 보기" title="작업실 보기" onClick={()=>setStageOpen(true)}><IconCube size={18}/></ActionIcon>}{room&&<ActionIcon className="agent-rail-trigger" variant="subtle" aria-label="에이전트 상태" onClick={showPeople}><IconUsers size={18}/></ActionIcon>}</>}
      {attentionCount>0&&<button className="attention-trigger" aria-label={'확인 필요 '+attentionCount} onClick={showAttention}><IconBell size={15}/><span>확인 필요</span>{attentionCount}</button>}
    </Group></AppShell.Header>
    {!accountDrawer&&<AppShell.Navbar>{navigation}</AppShell.Navbar>}
    {room&&showRail&&<AppShell.Aside className="agent-rail"><ScrollArea h="100%">{agentRail}</ScrollArea></AppShell.Aside>}
    <AppShell.Main><section className="conversation" aria-label="대화">{room&&(agents.length>0||room.tasks.length>0||room.messages.length>0)&&<Participants recipient={draft?.content.recipient} onAll={showPeople} agents={crew} onSelect={openProfile} onManage={canPlace?()=>setTeam(true):undefined}/>}<Timeline room={room} model={model} earlier={()=>void run(()=>model.loadEarlier())}
      onRequest={()=>requestAnimationFrame(()=>{if(model.draft===draft)composer.current?.focus();})}
      onOpen={setSelectedTask} onApproval={openReview} onProblem={setFlowId}>
      {room&&(error||loadError)&&<Alert color="red" title="확인이 필요합니다">{error||loadError}</Alert>}
      {!room&&<Welcome model={model} error={loadError||error||model.restoreError} retry={()=>{setLoadError('');setError('');void loadWorkspace(undefined,true);}}
        choose={mobile?()=>setMenu(true):undefined} onCreate={create} onImport={()=>openHistory(true)}/>}
      {start&&<div className="room-start">
        {start.setup&&<IconUsers size={20} aria-hidden/>}
        {start.title&&<Text fw={500}>{start.title}</Text>}
        {start.setup&&<div className="start-actions">
          {(start.setup==='connect'?['connect','place']:['place','connect']).map(action=>
            <Button key={action} variant={action===start.setup?'filled':'light'}
              onClick={action==='connect'?()=>setModels('choose'):()=>setTeam(true)}>
              {action==='connect'?'계정·대화 연결':'작업자 배치'}
            </Button>)}
        </div>}
        {start.action&&<Button onClick={()=>start.agent?assignAgent(start.agent):pickWorker()}>{start.action}</Button>}
      </div>}
    </Timeline>
    {draft?.loaded&&<Composer demo={demo} roomTitle={title} key={draft.room} input={composer} picker={picker} draft={draft} model={model} crew={crew} mobile={!!mobile}
      showResult={id=>setSelectedTask({id})} edit={edit} onExpired={onExpired} connect={()=>{connectDraft.current=draft;setModels('choose');}} showTeam={q=>{setTeamQuery(q??'');setTeam(true);}} showHistory={id=>{rememberLibraryOrigin();setStartImport(false);setHistoryReference(id);setHistoryOpen(true);}}/>}
    {mobile&&room&&<nav className="mobile-dock" aria-label="작업실 메뉴">
      <button ref={mobileChats} onClick={()=>setMenu(true)}><IconMessages size={15}/>대화</button>
      <button disabled={!model.selected} onClick={()=>setTasksOpen(true)}><IconListCheck size={15}/>작업 기록</button>
      <button className="show-crew" disabled={!room} onClick={showPeople}><IconUsers size={15}/>에이전트</button>
      <button onClick={()=>setStageOpen(true)}><IconCube size={15}/>작업실</button>
    </nav>}
    </section></AppShell.Main>
  </AppShell>
  {standalone?<Modal opened={menu} size={328} centered onClose={()=>setMenu(false)} title="내 계정"
    closeButtonProps={{'aria-label':'내 계정 닫기'}}>{navigation}</Modal>:
    mobile&&<Drawer opened={menu} onClose={()=>{trail.focus=undefined;setMenu(false);}} title="대화 목록" closeButtonProps={{'aria-label':'대화 목록 닫기'}} position="left" size="min(360px, 94vw)" classNames={{body:'mobile-chats'}}>{navigation}</Drawer>}
  {room&&room.room.id===searchRoom&&<MessageFinder key={searchRoom} room={searchRoom} name={title}
    owner={model.owner} api={model.api} onExpired={onExpired} close={()=>{setSearchRoom('');
      requestAnimationFrame(()=>{if(model.selected===searchRoom)finderTrigger.current?.focus({preventScroll:true});});}}/>}
  {room&&<AttentionPanel room={room} pick={approvalPick} items={issues} opened={attentionOpen} extra={attentionCount-issues.length}
    reviewing={!!approvalId||!!flowId} onClose={()=>setAttentionOpen(false)}
    onTask={task=>{setAttentionOpen(false);setSelectedTask(task);}}
    onApproval={setApprovalId} onFlow={setFlowId}
    onArchive={()=>{setAttentionOpen(false);setArchiveFilter('attention');setTasksOpen(true);}}/>}
  {room&&flowId&&<ModerationPanel key={flowId} id={flowId} room={room} model={model} onClose={()=>setFlowId('')}
    onTask={task=>{setFlowId('');setAttentionOpen(false);setSelectedAgent(null);setSelectedTask(task);}}/>}
  <ModelChooser model={model} opened={models==='choose'} onClose={()=>{setModels('');if(connectDraft.current===draft)picker.current?.focus();connectDraft.current=undefined;}}
    onChat={service=>{connectDraft.current=undefined;setModels('');setChat(service);}} onCodex={()=>{connectDraft.current=undefined;setModels('');setCodexOpen(true);}} onLocal={kind=>setModels(kind)}/>
  {models&&models!=='choose'&&<LocalSettings key={models} kind={models} demo={demo} model={model} onClose={()=>{setModels('');connectDraft.current=undefined;}} onPlaced={id=>{
    setModels('');const origin=connectDraft.current;connectDraft.current=undefined;
    if(origin&&origin===draft)assignAgent(id);else openProfile(id);
  }}/>}
  {(['claude','orca'] as const).map(service=><ChatSettings key={service} model={model} service={service} demo={demo}
    opened={chat===service} onClose={()=>setChat('')} onRequest={()=>requestAnimationFrame(()=>composer.current?.focus())}/>)}
  <CodexSettings demo={demo} model={model} opened={codexOpen} onClose={()=>setCodexOpen(false)} onRequest={()=>requestAnimationFrame(()=>composer.current?.focus())}/>
  <HistoryPanel model={model} opened={historyOpen} startImport={startImport} onNewRoom={first?()=>{setHistoryOpen(false);create();}:undefined} reference={historyReference} onClose={closeHistory} onRequest={()=>requestAnimationFrame(()=>composer.current?.focus())}/>
  <NewRoomDialog model={model} opened={newRoom} onClose={()=>setNewRoom(false)} onExpired={onExpired}/>
  {team&&room&&model.selected===room.room.id&&<TeamPanel initialQuery={teamQuery} key={'team:'+room.room.id} model={model} room={room} onExpired={onExpired}
    onPlaced={id=>{setTeam(false);setTeamQuery('');openProfile(id);}} onClose={()=>{setTeam(false);setTeamQuery('');}}/>}
  {room&&<Workroom3D room={room} opened={stageOpen} mobile={!!mobile} onClose={()=>setStageOpen(false)} onSelect={id=>{setStageOpen(false);openProfile(id);}}/>}
  {!showRail&&<Drawer opened={rail} onEnterTransitionEnd={focusOrigin} onExitTransitionEnd={focusTrigger} returnFocus={false} onClose={closeList} title="에이전트 상태" position="right" size={360} className="agent-rail-drawer">{agentRail}</Drawer>}
  {room&&selectedCrew&&<AgentProfile model={model} demo={demo} key={selectedCrew.id} room={room} agent={selectedCrew} plan={planFor(selectedCrew.id)}
    onClose={closeProfile} onAssign={()=>assignAgent(selectedCrew.id,true)}
    onReview={id=>{if(openReview(id))setSelectedAgent(null);}} onTask={task=>{setSelectedAgent(null);setSelectedTask(task);}} onFlow={id=>{setSelectedAgent(null);setFlowId(id);}}/>}
  <TaskPanel model={model} onRequest={()=>{setTasksOpen(false);setSelectedTask(null);setArchiveFilter('');requestAnimationFrame(()=>composer.current?.focus());}} key={'tasks:'+model.selected} live={room} initialFilter={archiveFilter} reviewing={attentionOpen||!!approvalId||!!flowId} onApproval={openReview} onProblem={setFlowId} api={model.api} owner={model.owner} room={model.selected} opened={tasksOpen||!!selectedTask} initial={selectedTask} onClose={()=>{setTasksOpen(false);setArchiveFilter('');setSelectedTask(null);}} onUpdated={()=>model.refresh()}/>
  {room&&approvalId&&<ApprovalReview key={approvalId} id={approvalId} onTask={task=>{setApprovalId('');setAttentionOpen(false);setSelectedTask(task);}} model={model} room={room} approval={selectedApproval}
    mobile={!!mobile} demo={demo} onClose={()=>setApprovalId(current=>current===approvalId?'':current)}/>}
  </>;
}
