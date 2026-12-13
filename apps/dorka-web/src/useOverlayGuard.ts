import {useLayoutEffect,useState} from 'react';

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
