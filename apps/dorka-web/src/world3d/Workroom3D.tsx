import {useEffect,useRef,useState} from 'react';
import {Button,Modal,Text,VisuallyHidden} from '@mantine/core';
import {useReducedMotion} from '@mantine/hooks';
import type {Room} from '../api';
import {workerStatus,type Zone} from './engine/status';
import type {OpenStage} from './open';
import './workroom3d.css';

export function Workroom3D({room,opened,onClose,onSelect,mobile}:{room:Room;opened:boolean;onClose:()=>void;onSelect:(id:string)=>void;mobile:boolean}){
  return <Modal className="workroom3d-modal" opened={opened} onClose={onClose} title="작업실 보기" size="94vw" centered fullScreen={mobile}
    closeButtonProps={{'aria-label':'작업실 닫기'}}><Scene room={room} onSelect={onSelect} mobile={mobile}/></Modal>;
}
const zones:[Zone|'',string][]=[['','전체'],['development','개발실'],['research','분석실'],['review','검토실'],['meeting','회의실'],['lounge','라운지'],['operations','운영실']];

function Scene({room,onSelect,mobile}:{room:Room;onSelect:(id:string)=>void;mobile:boolean}){
  const canvas=useRef<HTMLCanvasElement>(null),views=useRef<HTMLDivElement>(null),labels=useRef(new Map<string,HTMLButtonElement>()),select=useRef(onSelect);
  const [stage,setStage]=useState<OpenStage>();
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const still=useReducedMotion();
  const cast=room.members.filter(m=>m.kind==='agent').map(({profile:a})=>({id:a.id,name:a.name,character:a.character_id,status:workerStatus(room,a.id,a.role)}));
  select.current=onSelect;
  const crowd=(zone:string)=>cast.filter(a=>a.status.zone===zone).length;
  const urgent=(zone:string)=>cast.filter(a=>a.status.zone===zone&&a.status.clip==='blocked').length;
  // The whole deck is too small to read on a phone, so start where somebody needs the viewer, or else in the busiest room.
  const weight=(zone:string)=>urgent(zone)*100+crowd(zone);
  const [view,setView]=useState<Zone|''>(()=>mobile?zones.slice(1).reduce((a,b)=>weight(b[0])>weight(a[0])?b:a)[0]:'');
  useEffect(()=>{
    let closed=false,current:OpenStage|undefined;
    setFailed(false);
    import('./open').then(({openStage})=>{
      if(closed||!canvas.current)return;
      current=openStage(canvas.current,{onSelect:id=>select.current(id),reducedMotion:still});
      setStage(current);
    }).catch(error=>{console.error(error);if(!closed)setFailed(true);});
    return()=>{closed=true;setStage(undefined);current?.dispose();};
    // Later changes of `still` go through setReducedMotion.
  },[attempt]);
  useEffect(()=>{stage?.setReducedMotion(still);},[stage,still]);
  useEffect(()=>{
    if(!stage)return;
    stage.sync(room.room.id,cast.map(a=>({id:a.id,character:a.character,clip:a.status.clip,zone:a.status.zone})));
    for(const a of cast)stage.label(a.id,labels.current.get(a.id)??null);
  });
  useEffect(()=>{stage?.focus(view);},[stage,view]);
  // The row of rooms is wider than a phone.
  useEffect(()=>{views.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({inline:'center',block:'nearest'});},[view]);
  return <div className="workroom3d">
    <canvas key={attempt} ref={canvas} aria-hidden/>
    <div className="workroom3d-labels" data-ready={!!stage||failed||undefined} data-list={failed||undefined} data-crowded={(view?crowd(view)>3:cast.length>5)||undefined}>{cast.map(a=><button type="button" key={a.id} data-urgent={a.status.clip==='blocked'||undefined}
      ref={element=>{if(element)labels.current.set(a.id,element);else{labels.current.delete(a.id);stage?.label(a.id,null);}}}
      onClick={()=>onSelect(a.id)} aria-label={`${a.name} 프로필 · ${a.status.label}`}>
      <strong>{a.name}</strong><span style={{color:a.status.color}}>{a.status.label}</span></button>)}</div>
    {!failed&&<div ref={views} className="workroom3d-views" role="group" aria-label="구역 보기">{zones.map(([id,name])=><button type="button" key={id}
      aria-pressed={view===id} data-urgent={urgent(id)>0||undefined} onClick={()=>{setView(id);stage?.focus(id);}}>{name}{id&&crowd(id)>0?<small>{crowd(id)}</small>:null}{urgent(id)>0&&<VisuallyHidden> 확인 필요 {urgent(id)}명</VisuallyHidden>}</button>)}</div>}
    {!stage&&!failed&&<Text className="workroom3d-note" role="status" size="sm">작업실을 여는 중…</Text>}
    {failed&&<div className="workroom3d-note" role="alert"><Text size="sm">이 브라우저에서 3D 화면을 열지 못했습니다. 작업자 상태는 목록으로 볼 수 있습니다.</Text>
      <Button variant="light" size="xs" onClick={()=>setAttempt(n=>n+1)}>다시 열기</Button></div>}
    {!cast.length&&<Text className="workroom3d-note" size="sm">이 작업실에 배치된 에이전트가 없습니다.</Text>}
  </div>;
}
