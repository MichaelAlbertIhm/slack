// Keep a return address, not the row element. Group changes, folding and
// polling can all replace the button while the profile is open.
export type ProfileOrigin={room:string;id:string;list?:{query:string;top:number}};

function card(container:HTMLElement,id:string) {
 return Array.from(container.querySelectorAll<HTMLButtonElement>('.crew-open')).find(b=>b.dataset.person===id);
}
function viewport(container:HTMLElement){
 return container.closest<HTMLElement>('.mantine-Drawer-content,.mantine-ScrollArea-viewport');
}
export function profileOrigin(room:string,id:string,list:HTMLElement|null):ProfileOrigin{
 if(!list)return {room,id};
 const frame=viewport(list),button=card(list,id);
 const top=button&&frame?button.getBoundingClientRect().top-frame.getBoundingClientRect().top:0;
 return {room,id,list:{query:list.querySelector<HTMLInputElement>('.roster-search input')?.value??'',top}};
}

export function returnToList(container:HTMLElement,origin:ProfileOrigin){
 const frame=viewport(container),button=card(container,origin.id);
 if(!button||!frame){
   if(frame)frame.scrollTop=0;
   container.focus({preventScroll:true});
   return;
 }
 // The drawer header and sticky search must not cover the recovered row.
 const header=frame.querySelector('.mantine-Drawer-header')?.clientHeight??0;
 const search=container.querySelector('.roster-search')?.clientHeight??0;
 const bottom=frame.clientHeight-button.offsetHeight-4;
 const top=Math.min(bottom,Math.max(header+search+6,origin.list?.top??0));
 frame.scrollTop+=button.getBoundingClientRect().top-frame.getBoundingClientRect().top-top;
 button.focus({preventScroll:true});
}
export function returnToChip(id:string){
 const chip=Array.from(document.querySelectorAll<HTMLButtonElement>('.participant-chip')).find(el=>el.dataset.person===id);
 const more=document.querySelector<HTMLButtonElement>('.participant-more');
 const trigger=document.querySelector<HTMLButtonElement>('.mobile-dock .show-crew,.agent-rail-trigger');
 [chip,more,trigger].find(el=>el?.offsetWidth)?.focus({preventScroll:true});
}
