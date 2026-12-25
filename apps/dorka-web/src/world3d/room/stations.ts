import type {Kit} from './kit.ts';
import type {Moving} from './furniture.ts';
import {color as c} from './palette.ts';

/**
 * What stands at a place with a `use`, in the frame of who uses it: feet at the origin, facing +Z.
 * Hands and eyes must meet these things, so sizes follow docs/ACTION-CLIPS.md, times the actor scale of 1.75.
 * Uses that are missing here belong to a piece that stands there anyway, such as the arcade machine.
 */
export type Station={
  build:(k:Kit,accent:number,glow:number)=>void;
  /** The third argument of `pose` is how much the place is in use, 0 to 1. */
  moving?:(glow:number)=>Moving[];
  /** What rises or falls from `at` every so many seconds while somebody is busy here. */
  gives?:{kind:'notes'|'hearts'|'drops'|'sparks';every:number;at:[number,number,number]};
};

/** Metres per second, close to how fast the feet slide back in the `workout` clip. */
const BELT=2.6;
export const stations:Readonly<Record<string,Station>>={
  music:{build(k,accent,glow){
    const top=.8225,near=.455,far=.665,middle=.68;
    k.pool('shadow',2,1.1,0,middle);
    for(const s of [-1,1])k.box([.06,.92,.06],[s*.3,-.06,middle],c.steelDark,{surface:'metal',rotate:[0,0,s*.62],round:0,outline:false});
    k.box([1.5,.13,.48],[0,top-.15,middle],c.dark,{round:.04}).box([1.36,.02,far-near],[0,top-.02,(near+far)/2],c.white,{round:0,outline:false});
    for(let i=0;i<15;i++)if(i%7!==2&&i%7!==6)k.box([.045,.02,.12],[-.6+i*.0905,top,far-.06],c.dark,{round:0,outline:false});
    k.box([.4,.012,.07],[-.4,top-.02,.8],glow,{surface:'glow',round:0});
    [accent,c.amber,c.coral].forEach((hex,i)=>k.tube(.025,.025,.03,[.2+i*.14,top-.02,.8],hex,{sides:8}));
  },gives:{kind:'notes',every:.6,at:[.2,1.15,1.15]}},
  water:{build(k,accent){
    // A flower box between the feet and the front wall.
    k.pool('shadow',2.2,1.2,0,1.18).box([1.7,.6,.46],[0,.04,1.18],c.cream,{round:.05}).box([1.76,.08,.5],[0,.62,1.18],accent,{round:.02}).box([1.6,.02,.38],[0,.7,1.18],c.soil,{round:0,outline:false});
    [c.coral,c.amber,c.lilac,c.white,c.coral,c.amber].forEach((hex,i)=>{
      const x=-.68+i*.272,z=1.14+(i%2)*.1,up=.72+(i*2%3)*.05;
      k.ball(.13,[x,up+.02,z],[c.leaf,c.leafLight,c.leafDark][i%3],{squash:.8,detail:1}).tube(.015,.015,.14,[x,up+.08,z],c.leafDark,{sides:5}).ball(.065,[x,up+.25,z],hex,{squash:.75,detail:1});
    });
  },gives:{kind:'drops',every:.09,at:[0,.9,.92]}},
  workout:{build(k,accent,glow){
    k.pool('shadow',1.7,2.8,0,0);
    k.box([1.06,.05,2.05],[0,-.02,-.02],c.cream,{round:0}).box([.8,.012,1.9],[0,.03,-.02],c.dark,{round:0});
    for(const s of [-1,1])k.box([.08,1,.08],[s*.5,.02,.94],c.cream).box([.08,.08,.5],[s*.5,.865,.7],c.orange);
    k.box([1.08,.07,.07],[0,.885,.83],c.orange).box([.7,.34,.08],[0,.95,.98],accent,{rotate:[-.35,0,0]}).screen(.58,.24,[0,1.12,.925],glow,'line',[.35,Math.PI,0]);
  },moving:()=>{
    // The stripes on the belt run back only while somebody walks on it.
    const gap=.38;
    let run=0,last=0;
    return [{at:[0,.042,-.96],build:k=>{for(let i=0;i<5;i++)k.box([.8,.004,.03],[0,0,i*gap],c.steelDark,{round:0,outline:false});},
      pose:(p,t,level)=>{run=(run+(t-last)*level*BELT)%gap;last=t;p.position.z=-.96+gap-run;}}];
  }},
  pet:{build(k,accent){
    k.pool('shadow',1,1.2,0,.78).tube(.42,.46,.04,[0,0,.78],accent,{sides:18}).tube(.13,.1,.07,[.68,0,.7],c.cyan,{sides:12});
  },moving:()=>[
    // It stands with its head to the visitor and arches its back a little.
    {at:[0,.04,.78],build:k=>{
      const fur=c.orange;
      k.ball(.15,[0,.23,.03],fur,{detail:1}).ball(.14,[0,.21,-.07],fur,{detail:1});
      for(const x of [-.08,.08])for(const z of [-.12,.12])k.tube(.04,.035,.18,[x,0,z],c.cream,{sides:8});
      for(const z of [-.02,.08])k.box([.16,.02,.035],[0,.365,z],c.woodDark,{round:0,outline:false});
    },pose:(p,t)=>{p.position.y=.04+Math.sin(t*1.6)*.006;}},
    {parent:0,at:[0,.3,-.185],build:k=>{
      const fur=c.orange;
      k.ball(.125,[0,0,0],fur,{squash:.88,detail:1}).box([.09,.05,.02],[0,-.07,-.115],c.cream,{round:0,outline:false});
      for(const s of [-1,1])k.box([.07,.08,.04],[s*.075,.05,.01],fur,{rotate:[0,0,s*-.7],round:0,outline:false}).ball(.018,[s*.05,.01,-.115],c.dark,{detail:0});
    },pose:(p,t,level)=>{p.rotation.z=Math.sin(t*1.3)*.09;p.rotation.x=Math.sin(t*.8)*.06+level*.16;}},
    {parent:0,at:[0,.28,.16],build:k=>{k.tube(.028,.042,.34,[0,0,0],c.orange,{sides:8}).ball(.042,[0,.35,0],c.cream,{detail:0});},pose:(p,t)=>{p.rotation.z=Math.sin(t*2.1)*.5;p.rotation.x=.3;}}
  ],gives:{kind:'hearts',every:.9,at:[.1,.7,1.15]}},
  observe:{build(k,accent,glow){
    // The eyepiece is a little to the right, which is -x for someone who faces +z.
    const side=-.1225,eye=1.505,near=.63,tilt=-.42;
    k.pool('shadow',1.6,1.6,side,1.2);
    for(let i=0;i<3;i++)k.at(side,0,1.2,i*2.094+.5,()=>k.tube(.028,.035,1.56,[0,-.02,.26],c.wood,{rotate:[-.33,0,0],sides:8}));
    k.at(side,eye,near,0,()=>k.tube(.085,.085,.14,[0,-.02,.57],c.steelDark,{sides:12}).tube(.05,.065,.16,[0,-.05,.06],c.dark,{rotate:[Math.PI/2+tilt,0,0],sides:12})
      .tube(.1,.1,.5,[0,-.1,.36],accent,{rotate:[Math.PI/2+tilt,0,0],sides:16}).tube(.17,.14,.72,[0,.08,.92],c.white,{rotate:[Math.PI/2+tilt,0,0],sides:18})
      .tube(.19,.19,.07,[0,.56,1.27],accent,{rotate:[Math.PI/2+tilt,0,0],sides:18}).tube(.16,.16,.01,[0,.61,1.31],glow,{surface:'glow',rotate:[Math.PI/2+tilt,0,0],sides:18}));
  }},
  repair:{build(k,accent){
    k.pool('shadow',1.4,1.2,0,.85).box([.8,.44,.5],[0,.02,.87],c.wood,{round:.03});
    for(const y of [.1,.3])k.box([.82,.06,.52],[0,y,.87],c.woodDark,{round:0,outline:false});
    k.box([.4,.2,.24],[.78,.02,.75],c.red,{round:.03}).box([.26,.05,.05],[.78,.27,.75],c.steelDark,{round:0,outline:false});
    // The loose bolt sits on the chest, a little to the right.
    k.box([.4,.4,.3],[0,.53,.8],accent,{round:.06}).tube(.055,.055,.06,[-.0875,.7575,.625],c.amber,{rotate:[Math.PI/2,0,0],sides:6}).box([.12,.08,.02],[.09,.74,.645],c.dark,{round:0,outline:false});
    for(const s of [-1,1])k.tube(.07,.07,.1,[s*.14,.46,.8],c.dark,{sides:10});
  },moving:glow=>[
    // Its head hangs loose until someone has fixed it.
    {at:[0,.94,.8],build:k=>{k.box([.36,.25,.29],[0,.01,0],c.white,{round:.07}).tube(.012,.012,.12,[.08,.26,0],c.steel,{sides:6}).ball(.03,[.08,.4,0],c.red,{surface:'glow',detail:0});
      for(const s of [-1,1])for(const z of [-.145,.145])k.ball(.035,[s*.08,.14,z],glow,{surface:'glow',detail:0});},
      pose:(p,t,level)=>{const loose=1-level*.8,twitch=Math.max(0,Math.sin(t*.9))**8*loose;p.rotation.z=.22*loose-twitch*.3;p.rotation.y=Math.sin(t*.6)*.2*loose+twitch*Math.sin(t*22)*.12;}}
  ],gives:{kind:'sparks',every:.8,at:[-.0875,.78,.6]}}
};
