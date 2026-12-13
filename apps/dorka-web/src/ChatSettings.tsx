import {useEffect,useState} from 'react';
import {Button,Drawer,TextInput} from '@mantine/core';
import {IconArrowLeft,IconLogin2,IconPlus,IconSearch} from '@tabler/icons-react';
import {ChatSetup,aliases} from './chat-setup';
import type {Service} from './chat-setup';
import type {Workspace} from './workspace';
import './codex-settings.css';

type Props={model:Workspace;service:Service;opened:boolean;demo:boolean;onClose:()=>void;onRequest:()=>void};
export function ChatSettings({model,service,opened,demo,onClose,onRequest}:Props){
  const [,render]=useState(0);
  const [flow]=useState(()=>new ChatSetup(model,service,()=>render(n=>n+1)));
  const [watch,setWatch]=useState(0);
  const [query,search]=useState('');
  const claude=service==='claude';
  const label=claude?'Claude Code':'Orca';
  const retry=!!flow.deployment.pending;
  const locked=flow.busy||retry;
  const mismatch=flow.error.includes('처음 연결한 계정');
  const refresh=(login:boolean|'reauth'=false)=>void flow.run(async()=>{
    if(login)setWatch(0);
    await flow.refresh(login);
    if(flow.checked)setWatch(0);
    else if(login)setWatch(Date.now()+90000);
    else if(watch)flow.info='PC 브라우저 승인 대기 중…';
  });
  useEffect(()=>{
    if(!opened||!watch||flow.busy||flow.checked||flow.error)return;
    const timer=window.setTimeout(()=>{
      if(watch>Date.now())refresh();
      else {setWatch(0);flow.info='승인 후 계정을 다시 확인하세요.';flow.notify();}
    },3500);
    return ()=>window.clearTimeout(timer);
  },[watch,opened,flow.busy,flow.checked,flow.error]);
  useEffect(()=>{
    if(opened&&!retry){search('');refresh();}
  },[opened]);
  const filtered=flow.chats.filter(t=>(t.title+' '+t.info).toLowerCase().includes(query.trim().toLowerCase()));
  const target=flow.selectedChat;
  const plan=flow.placed?flow.plan:null;
  const change=plan?.change||plan?.release;
  const action=()=>{
    if(retry||!flow.placed)void flow.run(()=>flow.deploy());
    else void flow.run(async()=>{await flow.compose();onClose();onRequest();});
  };
  const room=model.room?.room;
  const needsLogin=claude&&!flow.checked;
  const primary=retry?'같은 연결 다시 확인':flow.placed?change?'담당자 변경 후 작성':'요청 작성':flow.agent?'이 방에 배치':'연결하고 배치';
  return <Drawer opened={opened} title={label+(demo?' 대화 · 체험판':' 대화')} position="right" size={448}
    onClose={()=>{if(!flow.busy)onClose();}} closeButtonProps={{'aria-label':label+' 대화 닫기',disabled:flow.busy}}
    closeOnClickOutside={!flow.busy} closeOnEscape={!flow.busy} classNames={{content:'codex-sheet',body:'codex-body'}}>
    <div className="codex-scroll" aria-busy={flow.busy}>
      {demo&&!needsLogin&&<p>예시 계정과 대화만 사용합니다.</p>}
      {needsLogin?<section className="codex-account">
        <div className="codex-line"><strong>Claude 계정으로 로그인</strong><IconLogin2 size={16}/></div>
        <p>{demo?'예시 로그인으로 대화 연결을 연습하세요.':'Dorka를 실행 중인 PC 브라우저에서 승인하세요.'}</p>
        <p>Dorka에서 만든 Claude Code 대화만 이어갈 수 있습니다.</p>
      </section>:<div className="codex-line">
        <strong title={flow.email}>{claude?flow.email:'이 PC의 Orca'}</strong>
        {flow.planType&&<small>{flow.planType}</small>}
        <button disabled={locked} onClick={()=>refresh()}>새로고침</button>
      </div>}
      {flow.checked&&!flow.selected&&<section className="codex-targets">
        <div className="codex-line"><strong>{claude?'Dorka에서 만든 대화':'열려 있는 대화'} · {flow.chats.length}</strong>
          {claude&&room?.owner_id===model.owner&&<button className="chat-create" disabled={locked} onClick={()=>flow.select('@new')}><IconPlus size={14}/> 새 대화</button>}
        </div>
        {flow.chats.length>0&&<TextInput aria-label="대화 검색" placeholder={claude?'제목 또는 모델':'제목, 작업실 또는 에이전트'} leftSection={<IconSearch size={15}/>}
          value={query} disabled={locked} onChange={e=>search(e.currentTarget.value)}/>}
        {!filtered.length&&!flow.busy&&<p>{flow.chats.length?'일치하는 대화가 없습니다.':claude?'새 대화를 만들어 작업실에 연결하세요.':'PC에서 Orca 채팅을 열고 새로고침하세요.'}</p>}
        {filtered.map(t=><button key={t.id} className="codex-option chat-option" title={t.title+' · '+t.info} disabled={!!t.reason||locked}
          onClick={()=>flow.select(t.id)}><strong>{t.title}</strong><span>{t.reason||t.info}</span></button>)}
      </section>}
      {flow.selected&&<section>
        <div className="codex-line">
          <button className="chat-back" disabled={locked} onClick={()=>flow.select('')}><IconArrowLeft size={14}/>대화 목록</button>
          <small>{flow.creating?'새 대화':target?.info}</small>
        </div>
        {flow.creating?<><label className="codex-field"><span>대화 제목</span><input aria-label="대화 제목" placeholder="어떤 일을 이어갈까요?" value={flow.title} maxLength={80} disabled={locked}
          onChange={e=>{flow.title=e.currentTarget.value;flow.notify();}}/></label>
          <label className="codex-field"><span>모델</span><select aria-label="Claude 모델" disabled={locked} value={flow.alias}
            onChange={e=>{flow.alias=e.currentTarget.value as keyof typeof aliases;flow.notify();}}>
            {Object.entries(aliases).map(([k,name])=><option key={k} value={k}>{name}</option>)}</select></label>
        </>:<p><strong><bdi>{target?.title}</bdi></strong></p>}
        {flow.agent?<div className="codex-line"><span>작업자</span><strong>{flow.agent.name}</strong></div>:
          <label className="codex-field"><span>작업자 이름</span><input aria-label="작업자 이름" maxLength={40} value={flow.name} disabled={locked}
            onChange={e=>{flow.name=e.currentTarget.value;flow.notify();}}/></label>}
        {claude&&<p>글과 PDF 추출문 지원 · 도구 사용 안 함</p>}
        <p>요청은 대화에 남고 답변은 방 전체에 보입니다.</p>
        {change&&<p className="codex-caution">{plan?.change&&plan.change+' → '}{flow.agent?.name}{plan?.release&&' · 기존 역할 해제'}</p>}
      </section>}
    </div>
    <div className="codex-footer">
      {flow.error?<p role="alert">{flow.error}</p>:flow.info?<p role="status">{flow.info}</p>:
        flow.selected&&!retry&&flow.reason?<p role="status">{flow.reason}</p>:null}
      <div className="codex-line">
        {needsLogin?<><button className="codex-refresh" disabled={locked} onClick={()=>refresh()}>계정 확인</button>
          <Button loading={flow.busy} disabled={!!watch&&!flow.error} onClick={()=>refresh(mismatch?'reauth':true)}>{mismatch?'원래 계정으로 로그인':watch&&!flow.error?'승인 대기 중':demo?'예시 로그인':'PC 브라우저 로그인'}</Button></>:
          <><span>{room?.name||'작업실 미선택'}</span>
            {flow.selected?<Button loading={flow.busy} disabled={!retry&&!!flow.reason} onClick={action}>{primary}</Button>:
            <button className="codex-refresh" disabled={locked} onClick={onClose}>닫기</button>}</>}
      </div>
    </div>
  </Drawer>;
}
