import {gridToWorld,officeMap,roomRects,type RoomId} from './map.ts';
import {color as c,roomTheme} from './palette.ts';
import type {Moving} from './furniture.ts';

const corner=(id:RoomId)=>{const [left,top]=roomRects.find(r=>r.id===id)!.rect;return gridToWorld(left,top);};
const ease=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};

/** Small moving parts on props that decor.ts bakes. Positions are on the deck, so keep them in step with the layout there. */
export function details():{room:RoomId|null;part:Moving}[]{
  const dev=corner('development'),review=corner('review'),bench=officeMap.furniture.find(f=>f.asset==='analysis_station')!,lab=gridToWorld(...bench.cell as [number,number]);
  const globe=gridToWorld(10.5,22.3);
  return [
    // A card moves across the board, waits, and a new one starts over.
    {room:'development',part:{at:[dev.x+2.1,1.31,dev.z+.25],build:k=>{k.box([.64,.2,.03],[0,0,0],c.teal,{round:0});},
      pose:(p,t)=>{const step=t%14;p.position.x=dev.x+2.1-.86+.86*(ease((step-3)/1.1)+ease((step-8)/1.1));}}},
    // Sheets slide out of the printer while people work.
    {room:'development',part:{at:[dev.x+.79,1.13,dev.z+6.3],build:k=>{k.box([.34,.015,.46],[0,0,0],c.white,{round:0}).box([.03,.002,.3],[.06,.015,0],c.steel,{round:0});},
      pose:(p,t,l)=>{p.position.x=dev.x+.62+.34*ease((t%5)/2)*Math.min(1,l*2);}}},
    {room:'review',part:{at:[review.x+4.4,1.99,review.z+.28],build:k=>{k.box([.03,.3,.02],[0,0,0],c.coral,{round:0});},pose:(p,t)=>{p.rotation.z=-Math.floor(t)*Math.PI/30;}}},
    // A strand turns above the scanner.
    {room:'research',part:{at:[lab.x-1.5,1.14,lab.z-.15],build:k=>{
      for(let i=0;i<9;i++){const a=i*.62,y=.08+i*.075;for(const side of [0,Math.PI])k.gem(.05,[Math.cos(a+side)*.2,y,Math.sin(a+side)*.2],side?c.cyan:roomTheme.research.glow,{surface:'glow'});}
    },pose:(p,t,l)=>{p.rotation.y=t*(.5+l);}}},
    // The world below as a hologram.
    {room:null,part:{at:[globe.x,1.5,globe.z],build:k=>{k.ball(.36,[0,0,0],c.cyan,{surface:'glass'}).ring(.36,.012,[0,0,0],c.cyan,{surface:'glow',rotate:[Math.PI/2,0,0]}).ring(.5,.012,[0,0,0],c.amber,{surface:'glow',rotate:[1.2,.3,0]});
      for(const turn of [0,1.05,2.1])k.ring(.36,.01,[0,0,0],c.cyan,{surface:'glow',rotate:[0,turn,0]});k.gem(.06,[.5,.1,0],c.warm,{surface:'glow'});},
      pose:(p,t)=>{p.rotation.y=t*.4;p.position.y=1.5+Math.sin(t*.8)*.05;}}},
    // Fireflies over the planters in the corridor.
    ...officeMap.furniture.filter(f=>f.asset==='garden').map(({cell:[x,y]},n)=>{
      const at=gridToWorld(x,y);
      return {room:null,part:{at:[at.x,1.5,at.z],build:k=>{for(let i=0;i<4;i++){const a=i*1.7;k.gem(.05,[Math.cos(a)*(.75+i*.12),(i%3)*.32-.3,Math.sin(a)*(.6+i*.05)],i%2?c.warm:c.leafLight,{surface:'glow'});}},
        pose:(p,t)=>{p.rotation.y=(n?-1:1)*t*.35;p.position.y=1.5+Math.sin(t*.9+n*2)*.16;}} satisfies Moving};
    })
  ];
}
