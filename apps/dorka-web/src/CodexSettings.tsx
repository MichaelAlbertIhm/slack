import React,{useEffect,useState} from 'react';
import {Alert,Badge,Button,Group,Modal,Select,Stack,Text,TextInput} from '@mantine/core';
import type {Workspace} from './workspace';
import {CodexSetup} from './codex-setup';
import {SummaryRow} from './SummaryRow';
import './settings.css';

export function CodexSettings({model,opened,onClose,onRequest}:{model:Workspace;opened:boolean;onClose:()=>void;onRequest:()=>void}){
  const [,render]=useState(0);const [flow]=useState(()=>new CodexSetup(model,()=>render(v=>v+1)));
  const [open,setOpen]=useState<string|null>('account');
  useEffect(()=>{if(opened&&!flow.selected&&model.state?.connections[0])flow.chooseConnection(model.state.connections[0].id);},[opened]);
  const change=(action:()=>void)=>{action();render(v=>v+1);};
  const locked=flow.busy||!!flow.deployRequest.pending||!!flow.createRequest.pending;
  const connection=flow.connection;const connections=model.state?.connections??[];
  const selectedTarget=flow.targets.find(t=>t.id===flow.target);
  const choices=[{value:'new',label:'+ 새 작업자'},...(model.state?.agents.filter(a=>a.owner_id===model.owner).map(a=>({value:a.id,label:`${a.name} · ${a.role}`}))??[])];
  return <Modal className="connection-modal codex-modal" opened={opened} onClose={onClose} closeOnClickOutside={!flow.busy} closeOnEscape={!flow.busy} title="Codex 연결" size={832} centered>
    <div className="connection-body"><div className="connection-mobile-select"><Select aria-label="Codex 연결 선택" value={flow.selected||'new'} disabled={locked} data={[...connections.map(c=>({value:c.id,label:c.name})),{value:'new',label:'+ 새 연결'}]} onChange={id=>flow.chooseConnection(id==='new'?'':id??'')}/></div>
      <nav className="connection-list" aria-label="Codex 연결 목록"><Text size="xs" c="dimmed" mb={8}>Codex</Text>{connections.map(c=><button className="connection-item" key={c.id} disabled={locked} aria-current={c.id===flow.selected?'true':undefined} onClick={()=>flow.chooseConnection(c.id)}><span>{c.name}</span><small>{c.account.email||'계정 확인 필요'}</small></button>)}<button className="connection-add" disabled={locked} onClick={()=>flow.chooseConnection('')}>+ 새 연결</button></nav>
      <div className="connection-detail"><div className="connection-heading"><Text size="sm" fw={500}>{connection?.name||'새 Codex 연결'}</Text><Badge size="xs" color={connection?.status==='connected'?'teal':'gray'}>{flow.checked?'계정 확인됨':'확인 필요'}</Badge></div>
        {flow.error&&<Alert color="orange" mb={16}>{flow.error}</Alert>}
        {!flow.selected?<Stack gap={16}><TextInput label="연결 이름" value={flow.name} disabled={locked} onChange={e=>change(()=>flow.name=e.currentTarget.value)} maxLength={80}/><Select label="로그인 방식" value={flow.mode} disabled={locked} allowDeselect={false} data={[{value:'existing',label:'이 PC의 기존 Codex 계정'},{value:'isolated',label:'별도 Codex 계정으로 로그인'}]} onChange={v=>change(()=>flow.mode=v??'existing')}/><TextInput label="프로젝트 폴더" placeholder="C:\\Projects\\my-project" value={flow.cwd} disabled={locked} onChange={e=>change(()=>flow.cwd=e.currentTarget.value)} maxLength={1000}/><Text size="xs" c="dimmed">기존 계정을 선택하면 이 호스트의 Codex 로그인 정보를 사용합니다. 기존 연결이 있으면 저장된 프로젝트 폴더를 사용합니다.</Text></Stack>:<div className="summary-list">
          <SummaryRow name="account" label="계정" value={connection?.account.email||'계정 확인 필요'} open={open} onOpen={setOpen}><Stack gap={16}><Text size="sm">{connection?.account.email||'로그인 계정을 확인하세요.'}</Text><Text size="xs" c="dimmed">{connection?.mode==='existing'?'기존 계정 로그인은 Codex 앱에서 관리합니다.':'브라우저에서 별도 Codex 계정으로 로그인할 수 있습니다.'}</Text><Group><Button variant="default" loading={flow.busy} disabled={!!flow.deployRequest.pending} onClick={()=>void flow.run(()=>flow.checkAccount())}>계정 다시 확인</Button>{connection?.mode==='isolated'&&<Button variant="subtle" disabled={locked} onClick={()=>void flow.run(()=>flow.login())}>브라우저 로그인</Button>}</Group></Stack></SummaryRow>
          <SummaryRow name="directory" label="실행 위치" value={connection?.cwd||'확인 필요'} open={open} onOpen={setOpen}><Text className="mono" size="sm" style={{overflowWrap:'anywhere'}}>{connection?.cwd}</Text></SummaryRow>
          <SummaryRow name="target" label="대화" value={selectedTarget?.title||'실행할 대화 선택'} open={open} onOpen={setOpen}><Stack gap={16}><Text size="xs" c="dimmed">선택한 Codex 대화에서 작업을 이어 실행합니다. 읽기 전용 기록 가져오기는 아닙니다.</Text><Group><Button variant="default" disabled={locked||!flow.checked} onClick={()=>void flow.run(()=>flow.loadTargets())}>대화 불러오기</Button><Button variant="subtle" disabled={locked||!flow.checked||flow.uncertainTargets.has(flow.selected)} onClick={()=>void flow.run(()=>flow.newTarget())}>새 Codex 대화</Button></Group><Select label="Codex 대화" placeholder="대화를 불러오거나 새로 만드세요" searchable data={flow.targets.map(t=>({value:t.id,label:t.title}))} value={flow.target||null} disabled={locked} onChange={id=>flow.chooseTarget(id??'')}/>{flow.cursor&&<Button variant="subtle" disabled={locked} onClick={()=>void flow.run(()=>flow.loadTargets(true))}>더 불러오기</Button>}</Stack></SummaryRow>
          <SummaryRow name="worker" label="작업자" value={flow.worker==='new'?flow.workerName:model.state?.agents.find(a=>a.id===flow.worker)?.name||'작업자 선택'} open={open} onOpen={setOpen}><Stack gap={16}><Select label="배치할 작업자" value={flow.worker} disabled={locked} data={choices} onChange={id=>change(()=>{flow.worker=id??'new';flow.deployed='';})}/>{flow.worker==='new'?<><TextInput label="작업자 이름" value={flow.workerName} disabled={locked} maxLength={40} onChange={e=>change(()=>flow.workerName=e.currentTarget.value)}/><TextInput label="역할" value={flow.workerRole} disabled={locked} maxLength={80} onChange={e=>change(()=>flow.workerRole=e.currentTarget.value)}/></>:<Text size="xs" c="dimmed">선택한 작업자의 LLM 연결을 이 Codex 대화로 변경합니다. 진행 중인 작업이 있으면 변경하지 않습니다.</Text>}</Stack></SummaryRow>
        </div>}
        <Text size="xs" c="dimmed" className="connection-note">{flow.info||'계정 확인은 실제 모델 응답 확인과 다릅니다.'}</Text>
      </div></div>
    <footer className="connection-footer"><Text size="xs" c="dimmed">{model.room?.room.name||'배치하려면 먼저 작업실을 만드세요.'}</Text>
      {!flow.selected?<Button loading={flow.busy} disabled={!flow.createRequest.pending&&(!flow.name.trim()||!flow.cwd.trim())} onClick={()=>void flow.run(()=>flow.create())}>{flow.createRequest.pending?'같은 연결 재시도':'연결 확인'}</Button>:flow.deployed?<Button loading={flow.busy} onClick={()=>void flow.run(async()=>{await flow.prepareRequest();onClose();onRequest();})}>첫 요청 작성</Button>:<Button loading={flow.busy} disabled={!flow.deployRequest.pending&&(!flow.checked||!flow.target||!model.selected||!flow.workerName.trim()||!flow.workerRole.trim())} onClick={()=>void flow.run(()=>flow.deploy())}>{flow.deployRequest.pending?'배치 다시 확인':'연결하고 배치'}</Button>}
    </footer>
  </Modal>;
}
