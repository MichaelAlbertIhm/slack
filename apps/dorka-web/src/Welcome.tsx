import {onInputEnter} from './enter';
import {useState} from 'react';
import {Button,Modal,TextInput} from '@mantine/core';
import {IconFolder,IconPlus,IconRocket,IconRefresh} from '@tabler/icons-react';
import {ApiError} from './api';
import type {Workspace} from './workspace';

type StartProps={model:Workspace;choose?:()=>void;error:string;retry:()=>void;onCreate:()=>void;onImport:()=>void};
export function Welcome({model,error,retry,onCreate,onImport,choose}:StartProps){
  if(!model.busy&&model.chooseRoom&&!!model.state?.rooms.length)return <section className="first-room">
    <p role="status">{error||(choose?'이전 작업실을 열 수 없습니다.':'이전 작업실을 열 수 없어 왼쪽 목록에서 선택해 주세요.')}</p>
    {choose&&<Button onClick={choose}>대화 목록 열기</Button>}
  </section>;
  if(error)return <section className="first-room" role="alert">
    <p>{error}</p>
    <Button variant="light" disabled={model.busy} leftSection={<IconRefresh size={14}/>} onClick={retry}>다시 불러오기</Button>
  </section>;
  if(model.creating&&!model.busy)return <section className="first-room">
    <strong>{model.creating.name}</strong><Button onClick={onCreate}>생성 결과 확인</Button>
  </section>;
  if(!model.state||model.busy||model.state.rooms.length)return <p className="first-room" role="status">작업실을 불러오는 중…</p>;
  return <section className="first-room" aria-labelledby="start-heading">
    <IconRocket size={24} aria-hidden/>
    <h2 id="start-heading">어디서 시작할까요?</h2>
    <div className="start-actions">
      <Button leftSection={<IconPlus size={15}/>} onClick={onCreate}>첫 작업실 만들기</Button>
      <Button leftSection={<IconFolder size={15}/>} variant="light" onClick={onImport}>PC 기록 가져오기</Button>
    </div>
    <p>Codex·Claude 기록으로 프로젝트별 작업실을 만듭니다.</p>
  </section>;
}

type DialogProps={model:Workspace;opened:boolean;onClose:()=>void;onExpired:()=>void};
export function NewRoomDialog({model,opened,onClose,onExpired}:DialogProps){
  const [name,setName]=useState(model.creating?.name??'');
  const [error,setError]=useState('');
  const pending=model.creating;
  const submit=async()=>{
    setError('');
    try{
      if(await model.createRoom(pending?.name??name)){
        setName('');onClose();
      }else setError('현재 초안을 저장한 뒤 다시 시도하세요.');
    }catch(e){
      if(e instanceof ApiError&&(e.status===401||e.code==='account_changed'))onExpired();
      else setError(e instanceof Error?e.message:'작업실을 열지 못했습니다.');
    }
  };
  return <Modal opened={opened} onClose={()=>{if(!model.busy)onClose();}} title="새 작업실" centered
    size={368} closeButtonProps={{'aria-label':'새 작업실 닫기',disabled:model.busy}}>
    <div className="room-form" role="group" aria-label="작업실 만들기">
      <TextInput data-autofocus aria-label="이름" placeholder="작업실 이름" maxLength={80} required
        enterKeyHint="done" onKeyDown={onInputEnter(submit,model.busy||(!pending&&!name.trim()))} readOnly={!!pending||model.busy} value={pending?.name??name} onChange={e=>{setName(e.currentTarget.value);setError('');}}/>
      {pending&&!model.busy?<p role="status">{pending.id?'이미 만들었습니다. 작업실 열기만 다시 시도합니다.':'응답을 받지 못했습니다. 같은 요청으로 확인합니다.'}</p>:
        error&&<p role="alert">{error}</p>}
      <Button type="button" onClick={()=>void submit()} loading={model.busy} disabled={!pending&&!name.trim()}>{pending?.id?'작업실 열기':pending?'같은 요청으로 확인':'만들기'}</Button>
    </div>
  </Modal>;
}
