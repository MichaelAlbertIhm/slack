import {useLayoutEffect,useRef,useState} from 'react';
import {ScrollArea} from '@mantine/core';
import {IconMenu2,IconSearch,IconX} from '@tabler/icons-react';
import {ChatCard} from './WorkCards';
import {filterRooms} from './identity';
import type {RoomSummary} from './api';
import './room-list.css';

export type RoomTrail={
  query:string;first?:string;offset?:number;scroll?:number;
  focus?:{input:true;start:number;end:number}|{room:string};
};
type Props={
  trail:RoomTrail;rooms:RoomSummary[];tags:Map<string,string>;active:string;
  enabled:boolean;busy:boolean;onOpen:(id:string)=>void;
};

export function RoomList({trail,rooms,tags,active,enabled,busy,onOpen}:Props){
 const [actions,showActions]=useState(false);
 const [query,set]=useState(trail.query);
 const [resume]=useState(()=>trail.focus);
 const pane=useRef<HTMLDivElement>(null);
 const box=useRef<HTMLInputElement>(null);
 const root=useRef<HTMLDivElement>(null);
 const filtered=filterRooms(rooms,tags,query);
 const searchable=rooms.length>5||!!query;
 const cards=()=>Array.from(pane.current?.querySelectorAll<HTMLButtonElement>('[data-room]')??[]);
 const remember=()=>{
   const el=pane.current;
   if(!el?.clientHeight)return;
   const top=el.getBoundingClientRect().top;
   const first=cards().find(row=>row.getBoundingClientRect().bottom>top);
   trail.first=first?.dataset.room;
   trail.scroll=el.scrollTop;
   trail.offset=first?first.getBoundingClientRect().top-top:0;
 };
 const focusSearch=()=>{
   const input=box.current;
   if(input&&document.activeElement===input)trail.focus={input:true,start:input.selectionStart??0,end:input.selectionEnd??0};
 };
 const search=(value:string)=>{
   set(value);trail.query=value;trail.first=undefined;trail.scroll=0;
   if(pane.current)pane.current.scrollTop=0;
   focusSearch();
 };
 // Only carry explicit navigation focus across the breakpoint. Moving to the
 // composer, opening another dialog or selecting a room cancels that intent.
 useLayoutEffect(()=>{
   if(!enabled){trail.focus=undefined;return;}
   const el=pane.current;
   if(!el)return;
   const saved=trail.focus;
   const restore=()=>{
     const row=cards().find(b=>b.dataset.room===trail.first);
     if(row)el.scrollTop+=row.getBoundingClientRect().top-el.getBoundingClientRect().top-(trail.offset??0);
     else el.scrollTop=trail.scroll??0;
   };
   restore();
   const frame=requestAnimationFrame(()=>{
     restore();
     if(!saved||!trail.focus||!el.clientHeight)return;
     const current=document.activeElement;
     if(current&&current!==document.body&&!current.closest('.mantine-Drawer-header')&&!root.current?.contains(current))return;
     if('input' in saved&&box.current){
       const input=box.current;
       input.focus({preventScroll:true});
       input.setSelectionRange(saved.start,saved.end);
     }else{
       const target='room' in saved?cards().find(b=>b.dataset.room===saved.room):undefined;
       (target??root.current)?.focus({preventScroll:true});
       target?.scrollIntoView({block:'nearest'});
     }
   });
   const outside=(e:Event)=>{
     if(e.target instanceof Node&&!root.current?.contains(e.target))trail.focus=undefined;
   };
   document.addEventListener('pointerdown',outside,true);
   return ()=>{
     cancelAnimationFrame(frame);
     document.removeEventListener('pointerdown',outside,true);
   };
 },[enabled,trail]);
 const tools=<button className="room-tools" aria-label="작업실 메뉴" aria-expanded={actions} onClick={()=>showActions(v=>!v)}><IconMenu2 size={16}/></button>;
 return <div ref={root} className="room-list" data-actions={actions} role="navigation" aria-label="작업실 목록" tabIndex={-1}
   onBlurCapture={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))trail.focus=undefined;}}
   onFocusCapture={e=>{
     if(e.target===box.current){showActions(false);focusSearch();return;}
     const room=e.target.dataset.room;
     trail.focus=room&&e.target.matches(':focus-visible')?{room}:undefined;
   }}>
   {searchable?<div className="room-lookup">
     {tools}
     <IconSearch size={14} aria-hidden/>
     <input type="search" data-autofocus={resume&&'input' in resume||undefined} aria-label="작업실 검색" ref={box} placeholder="검색" autoComplete="off" value={query}
       onChange={e=>search(e.target.value)} onSelect={focusSearch}
       onKeyDown={e=>{
         if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return;
         if(e.key==='Escape'&&query){e.stopPropagation();e.preventDefault();search('');}
         if(e.key==='ArrowDown'){e.preventDefault();cards()[0]?.focus();}
       }}/>
     <span role="status" aria-label="검색 결과">{query?<>{filtered.length}<span className="lookup-total">/{rooms.length}</span></>:rooms.length}</span>
     {query&&<button aria-label="작업실 검색 지우기" onClick={()=>{search('');box.current?.focus();}}><IconX size={14}/></button>}
   </div>:<div className="nav-caption">{tools}대화 <span>{rooms.length}</span></div>}
   <ScrollArea className="nav-scroll" viewportRef={pane} onScrollPositionChange={remember}
     onKeyDown={e=>{
       if(!['ArrowDown','ArrowUp'].includes(e.key)||!(e.target instanceof HTMLButtonElement))return;
       const all=cards(),idx=all.indexOf(e.target);
       if(idx<0)return;
       e.preventDefault();
       if(!idx&&e.key==='ArrowUp')box.current?.focus();
       else all[idx+(e.key==='ArrowUp'?-1:1)]?.focus();
     }}>
     {filtered.map(r=><ChatCard key={r.id} room={r} tag={tags.get(r.id)} resume={resume&&'room' in resume&&resume.room===r.id} active={r.id===active} disabled={busy}
       onOpen={()=>{trail.focus=undefined;onOpen(r.id);}}/>)}
     {!filtered.length&&<p className="room-empty" role="status">일치하는 작업실이 없습니다.</p>}
   </ScrollArea>
 </div>;
}
