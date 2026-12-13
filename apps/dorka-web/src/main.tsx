import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell, ActionIcon, Alert, Avatar, Badge, Box, Burger, Button, Checkbox,
  Divider, Drawer, Group, MantineProvider, Menu, Modal, NavLink, ScrollArea, SegmentedControl,
  Select, Stack, Text, Textarea, TextInput, ThemeIcon, Title, Tooltip, createTheme } from '@mantine/core';
import { useDisclosure, useLocalStorage } from '@mantine/hooks';
import { IconArrowUp, IconCheck, IconChevronDown, IconChevronRight, IconFolder, IconHistory,
  IconMessage, IconPlus, IconSearch, IconSettings, IconSparkles, IconUsers, IconX } from '@tabler/icons-react';
import '@mantine/core/styles.css';
import './style.css';
import './fonts.css';
import './layout.css';
import {AgentRail,agentSummaries} from './AgentRail';
import {LiveApp} from './LiveApp';
import shipDeck from './assets/ship-deck-v1.png';
import {characterImage} from './characters';
const sora=characterImage('sora'),ari=characterImage('ari');
import {layout} from './layout';
import {LayoutLayers} from './LayoutLayers';
import './settings.css';
import {ConnectionSettings} from './ConnectionSettings';

type Style = 't3' | 'mantine' | 'ship';
type Chat = { id: string; project: string; title: string; history?: boolean; provider?: string };
type Message = { author: string; role: 'user' | 'agent'; text: string; status?: string };
const initialChats: Chat[] = [
  {id:'dorka-main',project:'Dorka',title:'프로젝트 가져오기 개선'},
  {id:'dorka-history',project:'Dorka',title:'연결 온보딩 검토',history:true,provider:'Codex'},
  {id:'studio-main',project:'Studio',title:'새 작업 요청'},
  {id:'studio-history',project:'Studio',title:'캐릭터 상태 표현',history:true,provider:'Claude'},
];
const initialMessages: Record<string, Message[]> = {
  'dorka-main': [
    {author:'나',role:'user',text:'기존 프로젝트와 대화를 가져오는 흐름을 검토해줘. 처음 들어온 사람도 다음 행동을 쉽게 찾을 수 있게 하고 싶어.'},
    {author:'소라',role:'agent',status:'구현 담당 · 검토 완료',text:'프로젝트를 고른 뒤 대화를 읽고, 그 맥락으로 새 요청을 작성하는 흐름이 필요합니다.\n\n왼쪽 탐색은 계속 유지하고, 중앙에서 선택한 대화를 확인하도록 정리했습니다. 원본 기록은 수정하지 않습니다.'},
    {author:'아리',role:'agent',status:'검토 담당',text:'가져온 기록과 실제 실행 중인 대화를 구분해야 합니다.\n기존 기록에는 “읽기 전용”을 표시하고, 작성하던 초안이 있으면 먼저 보존하는 것이 좋겠습니다.'},
  ],
  'dorka-history': [{author:'나',role:'user',text:'계정 연결 후 바로 첫 작업을 시작하고 싶어.'},
    {author:'Codex',role:'agent',text:'계정 준비 상태를 먼저 확인하고, 프로젝트 선택과 작업자 배치를 이어서 안내합니다. 이 기록은 디자인 비교용 샘플입니다.'}],
  'studio-main': [],
  'studio-history': [{author:'나',role:'user',text:'이동, 작업, 검색, 전달 상태를 구별해줘.'},
    {author:'Claude',role:'agent',text:'캐릭터 위 상태 칩과 대화의 작업 상태를 같은 이름으로 표시하면 쉽게 이해할 수 있습니다.'}],
};

function App() {
  const requestedStyle = new URLSearchParams(location.search).get('style');
  const initialStyle: Style = requestedStyle==='t3'||requestedStyle==='mantine' ? requestedStyle : 'ship';
  const [style,setStyle] = useState<Style>(initialStyle);
  const [mobile,{toggle:toggleMobile,close:closeMobile}] = useDisclosure(false);
  const [chats,setChats] = useLocalStorage<Chat[]>({key:'dorka-design-chats-v1',defaultValue:initialChats});
  const [drafts,setDrafts] = useLocalStorage<Record<string,string>>({key:'dorka-design-drafts-v1',defaultValue:{}});
  const [messages,setMessages] = useLocalStorage<Record<string,Message[]>>({key:'dorka-design-messages-v1',defaultValue:initialMessages});
  const [active,setActive] = useState('dorka-main');
  const [expanded,setExpanded] = useState<string[]>(['Dorka','Studio']);
  const [dialog,setDialog] = useState<'setup'|'search'|'new'|'settings'|null>(null);
  const [query,setQuery] = useState('');
  const [newName,setNewName] = useState('');
  const [notice,setNotice] = useState('');
  const [attention,setAttention] = useState(false);
  const [railOpen,setRailOpen] = useState(false);
  const [hold,setHold] = useState(true);
  const [context,setContext] = useLocalStorage<Record<string,string>>({key:'dorka-design-context-v1',defaultValue:{}});
  const [worker,setWorker] = useState<string|null>('소라 · Codex');
  const [mode,setMode] = useState<string|null>('작업 요청');
  const [connected,setConnected] = useState(true);
  const [found,setFound] = useState(false);
  const [selected,setSelected] = useState<string[]>([]);
  const [showOptions,setShowOptions] = useState(false);
  const [deckOpen,setDeckOpen] = useState(false);
  const [crew,setCrew] = useState<'소라'|'아리'|null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const chat = chats.find(c=>c.id===active) ?? initialChats[0];
  const projectNames = [...new Set(chats.map(c=>c.project))];
  const draft = drafts[active] ?? '';
  const feed = messages[active] ?? [];
  const theme = createTheme({primaryColor:style==='ship'?'teal':'blue',defaultRadius:'md',autoContrast:style==='ship',
    fontFamily:'"Noto Sans KR", "Noto Sans", sans-serif',
    fontFamilyMonospace:'"Intel One Mono", "Noto Sans KR", monospace',
    ...(style==='ship'?{spacing:{xs:'8px',sm:'16px',md:'16px',lg:'24px',xl:'32px'},
      lineHeights:{xs:'16px',sm:'24px',md:'24px',lg:'32px',xl:'32px'},
      headings:{sizes:{h1:{fontSize:'32px',lineHeight:'40px'},h2:{fontSize:'24px',lineHeight:'32px'},h3:{fontSize:'24px',lineHeight:'32px'},h4:{fontSize:'16px',lineHeight:'24px'},h5:{fontSize:'16px',lineHeight:'24px'},h6:{fontSize:'16px',lineHeight:'24px'}}},
      radius:{xs:'8px',sm:'8px',md:'8px',lg:'16px',xl:'24px'}}:{}),
    ...(style==='ship'?{colors:{dark:['#e5edf2','#c7d4df','#a4b5c4','#71899d','#40566c','#293d50','#1b2d3f','#142334','#0e1a29','#09131f'] as const},primaryShade:4}:{}),
    ...(style==='t3'?{colors:{blue:['#eef3ff','#dee7ff','#c3d2ff','#9cb4ff','#7392f6','#4a70ed','#234de2','#2045cb','#1d3eb5','#19369d'] as const}}:{}),
  });
  function chooseStyle(value:string) {
    const next=value as Style; setStyle(next);
    const url=new URL(location.href);url.searchParams.set('style',next);history.replaceState(null,'',url);
  }
  function openChat(id:string) {setActive(id);closeMobile();setDialog(null);setNotice('');}
  function openDialog(next: typeof dialog) {closeMobile();setDialog(next);}
  function send() {
    if (!draft.trim() || composing.current) return;
    setMessages({...messages,[active]:[...feed,{author:'나',role:'user',text:draft},
      {author:'디자인 데모',role:'agent',status:'외부 실행 없음',text:'요청의 입력과 표시 동작을 확인했습니다. 실제 LLM 호출은 하지 않았습니다.'}]});
    setDrafts({...drafts,[active]:''});setContext({...context,[active]:''});setNotice('데모 요청을 기록했습니다. 실제 에이전트는 실행하지 않았습니다.');
  }
  function useContext() {
    let target=chats.find(c=>c.project===chat.project&&!c.history);
    if (!target) {
      target={id:`chat-${Date.now()}`,project:chat.project,title:`${chat.title}에서 이어가기`};
      setChats([...chats,target]);
    }
    if ((drafts[target.id]??'').trim()) {setNotice('대상 대화에 작성 중인 초안이 있습니다. 기존 초안을 보존했습니다.');return;}
    setContext({...context,[target.id]:`${chat.provider} · ${chat.title}`});
    setDrafts({...drafts,[target.id]:`이전 대화를 참고해서 다음 작업을 진행해줘.\n\n`});
    openChat(target.id);setTimeout(()=>composer.current?.focus(),0);
  }
  function importProjects() {
    const additions=selected.filter(p=>!projectNames.includes(p)).map((p,i)=>({id:`sample-${Date.now()}-${i}`,project:p,title:'가져온 대화',history:true,provider:'Codex'}));
    setChats([...chats,...additions]);setExpanded([...expanded,...selected]);
    setMessages({...messages,...Object.fromEntries(additions.map(c=>[c.id,[{author:'Codex',role:'agent',text:'가져온 대화의 샘플입니다. 이 기록을 참고해 새 작업 요청을 작성할 수 있습니다. 실제 파일을 읽거나 세션을 재개하지 않았습니다.'}]]))});
    setNotice(`샘플 프로젝트 ${selected.length}개를 목록에 반영했습니다. 로컬 파일은 읽지 않았습니다.`);setDialog(null);
  }
  useEffect(()=>{document.documentElement.dataset.style=style;},[style]);
  const agents=agentSummaries(active,hold,connected);
  const selectedAgent=agents.find(a=>a.name===crew);
  const agentRail=<AgentRail agents={agents} onSelect={name=>{setRailOpen(false);setCrew(name);}} onAttention={()=>{setRailOpen(false);setAttention(true);}} onConnect={()=>{setRailOpen(false);openDialog('settings');}}/>;
  const nav = <>
    {style==='t3'&&<div className="nav-brand">Dorka</div>}
    {style==='ship'&&<div className="ship-location"><span className="pixel-mark" aria-hidden="true"/><span>함선 작업실<Text size="xs" c="dimmed">대화로 함께 일하는 공간</Text></span></div>}
    <Stack gap={8} p="sm">
      <Button className="nav-action" variant="subtle" color="gray" justify="start" leftSection={<IconPlus size={16}/>} onClick={()=>{openDialog('new');setNewName('');}}>새 대화</Button>
      <Button className="nav-action" variant="subtle" color="gray" justify="start" leftSection={<IconSearch size={16}/>} onClick={()=>{openDialog('search');setQuery('');}}>프로젝트 · 대화 찾기</Button>
    </Stack>
    <ScrollArea className="nav-scroll" type="auto" px={style==='ship'?layout.gutter:'xs'}>
      <Text className="section-label" size="xs" c="dimmed" px="sm" mb="xs">프로젝트</Text>
      {projectNames.map(project=><div key={project} className="project-group">
        <NavLink component="button" className="project-row" label={project} leftSection={<IconFolder size={16}/>} rightSection={expanded.includes(project)?<IconChevronDown size={16}/>:<IconChevronRight size={16}/>}
          onClick={()=>setExpanded(expanded.includes(project)?expanded.filter(p=>p!==project):[...expanded,project])}/>
        {expanded.includes(project)&&chats.filter(c=>c.project===project).map(c=><NavLink component="button" key={c.id} className="chat-row" active={active===c.id} label={c.title}
          leftSection={c.history?<IconHistory size={15}/>:<IconMessage size={15}/>} onClick={()=>openChat(c.id)}/>)}
      </div>)}
    </ScrollArea>
    <div className="nav-footer"><Menu position="top-start" shadow="sm" width={220}>
      <Menu.Target><Button variant="subtle" color="gray" fullWidth justify="start" leftSection={<IconSettings size={16}/>}>설정 · 계정</Button></Menu.Target>
      <Menu.Dropdown><Menu.Label>설정</Menu.Label>
        <Menu.Item onClick={()=>openDialog('setup')}>온보딩 미리보기</Menu.Item>
        <Menu.Item onClick={()=>openDialog('settings')}>연결 관리</Menu.Item>
        <Menu.Item onClick={()=>openDialog('search')}>프로젝트 가져오기</Menu.Item>
        <Menu.Divider/><Menu.Label>화면 스타일</Menu.Label>
        <Menu.Item onClick={()=>chooseStyle('ship')}>우주선 · 유리</Menu.Item>
        <Menu.Item onClick={()=>chooseStyle('mantine')}>Mantine · 밝게</Menu.Item>
        <Menu.Item onClick={()=>chooseStyle('t3')}>T3 · 밝게</Menu.Item>
      </Menu.Dropdown></Menu>
      <Text size="xs" c="dimmed" px="sm" mt={8}>디자인 데모 · 샘플 계정</Text>
    </div>
  </>;
  return <MantineProvider theme={theme} forceColorScheme={style==='ship'?'dark':'light'}><AppShell style={{'--ship-art':`url("${shipDeck}")`}} transitionDuration={0} className={`dorka ${style}`} layout={style==='t3'?'alt':'default'}
    header={{height:style==='ship'?layout.header:style==='t3'?52:60}} navbar={{width:style==='ship'?layout.sidebar:style==='t3'?248:260,breakpoint:'sm',collapsed:{mobile:!mobile}}} aside={{width:256,breakpoint:1280,collapsed:{mobile:true}}} padding={0}>
    <AppShell.Header><Group h="100%" gap="sm" px="md" wrap="nowrap">
      <Burger opened={mobile} onClick={toggleMobile} hiddenFrom="sm" size="sm" aria-label="프로젝트 목록"/>
      {style!=='t3'&&<Text className="header-brand" fw={650} size="lg">{style==='ship'&&<span className="pixel-mark small" aria-hidden="true"/>}Dorka</Text>}
      <Text className="header-title" size="sm" truncate>{chat.project}<span className="crumb">/</span>{chat.title}</Text>
      <Group gap={8} wrap="nowrap">
        {style==='ship'&&<LayoutLayers/>}
        <Tooltip label="에이전트 상태"><ActionIcon className="agent-rail-trigger" aria-label="에이전트 상태" variant="subtle" color="gray" onClick={()=>setRailOpen(true)}><IconUsers size={16}/></ActionIcon></Tooltip>
        {style==='ship'?<Button className="deck-entry" variant="subtle" size="xs" onClick={()=>setDeckOpen(true)}>작업실 보기</Button>:<SegmentedControl transitionDuration={0} size="xs" aria-label="화면 스타일" value={style} onChange={chooseStyle} data={[{label:'T3',value:'t3'},{label:'Mantine',value:'mantine'},{label:'우주선',value:'ship'}]}/>}
        {hold&&<Button className="attention-entry" size="xs" color="orange" variant="light" onClick={()=>setAttention(true)}>확인 1</Button>}
      </Group>
    </Group></AppShell.Header>
    <AppShell.Navbar>{nav}</AppShell.Navbar>
    <AppShell.Aside className="agent-rail"><ScrollArea type="auto" h="100%">{agentRail}</ScrollArea></AppShell.Aside>
    <AppShell.Main><section className="conversation" aria-label="대화">
      <ScrollArea className="timeline" type="auto"><div className="chat-column">
        {style==='ship'&&!chat.history&&<button className="deck-preview" onClick={()=>setDeckOpen(true)} aria-label="우주선 작업실 펼치기"><img src={shipDeck} alt="픽셀 우주선의 연결된 작업 구역"/><span className="deck-preview-label"><span className="deck-eyebrow">DORKA / CREW DECK</span><strong>함께 일하는 작업실</strong><span>작업자를 선택해 요청을 이어가세요 <IconChevronRight size={16}/></span></span></button>}
        {chat.history&&<Group justify="space-between" mb="xl"><Badge variant="light" color="gray">읽기 전용 · {chat.provider} 기록</Badge><Text size="xs" c="dimmed">실행 세션 재개 아님</Text></Group>}
        {feed.length===0&&<div className="empty-state"><ThemeIcon variant="light" size={48} radius="xl"><IconMessage size={24}/></ThemeIcon><Title order={3} mt="md">어떤 일을 함께 할까요?</Title><Text c="dimmed" size="sm" mt="xs">담당자를 고르고 첫 요청을 작성하세요.</Text></div>}
        {feed.map((m,i)=><article key={i} className={`message ${m.role}`}><div className="message-content">
          <Group gap={8} mb={8}>{m.role==='agent'&&(style==='ship'&&(m.author==='소라'||m.author==='아리')?<button className="inline-crew" aria-label={`${m.author} 프로필`} onClick={()=>setCrew(m.author as '소라'|'아리')}><img src={m.author==='소라'?sora:ari} alt=""/></button>:<Avatar size={24} radius="xl" color="gray">{m.author.slice(0,1)}</Avatar>)}<Text size="xs" fw={m.role==='agent'?600:400} c={m.role==='agent'?undefined:'dimmed'}>{m.author}</Text>{m.status&&<Text size="xs" c="dimmed">{m.status}</Text>}</Group>
          <div className="message-text">{m.text}</div>
          {m.role==='agent'&&<details className="message-details"><summary>근거 · 작업 정보</summary><Text size="sm" mt="sm">공개 대화와 요청의 흐름을 비교하기 위한 샘플입니다. 실제 사용량과 평가 점수는 생성하지 않았습니다.</Text></details>}
        </div></article>)}
      </div></ScrollArea>
      <div className="composer-zone"><div className="chat-column">
        {notice&&<Alert color="gray" variant="light" mb="sm" withCloseButton onClose={()=>setNotice('')} title="안내">{notice}</Alert>}
        {chat.history?<div className="history-action"><Text size="sm" c="dimmed">원본을 변경하지 않고 맥락으로 새 요청을 만듭니다.</Text><Button onClick={useContext}>이 맥락으로 요청 작성</Button></div>:<>
        <div className="composer-box">
          {context[active]&&<Group px="sm" pt="xs" justify="space-between"><Badge variant="light" color="gray" leftSection={<IconHistory size={16}/>}>{context[active]}</Badge><ActionIcon variant="subtle" color="gray" size="sm" aria-label="참조 해제" onClick={()=>setContext({...context,[active]:''})}><IconX size={16}/></ActionIcon></Group>}
          <Textarea ref={composer} className="composer-input" aria-label="요청 작성" placeholder="메시지나 작업 요청을 입력하세요…" variant="unstyled" autosize minRows={3} maxRows={7} maxLength={6000}
            value={draft} onChange={e=>setDrafts({...drafts,[active]:e.currentTarget.value})}
            onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}
            onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing&&!composing.current){e.preventDefault();send();}}}/>
          {showOptions&&<Group className="composer-options" px="sm" py="sm"><Select label="검토 담당" placeholder="없음" clearable data={['아리','오빗']}/><Select label="진행 확인" placeholder="없음" clearable data={['인덱스']}/></Group>}
          <Group className="composer-toolbar" justify="space-between" gap={8} wrap="nowrap"><Group gap={8} wrap="nowrap">
            <Select aria-label="메시지 종류" className="mode-picker" variant="unstyled" data={['작업 요청','일반 대화']} value={mode} onChange={setMode} allowDeselect={false}/>
            {mode==='작업 요청'&&<Select aria-label="담당자" className="worker-picker" variant="unstyled" data={['소라 · Codex','아리 · Claude']} value={worker} onChange={setWorker} allowDeselect={false}/>}
            <Tooltip label="검토 · 진행 설정"><ActionIcon variant="subtle" color="gray" aria-label="작성 옵션" onClick={()=>setShowOptions(!showOptions)}><IconUsers size={16}/></ActionIcon></Tooltip>
          </Group><Group gap={8} wrap="nowrap"><Text size="xs" c="dimmed" className="shortcut">Ctrl+Enter</Text><ActionIcon size={32} variant="filled" radius={style==='t3'?'xl':'md'} aria-label="요청 보내기" disabled={!draft.trim()} onClick={send}><IconArrowUp size={16}/></ActionIcon></Group></Group>
        </div><Text className="composer-hint" size="xs" c="dimmed">디자인 데모 · 초안은 이 브라우저에만 저장 · 실제 LLM 호출 없음</Text></>}
      </div></div>
    </section></AppShell.Main>
  </AppShell>
  <Drawer className="agent-rail-drawer" opened={railOpen} onClose={()=>setRailOpen(false)} title="에이전트 상태" position="right" size={320} closeButtonProps={{'aria-label':'에이전트 상태 닫기'}}>{agentRail}</Drawer>
  <Modal className="ship-deck-modal" opened={deckOpen} onClose={()=>setDeckOpen(false)} title="함선 작업실" size={1088} centered closeButtonProps={{'aria-label':'작업실 닫기'}}><Text size="sm" c="dimmed" mb="sm">작업자를 선택하면 프로필과 요청 경로를 볼 수 있습니다. 샘플 배치입니다.</Text><div className="ship-scene"><img className="ship-scene-art" src={shipDeck} alt="연결된 우주선 작업 구역"/>{(['소라','아리'] as const).map((name,i)=><button key={name} className={`crew-pin crew-pin-${i}`} onClick={()=>{setDeckOpen(false);setCrew(name);}}><img src={name==='소라'?sora:ari} alt=""/><span>{name}<small>대기 · 샘플</small></span></button>)}</div></Modal>
  <Drawer opened={crew!==null} onClose={()=>setCrew(null)} title="작업자" position="right" size={384} closeButtonProps={{'aria-label':'작업자 닫기'}}><Stack><div className="crew-profile"><img src={crew==='소라'?sora:ari} alt={`${crew??''} 캐릭터`}/><div><Title order={3}>{crew}</Title><Text size="sm" c="dimmed">{crew==='소라'?'구현 담당 · Codex':'검토 담당 · Claude'}</Text><Badge variant="light" color="gray" mt="sm">샘플 작업자</Badge></div></div><Badge variant="light" color={selectedAgent?.color} w="fit-content">{selectedAgent?.state}</Badge><Text fw={500} size="sm">{selectedAgent?.task}</Text><Text size="sm" c="dimmed">{selectedAgent?.note}</Text>{selectedAgent?.attention!==0&&selectedAgent?.attention&&<Button variant="light" color="orange" onClick={()=>{setCrew(null);setAttention(true);}}>확인할 일 {selectedAgent.attention}건</Button>}{feed.filter(m=>m.author===crew).slice(-1).map((m,i)=><details key={i} className="message-details"><summary>최근 공개 진행 발화</summary><Text size="sm" mt="sm">{m.text}</Text></details>)}<Text size="sm">대화에서 요청을 작성하고 진행 상황을 확인합니다. 이 화면에서는 실제 에이전트를 실행하지 않습니다.</Text><Button onClick={()=>{setWorker(crew==='소라'?'소라 · Codex':'아리 · Claude');setMode('작업 요청');if(chat.history){const target=chats.find(c=>c.project===chat.project&&!c.history);openChat(target?.id??'dorka-main');}setCrew(null);setTimeout(()=>composer.current?.focus(),0);}}>이 작업자에게 요청</Button></Stack></Drawer>
  <Modal opened={dialog==='setup'} onClose={()=>setDialog(null)} title="시작 준비" size={768} centered>
    <Title order={3} mb="xl">준비됐습니다. <Text component="span" inherit c="dimmed">샘플 작업자 {connected?2:1}명</Text></Title>
    <div className="setup-row"><Text c="dimmed" size="sm">작업자</Text><Stack gap="lg"><Provider name="Codex" detail="샘플 계정 · 연결 흐름 미리보기" ready/>
      <Provider name="Claude" detail={connected?'샘플 계정 · 연결됨':'샘플 연결이 필요합니다'} ready={connected} action={!connected?<Button size="xs" onClick={()=>setConnected(true)}>샘플 연결</Button>:undefined}/>
      <Button variant="subtle" size="compact-sm" color="gray" onClick={()=>{setDialog('settings');}}>+ 연결 관리</Button></Stack></div>
    <div className="setup-row"><Text c="dimmed" size="sm">프로젝트</Text><Stack gap="sm"><Group justify="space-between"><div><Text fw={500}>하던 프로젝트 가져오기</Text><Text size="sm" c="dimmed">기존 대화를 읽고 새 작업의 맥락으로 이어갑니다.</Text></div><Button variant="default" size="sm" onClick={()=>setFound(true)}>샘플 프로젝트 찾기</Button></Group>
      {found&&<Stack gap="xs"><Text size="xs" c="dimmed">샘플 결과입니다. 이 PC의 실제 기록은 읽지 않았습니다.</Text>{['Dorka','Atlas'].map(p=><Checkbox key={p} label={`${p} · 대화 ${p==='Dorka'?2:1}개`} checked={selected.includes(p)} onChange={e=>setSelected(e.currentTarget.checked?[...selected,p]:selected.filter(x=>x!==p))}/>)}</Stack>}</Stack></div>
    <Group justify="space-between" mt="lg"><Text size="xs" c="dimmed">이 화면은 로그인과 제공자 인증을 실행하지 않습니다.</Text><Button onClick={selected.length?importProjects:()=>setDialog(null)}>{selected.length?`선택 ${selected.length}개 가져오기`:'시작'}</Button></Group>
  </Modal>
  <Modal className="connection-modal" opened={dialog==='settings'} onClose={()=>setDialog(null)} title="연결 관리" size={832} centered closeButtonProps={{'aria-label':'연결 관리 닫기'}}><ConnectionSettings connected={connected} onClaudeChange={setConnected} onDone={()=>{setNotice('연결 화면의 변경을 반영했습니다. 실제 인증이나 모델 호출은 하지 않았습니다.');setDialog(null);}}/></Modal>
  <Modal opened={dialog==='search'} onClose={()=>setDialog(null)} title="프로젝트 · 대화" size={640} centered><TextInput autoFocus leftSection={<IconSearch size={16}/>} aria-label="프로젝트 대화 검색" placeholder="프로젝트 이름이나 대화 제목 검색" value={query} onChange={e=>setQuery(e.currentTarget.value)}/>
    <Stack mt="md" gap={8}>{chats.filter(c=>`${c.project} ${c.title}`.toLowerCase().includes(query.toLowerCase())).map(c=><NavLink component="button" key={c.id} label={c.title} description={`${c.project} · ${c.history?'가져온 기록':'작업 대화'}`} leftSection={c.history?<IconHistory size={16}/>:<IconMessage size={16}/>} onClick={()=>openChat(c.id)}/>)}</Stack>
    <Divider my="md"/><Button variant="default" leftSection={<IconPlus size={15}/>} onClick={()=>{setDialog('setup');setFound(true);}}>프로젝트 가져오기</Button>
  </Modal>
  <Modal opened={dialog==='new'} onClose={()=>setDialog(null)} title="새 대화" centered><form onSubmit={e=>{e.preventDefault();if(!newName.trim())return;const id=`chat-${Date.now()}`;setChats([...chats,{id,project:chat.project,title:newName.trim()}]);setActive(id);setDialog(null);}}><TextInput autoFocus label="대화 이름" value={newName} onChange={e=>setNewName(e.currentTarget.value)} required/><Group justify="end" mt="lg"><Button type="submit">대화 만들기</Button></Group></form></Modal>
  <Drawer opened={attention} onClose={()=>setAttention(false)} title="확인할 일" position="right" size={448}><Stack>
    <Badge color="orange" variant="light" w="fit-content">모더레이터 개입</Badge><Title order={4}>요청 범위를 확인해주세요</Title><Text size="sm">읽기 전용 검토 요청에 파일 수정 계획이 포함되어 후속 작업을 보류했습니다.</Text>
    <Box className="evidence-box"><Text size="xs" c="dimmed" mb={8}>공개 진행 발화 · 샘플</Text><Text size="sm">“검토를 위해 설정 파일도 함께 수정하겠습니다.”</Text></Box>
    <Text size="sm" c="dimmed">실제 작업이나 승인 요청이 아닌 디자인 비교용 상황입니다.</Text><Button variant="default" onClick={()=>{setHold(false);setAttention(false);setNotice('데모에서 수정 요청을 기록했습니다. 실제 에이전트에게 전송하지 않았습니다.');}}>범위 수정 요청</Button>
  </Stack></Drawer>
  </MantineProvider>;
}
function Provider({name,detail,ready,action}:{name:string;detail:string;ready:boolean;action?:React.ReactNode}) {
  return <Group wrap="nowrap"><Avatar size={32} radius="md" color="gray">{name[0]}</Avatar><div style={{flex:1}}><Text size="sm" fw={500}>{name}</Text><Group gap={8}><Text size="xs" c={ready?'teal':'dimmed'}>{ready?'✓ 준비됨':'설정 필요'}</Text><Text size="xs" c="dimmed">· {detail}</Text></Group></div>{action}</Group>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode>{location.protocol==='file:'?<App/>:<LiveApp/>}</React.StrictMode>);
