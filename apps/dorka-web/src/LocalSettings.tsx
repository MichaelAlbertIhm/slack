import {useEffect,useRef,useState} from 'react';
import {Button,Drawer,Modal,TextInput} from '@mantine/core';
import {IconBrandOpenai,IconMessages,IconCheck,IconChevronRight,IconDatabase,IconSearch} from '@tabler/icons-react';
import type {ApiKind} from './api';
import {host,LocalSetup,providers,uniqueModels} from './local-model';
import {providerName} from './crew';
import type {Workspace} from './workspace';
import './local-settings.css';

export function ModelChooser({model,opened,onClose,onCodex,onChat,onLocal}:{model:Workspace;opened:boolean;onClose:()=>void;onCodex:()=>void;onChat:(service:'claude'|'orca')=>void;onLocal:(kind:ApiKind)=>void}){
  const count=model.state?.connections.length??0;
  return <Modal size={360} centered opened={opened} title="계정·대화 연결" onClose={onClose} closeButtonProps={{'aria-label':'계정·대화 연결 닫기'}}>
    <div className="model-chooser">
      <button onClick={onCodex} aria-label="Codex 연결" aria-description="계정과 대화 선택"><IconBrandOpenai size={17}/>Codex<small>{count?'저장된 연결 '+count+'개':'로그인 · 대화 선택'}</small><IconChevronRight size={14}/></button>
      {model.state?.claude_code&&<button onClick={()=>onChat('claude')} aria-label="Claude Code 연결"><span className="provider-mark" data-provider="anthropic">C</span>Claude Code<small>로그인 · 내 대화</small><IconChevronRight size={14}/></button>}
      {model.state?.can_connect_orca&&<button onClick={()=>onChat('orca')} aria-label="Orca 대화 선택"><IconMessages size={17}/>Orca<small>이 PC의 대화</small><IconChevronRight size={14}/></button>}
      <details><summary>고급 · API 설정</summary>
      {(['openai_compatible','anthropic','gemini'] as const).map(kind=>{
        const saved=model.state?.local_connections?.filter(c=>(c.api_kind??'openai_compatible')===kind).length;
        const name=providers[kind].name;
        return <button key={kind} onClick={()=>onLocal(kind)} aria-label={name+' 연결'} aria-describedby={'provider-'+kind}>
          {kind==='openai_compatible'?<IconDatabase size={17}/>:<span className="provider-mark" data-provider={kind}>{kind==='anthropic'?'C':'G'}</span>}
          {name}<small id={'provider-'+kind}>{kind==='openai_compatible'?'OpenAI 호환':'API 키 · 외부'}{saved?' · '+saved+'개':''}</small><IconChevronRight size={14}/></button>;
      })}
      </details>
    </div>
  </Modal>;
}

type Props={kind:ApiKind;model:Workspace;demo:boolean;onClose:()=>void;onPlaced:(id:string)=>void};
export function LocalSettings({kind,model,demo,onClose,onPlaced}:Props){
  const [,draw]=useState(0);
  const [flow]=useState(()=>new LocalSetup(model,demo,()=>draw(n=>n+1),kind));
  const provider=flow.provider.name;
  const [query,setQuery]=useState('');
  const [text,setText]=useState('');
  const [discard,setDiscard]=useState(false);
  const [dirty,setDirty]=useState(false);
  const secret=useRef<HTMLInputElement>(null);
  const [pickAfter,setPickAfter]=useState('');
  const [rebind,confirmRebind]=useState('');
  const [picking,setPicking]=useState(false);
  const edit=(modelsOnly=false)=>{
    confirmRebind('');setPicking(modelsOnly);
    flow.edit();setText(flow.editing!.models.join('\n'));setQuery('');setDiscard(false);setDirty(false);
  };
  const choose=(id:string)=>{
    confirmRebind('');flow.select(id);setPickAfter('');setPicking(false);setDiscard(false);setDirty(false);
    if(!id)edit();
  };
  useEffect(()=>{
    const pending=flow.placing?.payload.local_model;
    const existing=flow.list.find(c=>c.id===pending?.connection_id);
    choose((existing??flow.list[0])?.id??'');
  },[flow]);
  const close=()=>{
    if(flow.busy)return;
    if(flow.editing&&dirty){setDiscard(true);return;}
    if(secret.current)secret.current.value='';
    onClose();
  };
  const f=flow.editing,c=flow.current;
  const locked=flow.busy||!!flow.placing;
  const run=(action:()=>Promise<unknown>)=>void flow.run(action);
  const manual=uniqueModels(text);
  const found=flow.check?.kind==='models'&&flow.check.status==='completed'?flow.check.result.models??[]:[];
  useEffect(()=>{
    if(!pickAfter||flow.busy||f||flow.check?.id!==pickAfter||flow.check.status==='running')return;
    setPickAfter('');
    if(found.length&&!flow.stale)edit(true);
  },[pickAfter,flow.busy,flow.check?.status,flow.check?.id,f]);
  const filtered=found.filter(m=>m.toLowerCase().includes(query.trim().toLowerCase()));
  const placements=flow.affected;
  const mutating=flow.worker!=='new'&&!flow.bound;
  const missing=placements.filter(a=>a.binding.model&&!manual.includes(a.binding.model));
  const probe=flow.check;
  const retry=flow.placing?.payload.local_model;
  const save=()=>run(async()=>{
    if(!f||picking&&!manual.length)return;
    f.models=manual;
    const requestModels=!manual.length&&!f.id;
    await flow.save(secret.current?.value??'');
    setDirty(false);setDiscard(false);
    if(requestModels){await flow.probe('models');setPickAfter(flow.check?.id??'');}
  });
  const place=()=>run(async()=>{
    const id=await flow.place(rebind);
    if(id)onPlaced(id);
  });
  const toggle=(id:string)=>{
    const next=manual.includes(id)?manual.filter(m=>m!==id):[...manual,id];
    setDirty(true);setDiscard(false);flow.error='';setText(next.join('\n'));
    if(next.includes(id))flow.model=id;
  };
  const update=(action:()=>void)=>{action();setDirty(true);setDiscard(false);flow.error='';flow.notify();};
  const list=<nav className="local-list" aria-label={'저장된 '+provider+' 연결'}>
    {flow.list.map(item=><button key={item.id} disabled={locked||!!f} onClick={()=>choose(item.id)}
       title={item.base_url} aria-current={item.id===flow.selected}>
      <strong>{item.name}</strong><span>{host(item.base_url)}</span><small>{demo?'샘플':item.has_key?'키 저장':'키 없음'}</small>
    </button>)}
    <button disabled={locked||!!f} onClick={()=>choose('')}>+ 새 연결</button>
  </nav>;
  return <Drawer opened title={provider+(demo?' · 체험판':' 연결')} size={flow.list.length?760:490} position="right"
    closeButtonProps={{'aria-label':provider+' 닫기',disabled:flow.busy}} onClose={close} closeOnClickOutside={!flow.busy&&!discard}
    classNames={{content:'local-sheet',body:'local-body'}}>
    <div className="local-layout" data-list={!!flow.list.length}>
      {!!flow.list.length&&list}
      <div className="local-pane">
        <div className="local-scroll" aria-busy={flow.busy}>
          {demo&&<p className="local-demo">예시 데이터만 사용 · 실제 호출 및 과금 없음</p>}
          {!demo&&flow.cloud&&<p className="local-warn">응답 테스트·작업 요청은 외부 API 요금이 발생할 수 있습니다.</p>}
          {!!flow.list.length&&!f&&<select className="local-picker" aria-label="저장된 연결" disabled={locked}
            value={flow.selected} onChange={e=>choose(e.currentTarget.value)}>
            {flow.list.map(x=><option key={x.id} value={x.id}>{x.name} · {host(x.base_url)} · {demo?'샘플':x.has_key?'키 저장':'키 없음'}</option>)}
            <option value="">+ 새 연결</option>
          </select>}
          {retry?<p role="status">{flow.placing?.name} · {retry.model} 배치 결과를 확인하세요.</p>:
            !f&&flow.stale?<p role="alert">저장된 연결이 변경되었습니다. 다시 확인하세요.</p>:
            flow.placing?<p role="alert">작업자 배치에서 이전 요청을 확인해 주세요.</p>:f?<section className="local-editor">
            <div className="local-line"><strong>{picking?'사용할 모델 선택':f.id?'연결 편집':'새 연결'}</strong>
              {!!flow.list.length&&<button disabled={locked} onClick={()=>{if(dirty)setDiscard(true);else choose(f.id||flow.list[0].id);}}>취소</button>}
            </div>
            {!picking&&<><label><span>이름</span><input value={f.name} maxLength={80} disabled={locked} onChange={e=>update(()=>f.name=e.currentTarget.value)}/></label>
            {!flow.cloud&&<><label><span>기본 URL</span><input type="url" readOnly={demo} value={f.base_url} disabled={locked} autoCapitalize="none" autoComplete="off" spellCheck={false}
              placeholder="http://localhost:11434/v1" maxLength={1000} onChange={e=>update(()=>f.base_url=e.currentTarget.value)}/></label>
            {!demo&&<p>localhost는 Dorka를 실행하는 PC입니다.</p>}</>}
            {!demo&&<>
              <label><span>API 키</span><input type="password" autoComplete="new-password" disabled={locked||f.clear} ref={secret}
                placeholder={f.hasKey?'비워 두면 기존 키 유지':flow.cloud?'필수 · 기기에 암호화 저장':'선택 사항'} maxLength={4096} spellCheck={false} onChange={()=>update(()=>{})}/></label>
              {f.hasKey&&!flow.cloud&&<label className="local-key"><input type="checkbox" disabled={locked} checked={f.clear}
                onChange={e=>update(()=>{f.clear=e.currentTarget.checked;if(secret.current)secret.current.value='';})}/>저장된 키 삭제</label>}
            </>}
            </>}
            <details className="model-manual" key={picking?'pick':'edit'}>
              <summary>{manual.length?'선택한 모델 '+manual.length+'개 · ID 편집':'모델 ID 직접 입력'}</summary>
              <small>한 줄에 하나씩 입력하세요. 검색 결과에 없는 모델도 포함됩니다.</small>
            <textarea aria-label="모델 ID" rows={3} placeholder={f.id?'모델 ID 직접 입력':'비워 두면 저장 후 모델을 조회합니다.'}
              value={text} disabled={locked} spellCheck={false} autoCapitalize="none" onChange={e=>update(()=>setText(e.currentTarget.value))}/>
            </details>
            {found.length>0&&<>
              <div className="local-line"><strong>조회한 모델 {found.length}</strong><small>선택 후 저장</small></div>
              {found.length>5&&<TextInput aria-label="모델 검색" placeholder="모델 검색" leftSection={<IconSearch size={14}/>}
                value={query} onChange={e=>setQuery(e.currentTarget.value)}/>}
              {filtered.map(m=><button className="local-model-row" disabled={locked} key={m} onClick={()=>toggle(m)} aria-pressed={manual.includes(m)}>
                <span>{m}</span>{manual.includes(m)&&<IconCheck size={14}/>}
              </button>)}
              {!filtered.length&&<p>일치하는 모델이 없습니다.</p>}
            </>}
            {placements.length>0&&<p className="local-warn">변경 대상 · {placements.map(a=>a.name).join(', ')}</p>}
          </section>:c?<section>
            <div className="local-line"><strong title={c.base_url}>{flow.cloud?c.name:c.base_url}</strong><button disabled={locked} onClick={()=>edit()}>연결 편집</button></div>
            <div className="local-line"><strong>저장된 모델 {c.models.length}</strong>
              <button disabled={locked||flow.running} onClick={()=>run(async()=>{await flow.probe('models');setPickAfter(flow.check?.id??'');})}>모델 조회</button>
            </div>
            {found.length>0&&<button className="local-discovery" disabled={locked} onClick={()=>edit(true)}>
              조회한 모델 {found.length}개에서 선택<IconChevronRight size={14}/></button>}
            {c.models.length?<select aria-label="사용할 모델" value={flow.selectedModel} disabled={locked}
              onChange={e=>{confirmRebind('');flow.chooseModel(e.currentTarget.value);}}>
              <option disabled value="">모델 선택</option>
              {c.models.map(m=><option key={m} value={m}>{m}</option>)}
            </select>:!found.length&&!flow.running&&<p>모델을 조회하거나 연결 편집에서 ID를 등록하세요.</p>}
            {flow.selectedModel&&<>
              <div className="local-line"><small data-ok={flow.verified}>{demo?'샘플 모델':flow.verified?'응답 확인됨':
                probe?.kind==='test'&&probe.model===flow.model&&probe.status==='failed'?'테스트 실패':'응답 미확인'}</small>
                <button disabled={locked||flow.running} onClick={()=>run(()=>flow.probe('test'))}>응답 테스트</button>
              </div>
              {flow.canPlace&&<>
                <div className="local-line"><strong>작업자</strong><small>{model.room?.room.name}</small></div>
                <select aria-label={flow.cloud?provider+' 작업자':'로컬 모델 작업자'} value={flow.staleWorker?'':flow.worker} disabled={locked}
                  onChange={e=>{confirmRebind('');flow.chooseWorker(flow.workers.find(a=>a.id===e.currentTarget.value));}}>
                  {flow.staleWorker&&<option value="" disabled>작업자 다시 선택</option>}
                  <option value="new">+ 새 작업자</option>
                  {flow.workers.map(a=><option key={a.id} value={a.id}>{a.name} · {a.role} · {providerName(a)}</option>)}
                </select>
                {flow.worker==='new'&&<TextInput aria-label={flow.cloud?provider+' 작업자 이름':'로컬 작업자 이름'} maxLength={40} disabled={locked}
                  value={flow.workerName} onChange={e=>flow.nameWorker(e.currentTarget.value)}/>}
                {mutating&&<p className="local-warn">이 작업자가 참여한 모든 방에 적용됩니다.</p>}
                {!flow.cloud&&!!flow.workerAgent?.shared&&<p className="local-warn">공유 작업자는 다른 참여자도 요청할 수 있습니다.</p>}
              </>}
            </>}
            {probe&&probe.status!=='completed'&&<p role="status">{probe.status==='running'?'확인 중…':probe.result.message}</p>}
            {demo&&probe?.kind==='test'&&flow.verified&&<p role="status">샘플 응답 확인 · 실제 호출 없음</p>}
          </section>:<p role="status">연결 목록을 다시 확인하세요.</p>}
        </div>
        <footer className="local-footer">
          {flow.error?<p role="alert">{flow.error}</p>:flow.staleEdit?<p role="alert">다른 화면에서 변경됐습니다. 편집을 취소하고 다시 여세요.</p>:
            f&&missing.length?<p role="alert">{missing.map(a=>a.name).join(', ')} 사용 모델은 제외할 수 없습니다.</p>:
            flow.notice&&<p role="status">{flow.notice}</p>}
          {rebind&&rebind===flow.rebindKey&&!retry&&!flow.stale&&!flow.staleWorker?<section className="local-rebind">
            <p className="local-warn" role="status"><bdi>{flow.workerAgent?.name}</bdi> · 참여한 모든 작업실에 적용</p>
            <p><bdi>{flow.workerAgent?.binding.model||providerName(flow.workerAgent!)}</bdi> → <bdi>{c?.name} · {flow.model}</bdi></p>
            <div><Button variant="default" disabled={locked} onClick={()=>confirmRebind('')}>취소</Button>
              <Button color="orange" variant="light" loading={flow.busy} disabled={locked} onClick={place}>전체 연결 변경</Button></div>
          </section>:discard?<div><button onClick={()=>setDiscard(false)}>계속 편집</button>
            <Button variant="light" color="orange" onClick={()=>{if(flow.list.length)choose(f?.id||flow.list[0].id);else {if(secret.current)secret.current.value='';onClose();}}}>수정 취소</Button></div>:
            retry?<div><span>같은 배치 요청</span><Button loading={flow.busy} onClick={place}>결과 확인</Button></div>:
            f?<div><span>{host(f.base_url)||'OpenAI 호환 API'}</span><Button loading={flow.busy}
              disabled={flow.staleEdit||(picking&&!manual.length)||!host(f.base_url)||!f.name.trim()||!!missing.length}
              onClick={save}>{!f.id&&!manual.length?'저장 후 모델 조회':'설정 저장'}</Button></div>:
            flow.stale?<div><span>연결 변경됨</span><Button onClick={()=>choose(c?.id??flow.list[0]?.id??'')}>다시 열기</Button></div>:
            flow.selectedModel&&flow.canPlace?<div><span>{flow.model}</span><Button loading={flow.busy}
              disabled={flow.staleWorker||!!flow.placing||flow.worker==='new'&&!flow.workerName.trim()}
              onClick={()=>flow.rebindKey?confirmRebind(flow.rebindKey):place()}>
              {flow.bound&&flow.member?'프로필 열기':mutating?'연결 변경 검토':'이 방에 배치'}</Button></div>:
              <div><span>{!flow.canPlace?'배치는 작업실 관리자만 가능':'저장한 모델을 선택하세요'}</span>
                <Button variant="light" onClick={close}>닫기</Button></div>}
        </footer>
      </div>
    </div>
  </Drawer>;
}
