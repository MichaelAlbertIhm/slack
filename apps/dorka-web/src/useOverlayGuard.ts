import {isBackKey} from './enter';
import {useLayoutEffect,useRef,useState} from 'react';

// Mantine overlays listen to Escape on window. Keep the lower drawer inactive
// through the event that closes its child, including synchronous React renders.
export function useOverlayGuard(open:boolean){
  const [active,setActive]=useState(open);
  useLayoutEffect(()=>{
    if(open){setActive(true);return;}
    if(!active)return;
    const frame=requestAnimationFrame(()=>setActive(false));
    return ()=>cancelAnimationFrame(frame);
  },[open,active]);
  return open||active;
}


// The drawer's own window capture handler must be disabled. Route Escape
// after local controls (IME, copy fallback) have had a chance to handle it.
export function usePanelBack(active:boolean,stage:string,back:()=>void){
  const heading=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(!active)return;
    const handle=(e:KeyboardEvent)=>{
      if(!isBackKey(e))return;
      const panel=heading.current?.closest('[role=dialog]');
      if(!panel)return;
      if(e.target===document.body){
        if([...document.querySelectorAll('[role=dialog]')].at(-1)!==panel)return;
      }else if(!(e.target instanceof Node)||!panel.contains(e.target))return;
      e.preventDefault();
      back();
    };
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle);
  },[active,back]);
  useLayoutEffect(()=>{
    if(!active)return;
    const frame=requestAnimationFrame(()=>{
      if(document.activeElement===document.body)heading.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(frame);
  },[active,stage]);
  return heading;
}
