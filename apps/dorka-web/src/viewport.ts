type Metrics={layoutHeight:number;height:number;offsetTop:number;scale:number;editing:boolean};

// Android can resize the layout viewport or the visual viewport. A zoom gesture
// also shrinks the latter, and must not trigger a second layout.
export function keyboardFrame(m:Metrics){
  const {layoutHeight,height,offsetTop,scale,editing}=m;
  if(!editing||![layoutHeight,height,offsetTop,scale].every(Number.isFinite)||
     height<120||Math.abs(scale-1)>.01||layoutHeight-height<96)return null;
  return {top:Math.max(0,Math.min(Math.round(offsetTop),layoutHeight-height)),height:Math.floor(height)};
}

export function adjustedScroll(scroll:number,viewport:number,height:number,start:number,end:number){
  if(viewport<=0||height<=viewport)return 0;
  const target=start<scroll?start:end>scroll+viewport?end-viewport:scroll;
  return Math.min(height-viewport,Math.max(0,target));
}

// Measure soft wrapping without changing the selection or interrupting an IME.
export function revealCaret(el:HTMLTextAreaElement){
  if(document.activeElement!==el||!el.clientWidth||el.scrollHeight<=el.clientHeight)return;
  const pos=el.selectionDirection==='backward'?el.selectionStart:el.selectionEnd;
  if(pos===el.value.length){el.scrollTop=el.scrollHeight;return;}
  if(pos===0){el.scrollTop=0;return;}
  const css=getComputedStyle(el),mirror=document.createElement('div');
  Object.assign(mirror.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',top:'0',left:'0',
    boxSizing:'border-box',width:el.clientWidth+'px',padding:css.padding,font:css.font,lineHeight:css.lineHeight,
    fontFamily:css.fontFamily,fontSize:css.fontSize,letterSpacing:css.letterSpacing,fontWeight:css.fontWeight,
    wordBreak:css.wordBreak,overflowWrap:'break-word',whiteSpace:'pre-wrap',tabSize:css.tabSize,direction:css.direction});
  const marker=document.createElement('span');
  marker.textContent=el.value.slice(pos)||'\u200b';
  mirror.append(el.value.slice(0,pos),marker);
  document.body.appendChild(mirror);
  try{
    const height=parseFloat(css.lineHeight)||18;
    const padding=(parseFloat(css.paddingTop)||0)+(parseFloat(css.paddingBottom)||0);
    const top=Math.round(marker.offsetTop/height)*height;
    el.scrollTop=adjustedScroll(el.scrollTop,el.clientHeight,el.scrollHeight,top,top+height+padding);
  }finally{mirror.remove();}
}
