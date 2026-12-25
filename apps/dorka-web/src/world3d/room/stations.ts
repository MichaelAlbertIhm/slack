import type {Kit} from './kit.ts';
import type {Moving} from './furniture.ts';
import {color as c} from './palette.ts';

/**
 * What stands at a place with a `use`, in the frame of who uses it: feet at the origin, facing +Z.
 * Hands and eyes must meet these things, so sizes follow docs/ACTION-CLIPS.md, times the actor scale of 1.75.
 * Uses that are missing here belong to a piece that stands there anyway, such as the arcade machine.
 */
export type Station={build:(k:Kit,accent:number,glow:number)=>void;moving?:(glow:number)=>Moving[]};

/** Distance of a cat, and of the robot under repair, from the feet. */
const AHEAD=.63;
export const stations:Readonly<Record<string,Station>>={
  music:{build(k,accent,glow){
    const top=1.085,near=.56,far=.81,middle=.76;
    k.pool('shadow',2,1.2,0,middle);
    for(const s of [-1,1])k.box([.06,1.2,.06],[s*.4,-.08,middle],c.steelDark,{surface:'metal',rotate:[0,0,s*.62],round:0,outline:false});
    k.box([1.5,.13,.48],[0,top-.15,middle],c.dark,{round:.04}).box([1.36,.02,far-near],[0,top-.02,(near+far)/2],c.white,{round:0,outline:false});
    for(let i=0;i<15;i++)if(i%7!==2&&i%7!==6)k.box([.045,.025,.14],[-.6+i*.0905,top,far-.07],c.dark,{round:0,outline:false});
    k.box([.4,.012,.07],[-.4,top-.02,.9],glow,{surface:'glow',round:0});
    [accent,c.amber,c.coral].forEach((hex,i)=>k.tube(.025,.025,.03,[.2+i*.14,top-.02,.9],hex,{sides:8}));
  }},
  workout:{build(k,accent,glow){
    k.pool('shadow',1.7,2.8,0,-.1);
    k.box([1.02,.03,2.15],[0,0,-.12],accent,{round:0}).box([.8,.012,2],[0,.03,-.12],c.dark,{round:0});
    for(let i=0;i<5;i++)k.box([.8,.004,.03],[0,.042,-.95+i*.42],c.steelDark,{round:0,outline:false});
    for(const s of [-1,1])k.box([.08,1.25,.08],[s*.48,.02,.86],c.steel,{rotate:[-.14,0,0]}).box([.07,.07,.62],[s*.48,1.03,.5],c.dark);
    k.box([1.04,.07,.07],[0,1.05,.665],c.dark).box([.7,.36,.08],[0,1.16,.8],c.hull,{rotate:[-.35,0,0]}).screen(.58,.26,[0,1.36,.745],glow,'line',[.35,Math.PI,0]);
  }},
  pet:{build(k,accent){
    k.pool('shadow',.9,.9,0,AHEAD).tube(.36,.4,.05,[0,0,AHEAD],accent,{sides:18});
    k.tube(.13,.1,.07,[.62,0,AHEAD],c.cyan,{sides:12});
  },moving:()=>[
    // It sits and looks up at the visitor.
    {at:[0,.05,AHEAD],build:k=>{
      const fur=c.orange;
      k.ball(.17,[0,.13,.05],fur,{detail:1}).ball(.13,[0,.33,-.04],fur,{squash:.88,detail:1}).box([.08,.05,.02],[0,.27,-.165],c.cream,{round:0,outline:false});
      for(const s of [-1,1])k.box([.07,.08,.04],[s*.075,.4,-.03],fur,{rotate:[0,0,s*-.7],round:0,outline:false}).ball(.018,[s*.05,.34,-.155],c.dark,{detail:0}).ball(.045,[s*.07,.03,-.1],c.cream,{detail:0});
    },pose:(p,t)=>{p.rotation.z=Math.sin(t*1.3)*.05;p.position.y=.05+Math.abs(Math.sin(t*1.9))*.008;}},
    {parent:0,at:[0,.06,.18],build:k=>{k.tube(.03,.045,.34,[0,0,0],c.orange,{sides:8}).ball(.045,[0,.35,0],c.cream,{detail:0});},pose:(p,t)=>{p.rotation.z=Math.sin(t*2.1)*.55;p.rotation.x=.35;}}
  ]},
  observe:{build(k,accent,glow){
    const eye=1.55,near=.525;
    k.pool('shadow',1.6,1.6,0,1.05);
    for(let i=0;i<3;i++)k.at(0,0,1.05,i*2.094+.5,()=>k.tube(.028,.035,1.52,[0,-.02,.26],c.wood,{rotate:[-.33,0,0],sides:8}));
    k.tube(.09,.09,.14,[0,1.42,1.05],c.steelDark,{sides:12});
    // The eyepiece meets the eye; the tube points up through the window.
    k.at(0,eye,near,0,()=>k.box([.09,.09,.2],[0,-.045,.08],c.dark,{round:.02,rotate:[-.42,0,0]})
      .tube(.1,.1,.62,[0,-.09,.42],accent,{rotate:[Math.PI/2-.42,0,0],sides:16}).tube(.17,.14,.72,[0,.17,1],c.white,{rotate:[Math.PI/2-.42,0,0],sides:18})
      .tube(.19,.19,.07,[0,.64,1.31],accent,{rotate:[Math.PI/2-.42,0,0],sides:18}).tube(.16,.16,.01,[0,.69,1.35],glow,{surface:'glow',rotate:[Math.PI/2-.42,0,0],sides:18}));
  }},
  repair:{build(k,accent){
    k.pool('shadow',1.4,1.2,0,AHEAD+.05).box([.8,.44,.56],[0,.02,AHEAD+.08],c.wood,{round:.03});
    for(const y of [.1,.3])k.box([.82,.06,.58],[0,y,AHEAD+.08],c.woodDark,{round:0,outline:false});
    k.box([.4,.2,.24],[.75,.02,AHEAD],c.red,{round:.03}).box([.26,.05,.05],[.75,.27,AHEAD],c.steelDark,{round:0,outline:false});
    k.box([.34,.3,.28],[0,.48,AHEAD+.08],accent,{round:.06}).box([.2,.14,.02],[0,.58,AHEAD-.07],c.dark,{round:0,outline:false});
    for(const s of [-1,1])k.tube(.06,.06,.08,[s*.13,.46,AHEAD+.08],c.dark,{sides:10});
  },moving:glow=>[
    // Its head hangs loose until someone has fixed it.
    {at:[0,.79,AHEAD+.08],build:k=>{k.box([.3,.22,.26],[0,.01,0],c.white,{round:.07}).tube(.012,.012,.12,[.08,.23,0],c.steel,{sides:6}).ball(.03,[.08,.37,0],c.red,{surface:'glow',detail:0});
      for(const s of [-1,1])k.ball(.032,[s*.07,.13,.13],glow,{surface:'glow',detail:0}).ball(.032,[s*.07,.13,-.13],glow,{surface:'glow',detail:0});},
      pose:(p,t)=>{const twitch=Math.max(0,Math.sin(t*.9))**8;p.rotation.z=.22-twitch*.3;p.rotation.y=Math.sin(t*.6)*.2+twitch*Math.sin(t*22)*.12;}}
  ]}
};
