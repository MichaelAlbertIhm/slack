// Save a rendered text offset rather than text or a DOM node. Repeated lines
// are unambiguous and room history cannot retain detached conversation trees.
export type TextMark={block:number;character:number;offset:number};
// The optional request sits above the answer. Give it its own address so
// opening or closing it cannot renumber the answer paragraphs.
const originalSelector='.feed-original .feed-text';
const selector='.result-content :is(p,h4,code,tr),.archive-result,.history-transcript p,.history-attachment pre,.feed-text[data-limited=false]';

export function firstVisible(count:number,above:(i:number)=>boolean){
  let lo=0,hi=count;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    if(above(mid))lo=mid+1;else hi=mid;
  }
  return lo;
}

function characterTop(text:Text){
  // A detached Range leaves touch selections, focus and clipboard untouched.
  const range=text.ownerDocument.createRange();
  return (i:number)=>{
    range.setStart(text,i);
    range.setEnd(text,i+1);
    return range.getBoundingClientRect().top;
  };
}

export function markText(item:HTMLElement,top:number):TextMark|undefined{
  if(item.getBoundingClientRect().top>top)return;
  const request=item.querySelector<HTMLElement>(originalSelector);
  const original=request&&request.getBoundingClientRect().bottom>top;
  const nodes=original?[]:item.querySelectorAll<HTMLElement>(selector);
  const block=original?-1:firstVisible(nodes.length,i=>nodes[i].getBoundingClientRect().bottom<=top);
  const node=original?request:nodes[block];
  if(!node)return;
  const y=node.getBoundingClientRect().top;
  if(y-top>32)return;
  const text=node.firstChild;
  if(y>=top||!(text instanceof Text)||!text.length)return {block,character:-1,offset:y-top};
  const locate=characterTop(text);
  // Track the first legible line even with a clipped descender above it.
  const character=firstVisible(text.length,i=>locate(i)<top-4);
  if(character>=text.length)return;
  return {block,character,offset:locate(character)-top};
}

export function textShift(item:HTMLElement,top:number,mark?:TextMark){
  if(!mark)return;
  const node=mark.block===-1?item.querySelector<HTMLElement>(originalSelector):item.querySelectorAll<HTMLElement>(selector)[mark.block];
  if(!node)return;
  if(mark.character===-1)return node.getBoundingClientRect().top-top-mark.offset;
  const text=node.firstChild;
  if(!(text instanceof Text)||mark.character>=text.length)return;
  return characterTop(text)(mark.character)-top-mark.offset;
}

// Task details have a single scrolling result. A temporary fit (no scrollbar
// while the phone is open) must not overwrite the compact reading position.
export type DetailPosition={scroll:number;bottom:boolean;mark?:TextMark};
export function detailReading(area:HTMLElement,bookmark?:{current:DetailPosition|null}){
  const size=()=>[area.clientWidth,area.clientHeight].join('/');
  let measured=size();
  const capture=()=>({
    scroll:area.scrollTop,
    bottom:area.scrollTop>0&&area.scrollHeight-area.clientHeight-area.scrollTop<2,
    mark:area.scrollTop?markText(area,area.getBoundingClientRect().top):undefined,
  });
  let saved=bookmark?.current??capture();
  let applied=area.scrollTop;
  const scroll=()=>{
    if(size()!==measured||!area.clientHeight||applied===area.scrollTop)return;
    saved=capture();
    applied=area.scrollTop;
  };
  const restore=()=>{
    measured=size();
    const move=textShift(area,area.getBoundingClientRect().top,saved.mark);
    area.scrollTop=saved.bottom?area.scrollHeight:move===undefined?saved.scroll:area.scrollTop+move;
    applied=area.scrollTop;
  };
  if(bookmark?.current)restore();
  const resize=()=>{
    if(area.clientHeight&&area.clientWidth&&size()!==measured)restore();
  };
  area.addEventListener('scroll',scroll,{passive:true});
  const observer=new ResizeObserver(resize);
  observer.observe(area);
  return ()=>{
    if(bookmark)bookmark.current=saved;
    area.removeEventListener('scroll',scroll);observer.disconnect();
  };
}
