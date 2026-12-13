import type {KeyboardEvent} from 'react';

// The private demo runs in a sandbox without native form navigation.
// Let the IME finish a composing Enter without also applying the action.
export function onInputEnter(action:()=>void,disabled=false){
  return (e:KeyboardEvent<HTMLInputElement>)=>{
    if(e.key!=='Enter'||e.nativeEvent.isComposing||e.keyCode===229)return;
    e.preventDefault();
    if(!disabled&&!e.repeat)action();
  };
}

export function sendShortcut(e:KeyboardEvent<HTMLTextAreaElement>,composing:boolean,send:()=>void){
  if(e.key!=='Enter'||!(e.ctrlKey||e.metaKey)||composing||e.nativeEvent.isComposing||e.keyCode===229)return;
  e.preventDefault();
  if(!e.repeat)send();
}

export function isBackKey(e:globalThis.KeyboardEvent){
  return e.key==='Escape'&&!e.defaultPrevented&&!e.isComposing&&e.keyCode!==229&&!e.repeat;
}
