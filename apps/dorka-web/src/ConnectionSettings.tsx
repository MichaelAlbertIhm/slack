import React, {useState} from 'react';
import {Badge, Button, Group, Radio, Select, Stack, Text, TextInput} from '@mantine/core';
import {useLocalStorage} from '@mantine/hooks';
import {SummaryRow} from './SummaryRow';

type Local = {id:string;name:string;url:string;models:string[];model:string};
export function ConnectionSettings({connected,onClaudeChange,onDone}:{connected:boolean;
  onClaudeChange:(value:boolean)=>void;onDone:()=>void}) {
  const [locals,setLocals]=useLocalStorage<Local[]>({key:'dorka-design-connections-v1',defaultValue:[
    {id:'local-1',name:'로컬 모델',url:'http://127.0.0.1:1234/v1',models:['example/local-model'],model:'example/local-model'}]});
  const [selected,setSelected]=useState('local-1');
  const [open,setOpen]=useState<string|null>(null);
  const [modelInput,setModelInput]=useState('');
  const [urlEdit,setUrlEdit]=useState<string|null>(null);
  const [error,setError]=useState('');
  const local=locals.find(c=>c.id===selected);
  const update=(change:Partial<Local>)=>setLocals(locals.map(c=>c.id===selected?{...c,...change}:c));
  const select=(id:string)=>{if(!saveUrl())return;setSelected(id);setOpen(null);setModelInput('');setError('');};
  function saveUrl() {
    if(urlEdit===null||!local)return true;
    try {
      const value=new URL(urlEdit);
      if(!['http:','https:'].includes(value.protocol)||value.username||value.password||value.search||value.hash)throw new Error();
      update({url:urlEdit.trim()});setUrlEdit(null);setError('');return true;
    } catch {setError('http(s) 주소를 입력하세요. 계정 정보나 키가 포함된 주소는 저장하지 않습니다.');return false;}
  }
  function changeRow(next:string|null) {if(saveUrl())setOpen(next);}
  function addConnection() {
    if(!saveUrl())return;
    const id=`local-${Date.now()}`;setLocals([...locals,{id,name:'새 로컬 연결',url:'',models:[],model:''}]);
    setSelected(id);setOpen('name');setModelInput('');setError('');
  }
  function addModel() {
    const model=modelInput.trim();if(!local||!model)return;
    update({models:[...new Set([...local.models,model])],model});setModelInput('');
  }
  return <div className="connection-settings">
    <div className="connection-body">
      <div className="connection-mobile-select"><Select aria-label="연결 선택" data={[{value:'Codex',label:'Codex'},{value:'Claude',label:'Claude'},...locals.map(c=>({value:c.id,label:c.name||'이름 없는 연결'}))]} value={selected} onChange={id=>{if(id)select(id);}} allowDeselect={false}/><button className="connection-add" onClick={addConnection}>+ 새 연결</button></div>
      <nav className="connection-list" aria-label="연결 목록"><Text size="xs" c="dimmed" mb={8}>연결</Text>
        {['Codex','Claude'].map(provider=><button key={provider} className="connection-item" aria-current={selected===provider?'true':undefined} onClick={()=>select(provider)}><span>{provider}</span><small>샘플 계정</small></button>)}
        {locals.map(c=><button key={c.id} className="connection-item" aria-current={selected===c.id?'true':undefined} onClick={()=>select(c.id)}><span>{c.name||'이름 없는 연결'}</span><small>{c.url?c.url.replace(/^https?:\/\//,'').split('/')[0]:'주소 필요'}</small></button>)}
        <button className="connection-add" onClick={addConnection}>+ 새 연결</button>
      </nav>
      <div className="connection-detail">
        <div className="connection-heading"><Text size="sm" fw={500}>{local?.name||selected}</Text><Badge size="xs" variant="light" color="gray">시안</Badge></div>
        <div className="summary-list">
          {local?<>
            <SummaryRow name="name" label="연결 이름" value={local.name||'이름 없음'} open={open} onOpen={changeRow}><TextInput aria-label="연결 이름" autoFocus value={local.name} maxLength={80} onChange={e=>update({name:e.currentTarget.value})}/></SummaryRow>
            <SummaryRow name="url" label="기본 URL" value={local.url||'주소 입력'} open={open} onOpen={changeRow}><TextInput aria-label="기본 URL" autoFocus value={urlEdit??local.url} placeholder="http://127.0.0.1:1234/v1" onChange={e=>setUrlEdit(e.currentTarget.value)} onBlur={saveUrl} error={error||undefined}/></SummaryRow>
            <SummaryRow name="key" label="API 키" value="시안에서 입력하지 않음" open={open} onOpen={changeRow}><Text size="sm" c="dimmed">이 미리보기에서는 키를 입력하거나 저장하지 않습니다. 실제 연결에서는 호스트의 보안 저장소를 사용합니다.</Text></SummaryRow>
            <SummaryRow name="model" label="모델" value={local.model||'모델 선택'} open={open} onOpen={changeRow}><Stack gap={16}>
              <Radio.Group aria-label="모델 선택" value={local.model} onChange={model=>update({model})}><Stack gap={8}>{local.models.map(model=><Radio key={model} value={model} label={model}/>)}</Stack></Radio.Group>
              <Group gap={8} wrap="nowrap" className="model-add"><TextInput aria-label="모델 ID 직접 추가" placeholder="모델 ID 직접 추가" value={modelInput} maxLength={200} onChange={e=>setModelInput(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();addModel();}}}/><Button variant="default" disabled={!modelInput.trim()} onClick={addModel}>추가</Button></Group>
            </Stack></SummaryRow>
          </>:<>
            <SummaryRow name="account" label="계정" value="샘플 계정" open={open} onOpen={changeRow}><Text size="sm">화면 구성 확인용 계정입니다. 실제 제공자 로그인은 실행하지 않습니다.</Text></SummaryRow>
            <SummaryRow name="status" label="연결 상태" value={selected==='Claude'&&!connected?'샘플 연결 해제됨':'샘플 연결됨'} open={open} onOpen={changeRow}>{selected==='Claude'?<Button variant="default" onClick={()=>onClaudeChange(!connected)}>{connected?'샘플 연결 해제':'샘플 연결'}</Button>:<Text size="sm" c="dimmed">Codex 연결 화면의 시안입니다. 준비 상태를 실제로 조회하지 않습니다.</Text>}</SummaryRow>
          </>}
        </div>
        <Text className="connection-note" size="xs" c="dimmed">입력한 공개 설정만 이 브라우저에 보관합니다. 실제 인증·모델 조회·호출은 하지 않습니다.</Text>
      </div>
    </div>
    <footer className="connection-footer"><Text size="xs" c="dimmed">디자인 미리보기</Text><Button onClick={()=>{if(saveUrl())onDone();}}>완료</Button></footer>
  </div>;
}
