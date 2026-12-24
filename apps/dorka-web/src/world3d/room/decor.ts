import {CELL,gridToWorld,type RoomId} from './map.ts';
import type {Kit} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';
import {greenery} from './furniture.ts';

type Prop=(k:Kit,glow:number)=>void;
// Props back onto a wall: the wall face is z = 0, the room is toward +Z. They stay
// within 0.85 m of the wall, which leaves every walkable cell clear.
const rack:Prop=(k,glow)=>{
  k.pool('shadow',1.7,1.7,0,.4).box([1,2.3,.72],[0,.03,.4],c.dark,{round:.04}).box([.9,2.1,.04],[0,.13,.76],c.steelDark,{round:0});
  for(let i=0;i<6;i++){
    k.box([.8,.24,.03],[0,.2+i*.33,.785],c.hullDark,{round:0});
    for(let n=0;n<4;n++)k.box([.05,.05,.02],[-.3+n*.11,.3+i*.33,.805],(i*3+n)%5?glow:c.amber,{surface:'glow',round:0});
    k.box([.24,.05,.02],[.22,.3+i*.33,.805],c.steel,{round:0});
  }
};
const cabinet=(hex:number,top?:Prop):Prop=>(k,glow)=>{
  k.pool('shadow',2.4,1.6,0,.35).box([1.7,.86,.62],[0,.05,.35],hex,{round:.05}).box([1.8,.09,.7],[0,.91,.36],c.cream,{round:.03});
  for(const x of [-.42,.42])k.box([.76,.66,.03],[x,.15,.67],c.white,{round:.02}).box([.2,.05,.05],[x,.62,.69],c.steel);
  if(top)k.at(0,1,.35,0,()=>top(k,glow));
};
const printer:Prop=(k,glow)=>{k.box([.85,.34,.5],[-.3,0,0],c.white,{round:.06}).box([.7,.05,.42],[-.3,.34,0],c.steel).box([.5,.02,.3],[-.3,.1,.32],c.white,{round:0}).box([.16,.05,.02],[0,.22,.26],glow,{surface:'glow',round:0}).box([.4,.16,.32],[.5,0,0],c.white,{round:.01}).box([.4,.1,.32],[.5,.16,.02],c.amber,{round:.01,rotate:[0,.1,0]});};
const trophies:Prop=k=>{[[-.5,c.amber],[0,c.steel],[.45,c.amber]].forEach(([x,hex],i)=>k.box([.2,.1,.2],[x,0,0],c.woodDark).tube(.05,.03,.16,[x,.1,0],hex,{sides:10,surface:'metal'}).tube(.15,.07,.22+i%2*.08,[x,.26,0],hex,{sides:14,surface:'metal'}));};
const refreshments:Prop=(k,glow)=>{
  k.box([.62,.62,.42],[-.45,0,-.03],c.coralDark,{round:.05}).box([.4,.2,.03],[-.45,.08,.19],c.dark,{round:0}).box([.3,.06,.02],[-.45,.46,.19],glow,{surface:'glow',round:0});
  for(const [x,z,hex] of [[.02,.1,c.white],[.18,-.05,c.white],[.08,-.18,c.amber]])k.tube(.075,.06,.15,[x,0,z],hex,{sides:10});
  k.tube(.26,.16,.09,[.55,0,.02],c.white,{sides:16});[[.46,.02,c.coral],[.62,.08,c.leafLight],[.57,-.08,c.amber]].forEach(([x,z,hex])=>k.ball(.1,[x,.13,z],hex));
};
const specimens:Prop=(k,glow)=>{[c.cyan,c.coral,c.leafLight,glow].forEach((hex,i)=>k.tube(.13,.13,.42,[-.57+i*.38,.04,0],c.white,{surface:'glass',sides:14}).tube(.15,.15,.05,[-.57+i*.38,0,0],c.steelDark).tube(.15,.15,.06,[-.57+i*.38,.46,0],c.steelDark).ball(.09,[-.57+i*.38,.22,0],hex,{surface:'glow',detail:1}));};
const pot=(kind:number,size=.95):Prop=>k=>{
  k.pool('shadow',1.4,1.4,0,.42).tube(.34,.26,.5,[0,.02,.42],[c.cream,c.coral,c.lilac][kind%3]).tube(.29,.29,.03,[0,.5,.42],c.soil);
  greenery(k,0,.5,.42,size,kind);
};
const cooler:Prop=k=>{k.pool('shadow',1.2,1.3,0,.35).box([.55,1.1,.5],[0,.03,.33],c.white,{round:.07}).tube(.23,.23,.55,[0,1.18,.33],c.cyan,{surface:'glass'}).tube(.2,.2,.36,[0,1.16,.33],0x8fd4f0).box([.3,.2,.04],[0,.72,.59],c.steelDark).box([.07,.08,.06],[-.07,.82,.61],c.cyan).box([.07,.08,.06],[.07,.82,.61],c.coral);};
const vending:Prop=(k,glow)=>{
  k.pool('shadow',2.1,1.7,0,.4).box([1.35,2.3,.75],[0,.03,.42],c.coral,{round:.08}).box([.85,1.65,.05],[-.16,.5,.79],c.hullDark,{round:.02});
  for(let row=0;row<4;row++)for(let i=0;i<4;i++)k.tube(.07,.07,.24,[-.46+i*.2,.6+row*.38,.84],[c.amber,c.teal,c.leafLight,c.lilac,c.white][(row*2+i)%5],{sides:8});
  k.box([.26,.5,.04],[.46,1.2,.8],c.dark,{round:.02}).box([.18,.1,.02],[.46,1.55,.83],glow,{surface:'glow',round:0}).box([1.15,.16,.03],[0,2.12,.8],c.warm,{surface:'glow',round:.01}).box([.8,.2,.04],[-.16,.2,.8],c.dark);
};
/** Stands far enough from the wall for the player's cell: the controls are .735 m from its middle. */
const arcade:Prop=(k,glow)=>k.at(0,0,.105,0,()=>{
  k.pool('shadow',1.7,1.7,0,.42).box([1,1.05,.78],[0,.03,.42],c.violet,{round:.05}).box([1,1.2,.5],[0,1.05,.28],c.violet,{round:.05}).box([1.06,.3,.62],[0,2.05,.32],c.amber,{round:.05})
    .screen(.8,.62,[0,1.6,.55],glow,'game',[-.12,0,0]).box([.9,.08,.36],[0,1.08,.62],c.dark,{rotate:[.2,0,0]}).tube(.02,.02,.16,[-.25,1.14,.66],c.steel,{sides:6}).ball(.06,[-.25,1.33,.66],c.red);
  [c.cyan,c.amber,c.leafLight].forEach((hex,i)=>k.tube(.045,.045,.03,[.05+i*.13,1.15,.66],hex,{sides:10,surface:'glow'}));
});
const lamp:Prop=(k,glow)=>{k.tube(.24,.3,.06,[0,.02,.42],c.steelDark).tube(.03,.03,1.9,[0,.06,.42],c.steel,{sides:8}).tube(.18,.38,.42,[0,1.9,.42],c.cream).ball(.15,[0,1.93,.42],c.warm,{surface:'glow',detail:1}).pool('light',4.4,4.4,0,.6,glow);};
const telescope:Prop=k=>{
  k.pool('shadow',1.7,1.5,0,.45);
  for(let i=0;i<3;i++){const a=i*2.094+.5;k.box([.06,1.15,.06],[Math.sin(a)*.24,.02,.45+Math.cos(a)*.24],c.wood,{rotate:[-Math.cos(a)*.4,0,Math.sin(a)*.4],round:.01});}
  k.at(0,1.2,.45,-.5,()=>k.tube(.15,.12,1.15,[0,-.4,0],c.cream,{rotate:[.85,0,0]}).tube(.18,.18,.16,[0,.27,.38],c.amber,{rotate:[.85,0,0]}).tube(.07,.07,.24,[0,-.38,-.4],c.dark,{rotate:[.85,0,0],sides:10}));
};
const tools:Prop=(k,glow)=>{
  k.pool('shadow',2.8,1.6,0,.35).box([2.1,.8,.62],[0,.04,.36],c.coralDark,{round:.05}).box([2.2,.1,.72],[0,.84,.38],c.wood,{round:.02});
  for(const y of [.18,.46])k.box([.92,.2,.03],[-.5,y,.68],c.coral,{round:.01}).box([.92,.2,.03],[.5,y,.68],c.coral,{round:.01});
  k.box([.5,.26,.3],[-.68,.94,.36],c.red,{round:.04}).box([.3,.06,.06],[-.68,1.2,.36],c.steel).tube(.05,.05,.5,[.1,.97,.4],c.amber,{rotate:[0,0,1.57],sides:8}).box([.34,.3,.28],[.7,.94,.34],c.steelDark).box([.2,.06,.02],[.7,1.08,.49],glow,{surface:'glow',round:0});
};
const barrels:Prop=(k,glow)=>{[[-.38,.36,c.teal],[.38,.4,c.amber]].forEach(([x,z,hex])=>{k.tube(.32,.32,.92,[x,.02,z],hex,{surface:'metal'}).ring(.325,.03,[x,.34,z],c.steelDark).ring(.325,.03,[x,.64,z],c.steelDark).tube(.26,.26,.02,[x,.94,z],glow,{surface:'glow'});});k.pool('shadow',2.1,1.5,0,.38);};
const boxes:Prop=k=>{k.pool('shadow',1.9,1.5,0,.4).box([.8,.55,.6],[-.2,.02,.4],c.wood,{round:.02}).box([.82,.05,.12],[-.2,.55,.4],c.cream,{round:0}).box([.55,.42,.5],[-.12,.58,.38],0xd9a873,{round:.02,rotate:[0,.25,0]}).box([.5,.36,.44],[.48,.02,.42],0xd9a873,{round:.02,rotate:[0,-.2,0]});};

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
const frames=(...art:number[][]):Prop=>k=>art.forEach(([sky,shape],i)=>{
  const x=(i-(art.length-1)/2)*1.05,y=1.45+(i%2)*.18;
  k.box([.86,1.1,.06],[x,y,.04],c.woodDark,{round:.02}).box([.74,.98,.02],[x,y+.06,.08],sky,{round:0}).tube(.22,.22,.02,[x+.06,y+.6,.1],shape,{rotate:[Math.PI/2,0,0],sides:24}).box([.74,.24,.02],[x,y+.06,.1],shape,{round:0});
});
const clock:Prop=(k,glow)=>{k.tube(.42,.42,.08,[0,1.95,.05],c.dark,{rotate:[Math.PI/2,0,0],sides:32}).tube(.36,.36,.02,[0,1.99,.1],c.white,{rotate:[Math.PI/2,0,0],sides:32}).box([.04,.25,.02],[0,2,.13],c.dark,{round:0}).box([.2,.04,.02],[.09,1.98,.13],glow,{surface:'glow',round:0});};
const display=(kind:'radar'|'chart'|'blueprint'|'code',width=2.9):Prop=>(k,glow)=>{k.box([width,1.75,.1],[0,1.05,.05],c.dark,{round:.05}).screen(width-.16,1.6,[0,1.925,.105],glow,kind).wash(width+1.6,3,[0,1.9,.03],glow);};
const shelf:Prop=(k,glow)=>{
  for(const y of [1.35,2.1])k.box([1.8,.07,.34],[0,y,.18],c.wood,{round:.02});
  [c.coral,c.cream,c.teal,c.amber,c.lilac,c.white,c.coral].forEach((hex,n)=>k.box([.1,.36+n%3*.06,.2],[-.75+n*.125,1.42,.18],hex,{round:.01,outline:false}));
  k.tube(.13,.1,.18,[.45,1.42,.18],c.white,{sides:12});greenery(k,.45,1.58,.18,.34,0);
  k.box([.34,.3,.05],[-.55,2.17,.16],c.dark,{round:.01}).box([.28,.24,.01],[-.55,2.2,.19],glow,{surface:'glow',round:0}).ball(.15,[.05,2.32,.18],c.amber,{detail:1}).box([.5,.14,.26],[.55,2.17,.18],c.violet,{round:.02});
};
const checklist:Prop=(k,glow)=>{
  k.box([1.7,1.5,.07],[0,1.15,.05],c.cream,{round:.03}).box([.5,.14,.08],[0,2.58,.06],c.steel);
  for(let i=0;i<4;i++)k.box([.2,.2,.02],[-.55,2.18-i*.3,.1],i<3?c.leaf:c.steel,{round:0}).box([.85-i%2*.2,.07,.02],[.12-i%2*.1,2.24-i*.3,.1],c.steelDark,{round:0});
  k.box([1.5,.04,.04],[0,1.2,.1],glow,{surface:'glow',round:0});
};
const neon=(text:string,hex?:number):Prop=>(k,glow)=>{const width=text.length*.66+.35;k.box([width,1.3,.07],[0,1.33,.04],c.hullDark,{round:.05}).sign(text,[0,1.55,.1],.17,hex??glow).wash(width+1.4,2.4,[0,1.98,.16],hex??glow);};

type Wall='north'|'west';
/**
 * [wall, metres from the room's left or top corner, prop]. Doorways span 4.0 to 7.2 m.
 * Only the two far walls hold props: on the near walls they would hide the workers.
 */
const layout:Record<RoomId,[Wall,number,Prop][]>={
  development:[
    ['north',2.1,kanban],['north',5.4,neon('</>')],['north',8.2,display('code',2.3)],['north',10.4,rack],
    ['west',1.3,rack],['west',3.3,shelf],['west',6,notes],['west',6,cabinet(c.teal,printer)],['west',8.3,frames([c.hullDark,c.amber],[c.coralDark,c.cream])],['west',8.6,pot(1)]],
  research:[
    ['north',1.4,neon('LAB')],['north',4.2,display('radar',2.8)],['north',7.1,shelf],['north',9.6,frames([c.hullDark,c.lilac],[c.violet,c.amber])],['north',9.7,cabinet(c.violet,specimens)],
    ['west',1.3,telescope],['west',8.5,pot(1)]],
  review:[
    ['north',1.9,checklist],['north',4.4,clock],['north',8.4,display('chart',2.6)],['north',10.4,pot(1,1.05)],
    ['west',1.9,cabinet(c.wood,trophies)],['west',8.4,pot(0,.72)],['north',6.2,neon('QA')]],
  meeting:[
    ['west',2.2,frames([c.coralDark,c.amber],[c.hullDark,c.cyan])],['west',5.8,display('chart',3.4)],['west',9.4,shelf],['west',.9,pot(1)],['west',7.9,cooler],['west',9.6,cabinet(c.teal,trophies)],
    ['north',2.2,cabinet(c.teal,refreshments)]],
  lounge:[
    ['north',1.6,arcade],['north',3.05,vending],['west',3.1,cooler],['west',9.4,lamp],['north',9.2,cabinet(c.wood,trophies)],['north',10.6,pot(1)]],
  operations:[
    ['north',2.1,tools],['north',9.3,rack],['north',10.4,rack],['west',2,barrels],['west',9.4,pot(1)]]
};

export function decorate(k:Kit,id:RoomId,[left,top,right,bottom]:[number,number,number,number]){
  const a=gridToWorld(left,top),b=gridToWorld(right,bottom),{glow}=roomTheme[id],face=.12;
  for(const [wall,along,prop] of layout[id]){
    const place=()=>prop(k,glow);
    if(wall==='north')k.at(a.x+along,0,a.z+face,0,place);
    if(wall==='west')k.at(a.x+face,0,a.z+along,Math.PI/2,place);
  }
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
  if(id==='meeting')k.disc(0,3.6,x+.8,z+.6,0x1f5663,1).disc(3.15,3.3,x+.8,z+.6,0x7fe0d0,2).disc(0,2.7,x+.8,z+.6,0x2a7480,2);
  if(id==='operations'){hazard(3.4,4,gridToWorld(24,19.5).x,gridToWorld(24,19.5).z);hazard(6.9,3.7,gridToWorld(25.5,16.5).x,gridToWorld(25.5,16.5).z);}
}
