import {stations} from './stations.ts';
import {CELL,gridToWorld,officeMap,roomRects,seats,places,type RoomId} from './map.ts';
import type {Placed,Taken,RugSpot} from './arrange.ts';
import type {Kit,ScreenKind} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';
import {greenery,shade} from './furniture.ts';

type Prop=(k:Kit,glow:number)=>void;
// Props back onto a wall: the wall face is z = 0, the room is toward +Z. They stay
// within 0.85 m of the wall, which leaves every walkable cell clear.
const cabinet=(hex:number,top?:Prop):Prop=>(k,glow)=>{
  k.pool('shadow',2.4,1.6,0,.35).box([1.7,.86,.62],[0,.05,.35],hex,{round:.05}).box([1.8,.09,.7],[0,.91,.36],c.cream,{round:.03});
  for(const x of [-.42,.42])k.box([.76,.66,.03],[x,.15,.67],c.white,{round:.02}).box([.2,.05,.05],[x,.62,.69],c.steel);
  if(top)k.at(0,1,.35,0,()=>top(k,glow));
};
const printer:Prop=(k,glow)=>{k.box([.85,.34,.5],[-.3,0,0],c.white,{round:.06}).box([.7,.05,.42],[-.3,.34,0],c.steel).box([.5,.02,.3],[-.3,.1,.32],c.white,{round:0}).box([.16,.05,.02],[0,.22,.26],glow,{surface:'glow',round:0}).box([.4,.16,.32],[.5,0,0],c.white,{round:.01}).box([.4,.1,.32],[.5,.16,.02],c.amber,{round:.01,rotate:[0,.1,0]});};
const refreshments:Prop=(k,glow)=>{
  k.box([.62,.62,.42],[-.45,0,-.03],c.coralDark,{round:.05}).box([.4,.2,.03],[-.45,.08,.19],c.dark,{round:0}).box([.3,.06,.02],[-.45,.46,.19],glow,{surface:'glow',round:0});
  for(const [x,z,hex] of [[.02,.1,c.white],[.18,-.05,c.white],[.08,-.18,c.amber]])k.tube(.075,.06,.15,[x,0,z],hex,{sides:10});
  k.tube(.26,.16,.09,[.55,0,.02],c.white,{sides:16});[[.46,.02,c.coral],[.62,.08,c.leafLight],[.57,-.08,c.amber]].forEach(([x,z,hex])=>k.ball(.1,[x,.13,z],hex));
};
/** Stands far enough from the wall for the player's cell: the controls are .735 m from its middle. */
const arcade:Prop=(k,glow)=>k.at(0,0,.105,0,()=>{
  k.pool('shadow',1.7,1.7,0,.42).box([1,1.05,.78],[0,.03,.42],c.violet,{round:.05}).box([1,1.2,.5],[0,1.05,.28],c.violet,{round:.05}).box([1.06,.3,.62],[0,2.05,.32],c.amber,{round:.05})
    .screen(.8,.62,[0,1.6,.55],glow,'game',[-.12,0,0]).box([.9,.08,.36],[0,1.08,.62],c.dark,{rotate:[.2,0,0]}).tube(.02,.02,.16,[-.25,1.14,.66],c.steel,{sides:6}).ball(.06,[-.25,1.33,.66],c.red);
  [c.cyan,c.amber,c.leafLight].forEach((hex,i)=>k.tube(.045,.045,.03,[.05+i*.13,1.15,.66],hex,{sides:10,surface:'glow'}));
});

// Flat pieces on a tall wall, centred on x, with the wall face at z = 0.
const notes:Prop=k=>{
  k.box([2.1,1.4,.06],[0,1.2,.04],c.wood,{round:.03}).box([1.94,1.24,.03],[0,1.28,.07],0xe3c69c,{round:0});
  for(let i=0;i<14;i++)k.box([.22,.22,.02],[-.75+i%5*.37,2.16-Math.floor(i/5)*.36,.1],[c.amber,c.coral,c.teal,c.lilac,c.white][(i*2+Math.floor(i/5))%5],{round:0,rotate:[0,0,(i%3-1)*.09]});
};
const kanban:Prop=(k,glow)=>{
  k.box([2.7,1.5,.08],[0,1.15,.05],c.dark,{round:.03});
  for(let column=0;column<3;column++){
    k.box([.78,1.32,.02],[-.86+column*.86,1.24,.1],c.hull,{round:0}).box([.7,.08,.02],[-.86+column*.86,2.42,.115],[c.coral,c.amber,glow][column],{surface:'glow',round:0});
    for(let i=0;i<4-column;i++)k.box([.64,.2,.02],[-.86+column*.86,2.12-i*.27,.12],[c.cream,c.white,c.lilac,c.amber][(i+column*2)%4],{round:0});
  }
};
const clock:Prop=(k,glow)=>{k.tube(.42,.42,.08,[0,1.95,.05],c.dark,{rotate:[Math.PI/2,0,0],sides:32}).tube(.36,.36,.02,[0,1.99,.1],c.white,{rotate:[Math.PI/2,0,0],sides:32}).box([.04,.25,.02],[0,2,.13],c.dark,{round:0}).box([.2,.04,.02],[.09,1.98,.13],glow,{surface:'glow',round:0});};
const display=(kind:ScreenKind,width=2.9):Prop=>(k,glow)=>{k.box([width,1.75,.1],[0,1.05,.05],c.dark,{round:.05}).screen(width-.16,1.6,[0,1.925,.105],glow,kind).wash(width+1.6,3,[0,1.9,.03],glow);};
const neon=(text:string,hex?:number):Prop=>(k,glow)=>{const width=text.length*.66+.35;k.box([width,1.3,.07],[0,1.33,.04],c.hullDark,{round:.05}).sign(text,[0,1.55,.1],.17,hex??glow).wash(width+1.4,2.4,[0,1.98,.16],hex??glow);};

/**
 * What belongs to a room and is always there: its sign, its big display and props with a moving part (see details.ts).
 * `at` is metres from the room's left or top corner. All other places along the far walls are filled by arrange.ts.
 * Near walls stay empty, because things there would hide the workers.
 */
type Fixed=Taken&{prop:Prop};
const on=(wall:Taken['wall'],at:number,width:number,where:'stands'|'hangs'|'both',prop:Prop):Fixed=>({wall,at,width,stands:where!=='hangs',hangs:where!=='stands',prop});
const fixed:Record<RoomId,Fixed[]>={
  development:[on('north',2.1,2.7,'hangs',kanban),on('north',5.4,2.33,'hangs',neon('</>')),on('west',6,2.1,'hangs',notes),on('west',6,1.8,'stands',cabinet(c.teal,printer))],
  research:[on('north',1.4,2.33,'hangs',neon('LAB')),on('north',4.2,2.8,'hangs',display('radar',2.8))],
  review:[on('north',4.3,.84,'hangs',clock),on('north',5.95,1.67,'hangs',neon('QA')),on('north',8.4,2.6,'hangs',display('chart',2.6))],
  meeting:[on('west',5.8,3.4,'hangs',display('line',3.4)),on('north',2.2,1.8,'both',cabinet(c.teal,refreshments))],
  lounge:[on('north',1.6,1.1,'both',arcade)],
  operations:[]
};
/** Map pieces that stand close to a far wall leave no room for anything behind them. */
const crowded:Partial<Record<RoomId,Taken[]>>={
  review:[{wall:'north',at:5.6,width:3.4,stands:true,hangs:false}],
  meeting:[{wall:'north',at:8.8,width:3.6,stands:true,hangs:false}]
};
/** Everything arrange.ts has to keep off, chairs next to a wall included. */
export const taken=Object.fromEntries(roomRects.map(({id,rect:[left,top]})=>[id,[...fixed[id],...crowded[id]??[],
  ...[...seats,...places].filter(s=>s.room===id&&(s.use===undefined||s.use in stations)).flatMap(({cell}):Taken[]=>{
    const x=cell%officeMap.columns-left,y=Math.floor(cell/officeMap.columns)-top;
    return [...(y===1?[{wall:'north' as const,at:x*CELL,width:1.3,stands:true,hangs:false}]:[]),...(x===1?[{wall:'west' as const,at:y*CELL,width:1.3,stands:true,hangs:false}]:[])];
  })]])) as Record<RoomId,Taken[]>;

/** Rugs that change with the furnishing: below the lounge table, in two open corners and on the deck. */
export const rugSpots:readonly RugSpot[]=[
  {room:'lounge',x:16,y:17.7,width:4.4,depth:3.5,least:2.4},{room:'meeting',x:3.3,y:17.6,width:2.8,depth:2.4,least:1.4},
  {room:'review',x:28.2,y:7.1,width:1.8,depth:1.8,least:1.4},
  {room:null,x:6.4,y:19.97,width:4.4,depth:1.5,least:2.8},{room:null,x:24.8,y:19.97,width:4.4,depth:1.5,least:2.8}
];
export function decorate(k:Kit,id:RoomId,[left,top,right,bottom]:[number,number,number,number],placed:readonly Placed[]=[]){
  const a=gridToWorld(left,top),b=gridToWorld(right,bottom),{accent,glow}=roomTheme[id],face=.12;
  for(const {wall,at,prop} of fixed[id]){
    const place=()=>prop(k,glow);
    if(wall==='north')k.at(a.x+at,0,a.z+face,0,place);
    if(wall==='west')k.at(a.x+face,0,a.z+at,Math.PI/2,place);
  }
  for(const {piece,x,y,z,turn} of placed){
    k.fade=piece.mount==='rug'?.6:1;
    k.at(x,y,z,turn,()=>piece.build(k,{accent,glow}));
  }
  k.fade=1;
  floorPattern(k,id,a,b);
}

const rug=(k:Kit,width:number,depth:number,x:number,z:number,colors:number[])=>colors.forEach((hex,i)=>k.decal(width-i*.34,depth-i*.34,x,z,hex,i+1));
/** Rugs and markings lie flat, so workers can stand and sit on them. */
function floorPattern(k:Kit,id:RoomId,a:{x:number;z:number},b:{x:number;z:number}){
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2,hazard=(width:number,depth:number,cx:number,cz:number)=>{
    for(const [w,d,dx,dz] of [[width,.16,0,-depth/2],[width,.16,0,depth/2],[.16,depth,-width/2,0],[.16,depth,width/2,0]])k.decal(w,d,cx+dx,cz+dz,c.amber,1);
  };
  if(id==='development'){rug(k,7.6,4.2,x-.4,z+.9,[0x1f5a63,0x5cc4b8,0x25707a]);for(let i=0;i<4;i++)k.decal(.1,3,x-3+i*1.75,z+.9,0x2f8088,5);}
  if(id==='research'){k.disc(0,2.9,x+.8,z+1.1,0x3c3a6b,1).disc(2.5,2.62,x+.8,z+1.1,0x9d8cf0,2).disc(1.75,1.82,x+.8,z+1.1,0x9d8cf0,2);for(let i=0;i<12;i++){const t=i*Math.PI/6;k.disc(0,.09,x+.8+Math.cos(t)*2.2,z+1.1+Math.sin(t)*2.2,0xcabfff,3);}}
  if(id==='review')rug(k,6.4,4.6,x,z+.2,[0x7a4a2c,0xf0cf8e,0x9c5b3a,0xb56a42]);
  if(id==='meeting')k.disc(0,3.6,x+.8,z+.6,0x5a3750,1).disc(3.15,3.3,x+.8,z+.6,0xffa9cb,2).disc(0,2.7,x+.8,z+.6,0x7f4f6b,2);
  if(id==='operations'){hazard(3.4,4,gridToWorld(24,17.5).x,gridToWorld(24,17.5).z);hazard(6.9,3.7,gridToWorld(25.5,14.5).x,gridToWorld(25.5,14.5).z);}
}
