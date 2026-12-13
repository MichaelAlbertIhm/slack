import {useLayoutEffect} from 'react';
import {keyboardFrame} from './viewport';
import './keyboard.css';

export function useKeyboardFrame(){
  useLayoutEffect(()=>{
    const viewport=window.visualViewport;
    const root=document.documentElement;
    let frame=0;
    const clear=()=>{
      delete root.dataset.keyboardOverlay;
      root.style.removeProperty('--visible-height');
      root.style.removeProperty('--visible-top');
    };
    const measure=()=>{
      const input=document.activeElement;
      const editing=!!input?.matches('textarea:not([readonly]),input:not([readonly]),[contenteditable="true"]');
      const visual=viewport&&keyboardFrame({layoutHeight:window.innerHeight,height:viewport.height,
        offsetTop:viewport.offsetTop,scale:viewport.scale,editing});
      if(visual){
        root.dataset.keyboardOverlay='true';
        root.style.setProperty('--visible-height',visual.height+'px');
        root.style.setProperty('--visible-top',visual.top+'px');
      }else clear();
      const height=visual?.height??window.innerHeight;
      root.dataset.shortFrame=height<=260?'tiny':height<=420?'short':height<=540?'compact':'regular';
    };
    const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
    measure();
    window.addEventListener('resize',update);
    viewport?.addEventListener('resize',update);
    viewport?.addEventListener('scroll',update);
    document.addEventListener('focusin',update);
    document.addEventListener('focusout',update);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',update);
      viewport?.removeEventListener('resize',update);
      viewport?.removeEventListener('scroll',update);
      document.removeEventListener('focusin',update);
      document.removeEventListener('focusout',update);
      delete root.dataset.shortFrame;
      clear();
    };
  },[]);
}
