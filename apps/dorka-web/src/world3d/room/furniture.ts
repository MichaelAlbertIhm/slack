import type {Kit} from './kit.ts';
import {color as c} from './palette.ts';

/** A part that moves. It is built once at its pivot and posed every frame. */
export type Moving={build:(kit:Kit)=>void;at:[number,number,number];parent?:number;pose:(part:{rotation:{x:number;y:number;z:number};position:{y:number}},time:number,level:number)=>void};
type Piece={build:(kit:Kit,glow:number)=>void;moving?:(glow:number)=>Moving[]};

export function plant(k:Kit,x:number,y:number,z:number,size:number){
  k.at(x,y,z,x*7+z,()=>{
    for(let i=0;i<6;i++){
      const a=i*1.05,r=size*.32;
      k.ball(size*(.3+(i%3)*.05),[Math.cos(a)*r,size*(.42+(i%2)*.3),Math.sin(a)*r],[c.leaf,c.leafLight,c.leafDark][i%3],{squash:.8,detail:1});
    }
    k.ball(size*.34,[0,size*.95,0],c.leafLight,{squash:.85,detail:1});
  });
}
/** Broad-leaved pot plant. `kind` picks the silhouette. */
export function greenery(k:Kit,x:number,y:number,z:number,size:number,kind=0){
  const tones=[c.leaf,c.leafLight,c.leafDark];
  if(kind%3===2){plant(k,x,y,z,size*.8);return;}
  const tall=kind%3===1,count=tall?11:14;
  for(let i=0;i<count;i++){
    const turn=i*2.4+x,ring=i/count;
    if(tall)k.leaf(size*(1.5-ring*.5),size*.2,[x,y,z],turn,1.45-ring*.55,tones[i%3]);
    else k.leaf(size*(.75+ring*.45),size*.5,[x,y+size*(.75-ring*.6),z],turn,1.05-ring*.6,tones[i%3]);
  }
  if(!tall)k.tube(.03,.04,size*.75,[x,y,z],c.woodDark,{sides:6});
}
const mug=(k:Kit,x:number,y:number,z:number,hex:number)=>k.tube(.075,.065,.16,[x,y,z],hex,{sides:12});

// Pieces are centred on their map cell and face +Z. Every one stays inside the
// cells that office-world.json already blocks (checked by tests/world3d/room.test.mjs).
export const furniture:Record<string,Piece>={
  computer:{build(k,glow){
    k.pool('shadow',3,2.8,0,0);
    k.box([2.1,.12,1.05],[0,1.02,-.1],c.wood,{round:.05}).box([.5,.98,.92],[.72,.04,-.1],c.cream)
      .box([.12,1,.9],[-.9,.02,-.1],c.woodDark);
    for(const y of [.18,.48,.78])k.box([.36,.05,.03],[.72,y,.37],c.steel,{surface:'metal'});
    k.box([.4,.04,.3],[-.1,1.14,-.32],c.dark).box([.1,.3,.08],[-.1,1.16,-.38],c.steel,{surface:'metal'})
      .box([1.24,.82,.09],[-.1,1.38,-.34],c.dark,{round:.04}).screen(1.12,.7,[-.1,1.79,-.288],glow,'code');
    k.at(.79,0,0,-.38,()=>k.box([.62,.72,.08],[.02,1.36,-.18],c.dark,{round:.04}).screen(.52,.6,[.02,1.72,-.133],c.amber,'chart'));
    k.box([.78,.04,.26],[-.15,1.14,.16],c.white,{round:.02}).box([.14,.05,.2],[.42,1.14,.16],c.white,{round:.02});
    mug(k,-.78,1.14,.12,c.coral);
    k.tube(.03,.03,.5,[-.86,1.14,-.4],c.steel,{sides:8}).tube(.06,.18,.16,[-.86,1.6,-.4],c.amber).ball(.07,[-.86,1.6,-.4],c.warm,{surface:'glow'});
  }},
  table:{build(k,glow){
    k.pool('shadow',4.8,2.9,0,0);
    k.box([3.5,.16,1.9],[0,.95,0],c.cream,{round:.07}).box([2.5,.7,.9],[0,.25,0],c.hull).box([2.9,.12,1.25],[0,.1,0],c.dark)
      .screen(3.1,1.52,[0,1.118,0],glow,'blueprint',[-Math.PI/2,0,0]);
    k.box([.5,.03,.36],[-1.3,1.12,.62],c.white,{rotate:[0,.3,0],round:.01}).box([.5,.03,.36],[1.25,1.12,-.6],c.white,{rotate:[0,-.2,0],round:.01});
    mug(k,1.4,1.12,.6,c.teal);
    k.box([2.7,.04,.04],[0,.3,.46],glow,{surface:'glow',round:0});
  }},
  analysis_station:{build(k,glow){
    k.pool('shadow',5.8,2.8,0,0);
    k.box([4.4,.14,1.15],[0,1,-.05],c.lilac,{round:.06}).box([1,.96,1],[-1.55,.04,-.05],c.violet).box([1,.96,1],[1.55,.04,-.05],c.violet);
    for(const x of [-1.55,1.55])for(const y of [.25,.6])k.box([.7,.05,.03],[x,y,.46],c.cream);
    k.box([1.9,1.15,.1],[-.7,1.3,-.4],c.dark).screen(1.76,1.01,[-.7,1.875,-.345],glow,'radar');
    k.at(1.05,0,-.22,-.32,()=>k.box([1.25,.95,.1],[0,1.3,0],c.dark).screen(1.12,.82,[0,1.775,.055],c.cyan,'chart'));
    k.box([1,.04,.32],[-.6,1.14,.2],c.white,{round:.02});
    // Microscope
    k.box([.36,.08,.44],[1.95,1.14,.12],c.white).box([.12,.55,.12],[1.95,1.2,-.02],c.white).tube(.08,.06,.42,[1.95,1.4,.14],c.steelDark,{rotate:[.35,0,0],sides:12});
    for(let i=0;i<4;i++)k.tube(.05,.05,.22,[.55+i*.14,1.14,.3],[c.cyan,c.coral,c.amber,c.leafLight][i],{sides:10,surface:'glow'});
  }},
  bookshelf:{build(k,glow){
    k.pool('shadow',3.8,2,0,-.1);
    k.box([2.9,2.7,.75],[0,.04,-.25],c.violet,{round:.06}).box([2.66,2.46,.1],[0,.16,.1],c.dark,{round:.02});
    const spine=[c.coral,c.cream,c.teal,c.amber,c.lilac,c.white];
    for(let shelf=0;shelf<4;shelf++){
      const y=.2+shelf*.6;
      k.box([2.66,.06,.34],[0,y,.22],c.lilac,{round:.01});
      for(let i=0,x=-1.22;x<1.2;i++){
        const width=.09+(i*7+shelf*3)%4*.025;
        if((i+shelf*2)%8<6)k.box([width,.34+(i*5+shelf)%3*.05,.22],[x+width/2,y+.06,.24],spine[(i*3+shelf)%6],{round:.01});
        x+=width+.02;
      }
    }
    k.box([2.5,.04,.04],[0,2.62,.14],glow,{surface:'glow',round:0});
    plant(k,1,2.74,-.2,.42);
  }},
  sample_chamber:{build(k,glow){
    k.pool('shadow',2.9,2.9,0,0);
    k.tube(1,1.1,.4,[0,0,0],c.steelDark,{surface:'metal'}).tube(.92,.92,.14,[0,.4,0],c.cream).ring(.94,.035,[0,.48,0],glow,{surface:'glow'})
      .tube(.98,.9,.4,[0,2.5,0],c.leaf,{surface:'metal'}).tube(.6,.98,.16,[0,2.9,0],c.leafDark)
      .tube(.72,.72,1.98,[0,.53,0],c.cyan,{surface:'glass',sides:28});
    for(let i=0;i<4;i++){const a=i*Math.PI/2+.78;k.tube(.06,.06,2,[Math.cos(a)*.85,.52,Math.sin(a)*.85],c.cream,{sides:10});}
  },moving:glow=>[{at:[0,1.5,0],build:k=>{k.gem(.4,[0,0,0],glow,{surface:'glow'});},pose:(p,t,l)=>{p.rotation.y=t*(.4+l);p.rotation.x=.5;p.position.y=1.5+Math.sin(t*1.3)*.12;}}]},
  whiteboard:{build(k,glow){
    k.pool('shadow',3.6,1.7,0,0);
    for(const x of [-1.2,1.2])k.box([.12,2.5,.12],[x,.05,0],c.steel,{surface:'metal'}).box([.14,.08,.85],[x,0,0],c.steelDark,{surface:'metal'});
    k.box([2.75,1.7,.12],[0,1,0],c.violet,{round:.05}).screen(2.55,1.5,[0,1.85,.066],glow,'chart').box([2.3,.08,.2],[0,.94,.14],c.cream);
    [c.coral,c.teal,c.amber].forEach((hex,i)=>k.box([.2,.05,.06],[-.5+i*.3,1.02,.16],hex));
    k.box([.3,.3,.02],[.95,2.2,.08],c.amber,{round:0}).box([.3,.3,.02],[.95,1.84,.08],c.coral,{round:0});
  }},
  briefing_table:{build(k,glow){
    k.pool('shadow',5,5,0,0);
    k.tube(.75,1,.8,[0,.05,0],c.hull).tube(1.55,1.5,.16,[0,.85,0],c.cream,{sides:44}).tube(1.3,1.3,.03,[0,1.005,0],c.hullDark,{sides:44})
      .ring(1.32,.025,[0,1.035,0],glow,{surface:'glow'}).tube(.42,.5,.08,[0,1.03,0],c.steelDark,{surface:'metal'}).tube(.3,.3,.03,[0,1.1,0],glow,{surface:'glow'});
    for(let i=0;i<6;i++){const a=i*Math.PI/3+.5;k.box([.3,.03,.42],[Math.cos(a)*1.02,1.03,Math.sin(a)*1.02],i%2?c.white:c.dark,{rotate:[0,-a+Math.PI/2,0],round:.01});}
  },moving:glow=>[{at:[0,1.9,0],build:k=>{for(const turn of [0,1.05,2.1])k.ring(.52,.014,[0,0,0],glow,{surface:'glow',rotate:[0,turn,0]});
    k.ring(.52,.014,[0,0,0],glow,{surface:'glow'}).ball(.5,[0,0,0],glow,{surface:'glass'}).ring(.72,.02,[0,0,0],c.amber,{surface:'glow',rotate:[1.2,.3,0]});},pose:(p,t,l)=>{p.rotation.y=t*(.25+l*.8);p.rotation.z=.35;p.position.y=1.9+Math.sin(t)*.06;}}]},
  lounge:{build(k,glow){
    k.pool('shadow',7,3.6,0,-.2);
    k.tube(1.7,1.7,.03,[.5,.01,.75],c.cream,{sides:44}).tube(1.45,1.45,.035,[.5,.012,.75],c.coralDark,{sides:44}).tube(1.2,1.2,.04,[.5,.014,.75],c.amber,{sides:44});
    k.box([5.4,.42,1.15],[0,.16,-1.05],c.coralDark,{round:.1}).box([5.4,.85,.36],[0,.5,-1.5],c.coral,{round:.14})
      .box([1.15,.42,2.1],[-2.6,.16,.3],c.coralDark,{round:.1}).box([.36,.85,2.9],[-3.1,.5,-.15],c.coral,{round:.14});
    for(let i=0;i<4;i++)k.box([1.14,.26,1],[-1.45+i*1.2,.52,-.95],c.coral,{round:.11});
    k.box([1,.26,1.5],[-2.45,.52,.5],c.coral,{round:.11});
    k.box([.56,.5,.2],[-1.7,.74,-1.12],c.amber,{round:.1,rotate:[-.3,.2,0]}).box([.56,.5,.2],[1.8,.74,-1.12],c.teal,{round:.1,rotate:[-.3,-.15,0]});
    k.tube(.72,.72,.1,[.5,.52,.75],c.wood,{sides:32}).tube(.12,.32,.5,[.5,.03,.75],c.woodDark);
    mug(k,.3,.62,.6,c.white);mug(k,.75,.62,.9,c.teal);k.box([.34,.05,.26],[.6,.62,.5],c.lilac,{rotate:[0,.5,0],round:.01});
    k.tube(.26,.32,.06,[3.05,.02,-1.35],c.steelDark).tube(.035,.035,2.2,[3.05,.06,-1.35],c.steel,{sides:8}).tube(.2,.42,.42,[3.05,2.15,-1.35],c.cream).ball(.16,[3.05,2.16,-1.35],c.warm,{surface:'glow'});
    k.pool('light',4,4,2.4,-.6,glow);
  }},
  galley:{build(k,glow){
    k.pool('shadow',4,3.8,0,0);
    k.box([1.05,2.6,1],[-1.05,.04,-.7],c.amber,{round:.1}).box([.92,1.45,.05],[-1.05,1.08,-.19],c.cream).box([.92,.85,.05],[-1.05,.16,-.19],c.cream)
      .box([.06,.5,.08],[-.7,1.35,-.14],c.steel,{surface:'metal'}).box([.06,.35,.08],[-.7,.5,-.14],c.steel,{surface:'metal'});
    k.box([2,1,1],[.52,.04,-.7],c.leaf).box([2.12,.12,1.12],[.52,1.04,-.7],c.cream);
    for(const x of [.05,.98])k.box([.8,.72,.04],[x,.18,-.19],c.leafDark).box([.3,.05,.05],[x,.78,-.16],c.cream);
    k.box([.62,.78,.6],[.18,1.16,-.78],c.coralDark,{surface:'metal'}).box([.44,.3,.06],[.18,1.26,-.47],c.dark).tube(.09,.07,.18,[.18,1.17,-.42],c.white,{sides:12})
      .box([.34,.08,.03],[.18,1.74,-.47],glow,{surface:'glow',round:0});
    k.ball(.12,[.95,1.26,-.6],c.coral).ball(.12,[1.14,1.26,-.72],c.amber).ball(.12,[1.02,1.26,-.82],c.leafLight).tube(.32,.2,.12,[1.04,1.16,-.7],c.white);
    for(const x of [-.35,.55,1.35])k.tube(.28,.28,.1,[x,.74,.62],c.wood).tube(.04,.04,.72,[x,.03,.62],c.steel,{sides:8,surface:'metal'}).tube(.22,.26,.05,[x,0,.62],c.steelDark);
  }},
  hydroponics:{build(k,glow){
    k.pool('shadow',5.2,2.6,0,0);
    k.box([4.1,.72,1.15],[0,.04,0],c.leafDark,{round:.08}).box([4.2,.1,1.25],[0,.72,0],c.leaf).box([3.9,.06,.95],[0,.79,0],c.soil);
    for(let i=0;i<7;i++)plant(k,-1.68+i*.56,.8,(i%2?.16:-.16),.5+(i*3%4)*.07);
    for(const x of [-1.98,1.98])k.box([.09,1.75,.09],[x,.76,0],c.cream);
    k.box([4.06,.12,.34],[0,2.46,0],c.cream).box([3.8,.05,.2],[0,2.41,0],0xe9b8ff,{surface:'glow',round:0});
    k.box([.5,.26,.03],[1.5,.3,.58],c.dark).screen(.44,.2,[1.5,.43,.6],glow,'chart');
  }},
  fabricator:{build(k,glow){
    k.pool('shadow',7.4,3.9,0,0);
    k.box([5.2,.96,1.5],[.4,.05,.1],c.coralDark,{round:.08}).box([4.62,.14,1.66],[.77,1.01,.1],c.cream).box([1.4,1.02,2.6],[-2.3,.05,-.2],c.orange,{round:.08}).box([1.54,.14,2.74],[-2.3,1.02,-.2],c.cream);
    for(let i=0;i<4;i++)k.box([.95,.62,.05],[-.85+i*1.1,.22,.86],c.orange).box([.36,.06,.06],[-.85+i*1.1,.66,.89],c.cream);
    k.box([2.4,.05,1.1],[1.4,1.15,.1],c.dark,{round:.02}).screen(2.2,.95,[1.4,1.205,.1],glow,'blueprint',[-Math.PI/2,0,0]);
    k.box([.95,.62,.08],[-2.35,1.3,.5],c.dark,{rotate:[-.25,.35,0]}).screen(.82,.5,[-2.33,1.61,.55],glow,'code',[-.25,.35,0]);
    k.box([.5,.34,.4],[2.55,1.15,-.25],c.amber).box([.34,.24,.3],[2.6,1.49,-.25],c.lilac).tube(.42,.5,.16,[-.35,1.14,-.05],c.steelDark,{surface:'metal'});
  },moving:()=>[
    {at:[-.35,1.3,-.05],build:k=>{k.tube(.3,.34,.24,[0,0,0],c.dark).ball(.24,[0,.34,0],c.orange);},pose:(p,t,l)=>{p.rotation.y=.25+Math.sin(t*(.5+l))*.55;}},
    {parent:0,at:[0,.34,0],build:k=>{k.box([.24,1.25,.24],[0,0,0],c.orange,{round:.08}).ball(.19,[0,1.25,0],c.dark);},pose:(p,t,l)=>{p.rotation.z=-.55+Math.sin(t*(.8+l)+1)*.16;}},
    {parent:1,at:[0,1.25,0],build:k=>{k.box([.18,.95,.18],[0,0,0],c.amber,{round:.06}).tube(.05,.13,.22,[0,.9,0],c.steel,{sides:10}).ball(.06,[0,1.13,0],c.cyan,{surface:'glow'});},pose:(p,t,l)=>{p.rotation.z=-1.75+Math.sin(t*(1.1+l))*.22;}}
  ]},
  power_cell:{build(k,glow){
    k.pool('shadow',3.4,3,.35,0);
    k.box([2.5,.2,1.7],[.35,0,0],c.steelDark,{surface:'metal'});
    for(const [x,z,h] of [[-.4,-.3,1.9],[.4,-.35,2.15],[1.15,.1,1.45]] as const){
      k.tube(.36,.36,h,[x,.2,z],c.amber).tube(.4,.4,.14,[x,.24,z],c.woodDark).tube(.38,.3,.18,[x,.2+h,z],c.cream)
        .tube(.37,.37,.12,[x,.2+h*.42,z],c.red,{surface:'glow'}).tube(.37,.37,.12,[x,.2+h*.62,z],glow,{surface:'glow'});
    }
    k.box([.7,.8,.45],[-.1,.2,.5],c.hull).screen(.5,.34,[-.1,.75,.73],glow,'radar');
    k.pool('light',4.6,4,.3,.2,c.amber);
  }},
  drone_dock:{build(k,glow){
    k.pool('shadow',2.8,2.8,0,0);
    k.tube(1.05,1.18,.26,[0,0,0],c.steelDark,{surface:'metal',sides:8}).tube(.86,.86,.05,[0,.25,0],c.hullDark,{sides:8}).ring(.7,.035,[0,.31,0],glow,{surface:'glow'});
    k.box([.3,.03,.1],[0,.3,0],c.amber,{round:0}).box([.1,.03,.3],[0,.3,0],c.amber,{round:0}).pool('light',3.6,3.6,0,0,glow);
  },moving:glow=>[
    {at:[0,1.15,0],build:k=>{
      k.ball(.36,[0,0,0],c.lilac,{squash:.7}).ball(.17,[0,.02,.27],c.dark).ball(.08,[0,.03,.4],glow,{surface:'glow'});
      for(const x of [-1,1])for(const z of [-1,1])k.box([.08,.06,.6],[x*.32,.02,z*.32],c.steel,{rotate:[0,x*z*.785,0]}).ring(.22,.03,[x*.54,.12,z*.54],c.cream);
    },pose:(p,t,l)=>{p.position.y=1.15+Math.sin(t*1.7)*.12+l*.35;p.rotation.y=Math.sin(t*.5)*.6;p.rotation.z=Math.sin(t*1.1)*.05;}}
  ]}
};

