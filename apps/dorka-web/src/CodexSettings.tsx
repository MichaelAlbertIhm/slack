import {useEffect,useState} from 'react';
import {Button,Drawer,TextInput} from '@mantine/core';
import {IconCheck,IconChevronDown,IconFolder,IconSearch} from '@tabler/icons-react';
import type {Workspace} from './workspace';
import {CodexSetup} from './codex-setup';
import {providerName} from './crew';
import './codex-settings.css';

type Props={model:Workspace;opened:boolean;onClose:()=>void;onRequest:()=>void;demo:boolean};
const folder=(path:string)=>path?.replaceAll('\\','/').split('/').filter(Boolean).at(-1)||path||'폴더 미상';
export function CodexSettings({model,opened,onClose,onRequest,demo}:Props){
  const [,render]=useState(0);
  const [flow]=useState(()=>new CodexSetup(model,()=>render(v=>v+1)));
  const [deviceMode,setDeviceMode]=useState(false);
  const [seconds,tick]=useState(0);
  const [copied,copy]=useState('');
  const [watch,setWatch]=useState(0);
  const [query,setQuery]=useState('');
  const [browsing,setBrowsing]=useState(false);
  const [newThread,setNewThread]=useState(false);
  const [accountOpen,setAccountOpen]=useState(false);
  const room=model.room?.room;
  const admin=room&&room.owner_id===model.owner;
  const project=model.state?.history?.projects.find(p=>p.room_id===room?.id);
  const connections=model.state?.connections??[],connection=flow.connection;
  const selection=flow.selectedTarget;
  const pending=flow.deployRequest.pending,creating=flow.createRequest.pending;
  const device=flow.device;
  const locked=flow.busy||flow.cancelling||!!pending||!!creating||!!device;
  const own=model.state?.agents.filter(a=>a.owner_id===model.owner&&(a.id===flow.bound?.id||!a.chat_paused&&a.binding?.provider!=='claude_code'))??[];
  const account=connection?.account.email||connection?.account.type||connection?.name;
  const choose=(id:string)=>{
    if(locked)return;
    setWatch(0);setDeviceMode(false);flow.chooseConnection(id);
    setQuery('');setBrowsing(false);setAccountOpen(false);setNewThread(false);
  };
  useEffect(()=>{
    if(!opened||locked)return;
    const current=connection?.id??(connections.length===1?connections[0].id:'');
    choose(current);
    if(!current)flow.mode='isolated';
  },[opened]);
  const run=(fn:()=>Promise<unknown>)=>void flow.run(fn);
  const change=(action:()=>void)=>{action();flow.notify();};
  const startDevice=()=>run(async()=>{
    copy('');setWatch(0);setBrowsing(false);setAccountOpen(false);setNewThread(false);setQuery('');
    await flow.beginDevice();
    if(flow.device){tick(flow.device.ttl_seconds);setWatch(flow.device.expires);}
  });
  const cancelDevice=()=>{setWatch(0);copy('');void flow.cancelDevice();};
  useEffect(()=>()=>{void flow.cancelDevice();},[flow]);
  useEffect(()=>{
    if(!opened||!device)return;
    const update=()=>{
      const left=Math.max(0,Math.ceil((device.expires-Date.now())/1000));
      tick(left);
      if(!left&&flow.device===device){
        cancelDevice();flow.info='인증 대기 시간이 끝났습니다. 계정을 다시 확인하세요.';flow.notify();
      }
    };
    const timer=window.setInterval(update,1000);
    document.addEventListener('visibilitychange',update);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[opened,device]);
  const check=()=>run(async()=>{
    setQuery('');setBrowsing(false);setNewThread(false);
    setWatch(0);
    if(flow.selected){
      await flow.checkAccount();
      if(flow.device){flow.info='승인 후 계정을 확인하세요.';setWatch(flow.device.expires);}
    }
    else if(flow.mode==='isolated'&&!creating){
      await flow.startLogin();
      if(!flow.checked&&flow.info&&flow.connection?.status==='login_required')setWatch(Date.now()+90000);
    }else await flow.create();
    if(flow.checked){setAccountOpen(false);await flow.loadTargets();}
  });
  useEffect(()=>{
    if(!opened||!watch||flow.checked||flow.busy||flow.error||!flow.selected)return;
    const id=window.setTimeout(()=>{
      if(Date.now()>watch){setWatch(0);return;}
      run(async()=>{
        await flow.checkAccount();
        if(flow.checked){setWatch(0);setAccountOpen(false);await flow.loadTargets();}
        else flow.info=flow.device?'':'PC 브라우저 승인 대기 중…';
      });
    },demo?900:3500);
    return ()=>window.clearTimeout(id);
  },[opened,watch,flow.busy,flow.checked,flow.selected,flow.error]);
  const posted=flow.deployed&&flow.bound?.id===flow.deployed&&flow.participant&&!flow.participant.draining&&flow.deployedRoom===room?.id;
  const actionId=posted?flow.deployed:flow.readyWorker;
  const plan=actionId?flow.plan:null;
  const confirmed=!!(plan?.change||plan?.release);
  const matches=flow.targets.filter(t=>(t.title+' '+t.cwd).toLowerCase().includes(query.trim().toLowerCase()));
  const duplicates=new Set<string>();
  const names=new Set<string>();
  const keyFor=(t:typeof flow.targets[number])=>JSON.stringify([t.title,folder(t.cwd)]);
  for(const t of flow.targets){
    const key=keyFor(t);
    if(names.has(key))duplicates.add(key);
    names.add(key);
  }
  const blocked=selection?.status?.type==='active';
  const bound=flow.bound;
  const relink=flow.worker!=='new'&&!bound&&!actionId;
  const creatingThread=newThread&&flow.checked;
  const browsingThreads=(browsing||!selection)&&flow.checked;
  const alreadyUsed=connections.some(c=>c.mode==='existing')&&flow.mode==='existing';
  const panelLabel=demo?'Codex 연결 · 체험판':'Codex 연결';
  const roomLabel=flow.deployRequest.pending||flow.deployed?
    model.state?.rooms.find(r=>r.id===(flow.deployedRoom||flow.expectedRoom))?.name:room?.name;
  const openAccount=()=>{if(!locked)setAccountOpen(v=>!v);};
  const close=()=>{if(!flow.busy){cancelDevice();onClose();}};
  function primary(){
    if(flow.cancelling)return <Button disabled>취소 확인 중…</Button>;
    if(pending)return <Button loading={flow.busy} onClick={()=>run(()=>flow.deploy())}>배치 다시 확인</Button>;
    if(!flow.selected&&flow.mode==='isolated'&&deviceMode&&!creating)return <Button loading={flow.busy} disabled={!flow.name.trim()} onClick={startDevice}>{demo?'예시 코드 보기':'기기 코드 받기'}</Button>;
    if(!flow.selected)return <Button loading={flow.busy} disabled={!creating&&(!flow.name.trim()||alreadyUsed)}
      onClick={check}>{creating?'같은 연결 재시도':flow.mode==='existing'?'PC 계정 확인':demo?'예시 로그인':'PC 브라우저 로그인'}</Button>;
    if(!flow.checked)return <Button loading={flow.busy} onClick={check}>계정 확인</Button>;
    if(creatingThread)return <Button loading={flow.busy} onClick={()=>run(async()=>{
      await flow.newTarget();setNewThread(false);setBrowsing(false);setQuery('');
    })}>새 대화 만들기</Button>;
    if(browsingThreads&&flow.listed&&!flow.targets.length&&!flow.cursor&&!flow.uncertainTargets.has(flow.selected))
      return <Button disabled={locked} onClick={()=>setNewThread(true)}>새 대화 설정</Button>;
    if(browsingThreads)return flow.cursor?<Button loading={flow.busy} onClick={()=>run(()=>flow.loadTargets(true))}>더 불러오기</Button>:
      <button className="codex-refresh" disabled={locked} onClick={()=>run(()=>flow.loadTargets())}>{flow.busy?'확인 중…':'목록 새로고침'}</button>;
    if(blocked)return <Button variant="light" onClick={()=>setBrowsing(true)}>다른 대화 선택</Button>;
    if(flow.deployed&&!posted)return <Button loading={flow.busy} onClick={check}>연결 다시 확인</Button>;
    if(actionId)return <Button loading={flow.busy} disabled={!!plan?.reason} onClick={()=>run(async()=>{
      await flow.prepareRequest(confirmed);onClose();onRequest();
    })}>{confirmed?'담당자 변경 후 작성':'첫 요청 작성'}</Button>;
    return <Button loading={flow.busy} disabled={!admin||flow.changed||!!(bound&&flow.worker!==bound.id)||!!flow.participant?.draining||
      (flow.worker==='new'&&(!flow.workerName.trim()||!flow.workerRole.trim()))}
      onClick={()=>run(()=>flow.deploy())}>{bound?'이 방에 배치':relink?'연결 변경 및 배치':'연결하고 배치'}</Button>;
  }
  return <Drawer opened={opened} title={panelLabel} position="right" size={504} onClose={close}
    closeButtonProps={{'aria-label':'Codex 연결 닫기',disabled:flow.busy}} closeOnClickOutside={!flow.busy} closeOnEscape={!flow.busy}
    classNames={{content:'codex-sheet',body:'codex-body'}}>
    <div className="codex-scroll" aria-busy={flow.busy}>
      {device?<section className="codex-device">
        <div className="codex-line"><strong>{connection?.name} · 이 기기에서 로그인</strong>
          <span>{Math.floor(seconds/60)}분 {seconds%60}초</span></div>
        <p>{demo?'체험판 코드입니다. 실제 인증 페이지는 열리지 않습니다.':'승인하면 Dorka를 실행하는 PC에 내 Codex 계정이 연결됩니다. 직접 요청한 코드만 공식 페이지에 입력하세요.'}</p>
        <div className="codex-code"><bdi>{device.user_code}</bdi>
          {!demo&&<button onClick={async()=>{
            if(!flow.device||Date.now()>=device.expires)return;
            try{await navigator.clipboard.writeText(device.user_code);copy('복사됨');}
            catch{copy('직접 선택해 복사하세요');}
          }}>코드 복사</button>}</div>
        {copied&&<p role="status">{copied}</p>}
        {demo?<p>잠시 후 예시 대화가 열립니다.</p>:<a href={device.verification_url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">OpenAI 인증 페이지 열기 ↗</a>}
        <p>다른 사람에게 코드를 보내지 마세요.</p>
        <button disabled={flow.busy} onClick={cancelDevice}>인증 취소</button>
      </section>:<>
      {connections.length>0&&(!connection||accountOpen||!flow.checked)&&<label className="codex-field"><span>연결</span>
        <select aria-label="Codex 연결 선택" value={flow.selected} disabled={locked} onChange={e=>choose(e.currentTarget.value)}>
          {connections.map(c=><option key={c.id} value={c.id}>{c.name} · {c.account.email||folder(c.cwd)}</option>)}
          <option value="">+ 새 연결</option>
        </select></label>}
      {!flow.selected?<section className="codex-new">
        <div className="codex-tabs" role="group" aria-label="로그인 방식">
          <button disabled={locked} aria-pressed={flow.mode==='isolated'} onClick={()=>change(()=>flow.mode='isolated')}>새로 로그인</button>
          <button disabled={locked} aria-pressed={flow.mode==='existing'} onClick={()=>change(()=>flow.mode='existing')}>이 PC의 Codex</button>
        </div>
        <p>{demo?'체험판은 PC 계정이나 실제 대화에 접근하지 않습니다.':flow.mode==='existing'?'PC 소유자 또는 Codex와 이메일이 같은 Google 계정으로 기존 대화를 찾습니다.':deviceMode?'직접 요청한 코드만 사용하세요.':'PC 브라우저에서 ChatGPT 계정으로 승인하세요. 기존 PC 대화는 ‘이 PC의 Codex’에서 찾을 수 있습니다.'}</p>
        {flow.mode==='isolated'&&<label className="codex-device-option">
          <input type="checkbox" checked={deviceMode} disabled={locked} onChange={e=>setDeviceMode(e.currentTarget.checked)}/> 이 기기에서 코드로 로그인
        </label>}
        {deviceMode&&flow.mode==='isolated'&&<p>ChatGPT 설정에서 기기 인증이 허용된 계정만 가능합니다.</p>}
        {alreadyUsed?<button className="codex-option" disabled={locked} onClick={()=>choose(connections.find(c=>c.mode==='existing')!.id)}>저장된 PC 연결 열기</button>:<details className="codex-location">
          <summary>연결 이름 · 새 대화 폴더</summary>
          <label className="codex-field"><span>이름</span>
            <input aria-label="연결 이름" value={flow.name} disabled={locked} maxLength={80} onChange={e=>change(()=>flow.name=e.currentTarget.value)}/>
          </label>
          <label className="codex-field"><span>PC 폴더</span>
            <input aria-label="프로젝트 폴더" className="codex-path" placeholder="비워 두면 내 전용 폴더" value={flow.cwd} disabled={locked}
              maxLength={1000} spellCheck={false} autoCapitalize="none" onChange={e=>change(()=>flow.cwd=e.currentTarget.value)}/>
          </label>
          {(project?.path||demo)&&<button className="codex-suggestion" disabled={locked} onClick={()=>change(()=>flow.cwd=project?.path||'C:/fixture')}>
            <IconFolder size={14}/>{project?.path?'이 프로젝트 폴더 사용':'예시 폴더 사용'}<small>{project?.path||'C:/fixture'}</small>
          </button>}
        </details>}
      </section>:<>
        <button className="codex-row" aria-expanded={accountOpen||!flow.checked} aria-label="연결 계정과 폴더" disabled={locked||!flow.checked} onClick={openAccount}>
          <span>{connection?.mode==='existing'?'이 PC':'별도 계정'}</span><strong>{account||'저장된 연결'}</strong>
          <small data-ok={flow.checked}>{flow.checked?'확인됨':'확인 필요'}</small><IconChevronDown size={14}/>
        </button>
        {(accountOpen||!flow.checked)&&<section className="codex-account">
          {accountOpen&&connection?.account.email&&<p>{connection.account.email}{connection.account.planType?' · '+connection.account.planType:''}</p>}
          <p>연결 폴더 <span className="codex-path">{connection?.cwd||'불러오기 필요'}</span></p>
          {connection?.mode==='isolated'&&!flow.checked&&!watch&&connection.status==='login_required'&&
            <button className="device-alternative" disabled={locked||flow.requiresCheck} onClick={startDevice}>{demo?'예시 코드 보기':'기기 코드 받기'}</button>}
          {flow.checked?<button disabled={locked} onClick={check}>계정 다시 확인</button>:connection?.mode==='isolated'?
            <button disabled={locked||flow.requiresCheck||!!watch&&!flow.error} onClick={()=>run(async()=>{await flow.login();setWatch(Date.now()+90000);})}>{watch&&!flow.error?'승인 대기 중':demo?'예시 로그인':'PC 브라우저 로그인'}</button>:
            <p>이 PC의 로그인은 Codex 앱에서 관리합니다.</p>}
        </section>}
        {flow.checked&&<>
          {flow.deployed&&!posted&&<p role="alert">해당 작업실의 배치 상태를 다시 확인하세요.</p>}
          {browsingThreads||creatingThread?<section className="codex-targets">
            <div className="codex-line"><strong>실행할 Codex 대화</strong>
              {!creatingThread&&flow.listed&&!flow.targets.length&&!flow.cursor?<button disabled={locked} onClick={()=>run(()=>flow.loadTargets())}>목록 새로고침</button>:
              <button disabled={locked||(!creatingThread&&flow.uncertainTargets.has(flow.selected))}
                onClick={()=>setNewThread(!newThread)}>{creatingThread?'목록으로':'+ 새 대화'}</button>}
            </div>
            {creatingThread?<p>새 대화를 만들 폴더<br/><span className="codex-path">{connection?.cwd}</span></p>:<>
              <p>{demo?'예시 대화입니다. 실제 모델은 실행되지 않습니다.':'선택한 Codex 대화에 다음 요청이 이어집니다.'}</p>
              {flow.listed&&!flow.targets.length&&connection?.mode==='isolated'&&<button disabled={locked}
                onClick={()=>{const existing=connections.find(c=>c.mode==='existing');choose(existing?.id??'');change(()=>flow.mode='existing');}}>이 PC의 Codex 대화 찾기</button>}
              <TextInput aria-label="Codex 대화 검색" placeholder="제목·폴더 검색" value={query} disabled={locked} leftSection={<IconSearch size={14}/>}
                onChange={e=>setQuery(e.currentTarget.value)}/>
              {matches.map(t=><button key={t.id} className="codex-option" data-flag={t.status?.type==='active'||duplicates.has(keyFor(t))} disabled={locked} aria-pressed={flow.target===t.id}
                title={t.title+' · '+t.cwd} onClick={()=>{flow.chooseTarget(t.id);setBrowsing(false);setAccountOpen(false);}}>
                <strong>{t.title}</strong><span>{folder(t.cwd)}</span>{t.status?.type==='active'?<small>실행 중</small>:duplicates.has(keyFor(t))&&<small>{t.external_id.slice(-6)}</small>}
              </button>)}
              {!matches.length&&!flow.busy&&<p role="status">{query?'불러온 대화 중 일치하는 항목이 없습니다.':flow.listed?'기존 대화가 없습니다.':'목록을 다시 불러오세요.'}</p>}
            </>}
          </section>:selection&&<>
            <button disabled={locked} className="codex-row" onClick={()=>setBrowsing(true)} aria-label="실행할 대화 변경">
              <span>대화</span><strong>{selection.title}</strong><small>{duplicates.has(keyFor(selection))?selection.external_id.slice(-6):''}</small><IconChevronDown size={14}/>
            </button>
            <details className="codex-location" key={selection.id} open={selection.cwd!==connection?.cwd}>
              <summary>대화 폴더 · {folder(selection.cwd)}</summary>
              {selection.title.length>18&&<p>{selection.title}</p>}
              <p className="codex-path">{selection.cwd||'위치 미상'}</p>
              {selection.cwd!==connection?.cwd&&<p>연결 폴더와 다릅니다 · <span className="codex-path">{connection?.cwd}</span></p>}
            </details>
            {blocked?<p role="alert">다른 곳에서 실행 중인 대화입니다.</p>:actionId?<div className="codex-line"><strong>{bound?.name||'작업자'}</strong><small><IconCheck size={14}/>참여 중</small></div>:
             bound&&bound.id===flow.worker&&!flow.changed?<div className="codex-line"><strong>{bound.name}</strong><small>이 대화에 연결됨</small></div>:<>
              <label className="codex-field"><span>작업자</span>
                <select aria-label="배치할 작업자" value={flow.changed||bound&&flow.worker!==bound.id?'':flow.worker} disabled={locked} onChange={e=>flow.chooseWorker(e.currentTarget.value)}>
                  {(flow.changed||bound&&flow.worker!==bound.id)&&<option disabled value="">다시 선택하세요</option>}
                  {!bound&&<option value="new">+ 새 작업자</option>}
                  {own.filter(a=>!bound||bound.id===a.id).map(a=><option key={a.id} value={a.id}>{a.name} · {a.role} · {providerName(a)}</option>)}
                </select>
              </label>
              {flow.worker==='new'&&!bound&&<div className="codex-worker">
                <TextInput aria-label="작업자 이름" disabled={locked} maxLength={40} value={flow.workerName} onChange={e=>change(()=>flow.workerName=e.currentTarget.value)}/>
                <TextInput aria-label="작업자 역할" disabled={locked} maxLength={80} value={flow.workerRole} onChange={e=>change(()=>flow.workerRole=e.currentTarget.value)}/>
              </div>}
              {relink&&<p className="codex-caution">이 작업자가 참여한 모든 방의 연결이 변경됩니다.</p>}
            </>}
            {(flow.changed||bound&&flow.worker!==bound.id)&&!actionId&&<p role="alert">작업자 설정이 바뀌었습니다. 다시 선택하세요.</p>}
            {flow.participant?.draining&&<p role="alert">이 작업자는 작업 수신을 중지했습니다.</p>}
            {plan?.reason&&<p role="alert">{plan.reason}</p>}
            {plan?.change&&<p className="codex-caution">작성 중인 초안 · {plan.change} → {bound?.name}</p>}
            {plan?.release&&<p className="codex-caution">{plan.release==='reviewer'?'검토자':'모더레이터'} 역할을 해제하고 담당자로 지정합니다.</p>}
          </>}
        </>}
      </>}
      </>}
    </div>
    <footer className="codex-footer">
      {(flow.error||flow.info)&&<p role={flow.error?'alert':'status'}>{flow.error||flow.info}</p>}
      <div><span title={roomLabel}>{!roomLabel?'배치할 작업실 필요':!admin&&!actionId?'관리자만 배치 가능':roomLabel}</span>{primary()}</div>
    </footer>
  </Drawer>;
}
