import type {Kit,Vec3} from './kit.ts';
import {color as c} from './palette.ts';

/** A part that moves. It is built once at its pivot and posed every frame. */
export type Moving={build:(kit:Kit)=>void;at:[number,number,number];parent?:number;pose:(part:{rotation:{x:number;y:number;z:number};position:{x:number;y:number;z:number}},time:number,level:number)=>void};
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
/** Lit lampshade with a rim above and below. */
export const shade=(k:Kit,top:number,bottom:number,[x,y,z]:Vec3)=>k.tube(top,bottom,.42,[x,y,z],0xf0c078,{surface:'glow'})
  .tube(top+.02,top+.02,.03,[x,y+.42,z],c.cream).tube(bottom+.01,bottom+.02,.03,[x,y-.02,z],c.cream);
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

/**
 * Desks and chairs fit the seated clip: docs/ACTION-CLIPS.md gives the sizes for a 1.6 m figure, and actors are 1.75 times that.
 * A desk top is thin, and the space under its near side stays open because the feet hang there.
 */
export const DESK_TOP=.91,DESK_EDGE=.735,SEAT_TOP=.525;
const SLAB=.07;
/** A chair and the open laptop in front of it, in the frame of its seat: the worker sits at the origin and faces +Z. */
export function workplace(k:Kit,accent:number,glow:number){
  k.pool('shadow',1.7,1.6,0,.1);
  k.at(0,0,.175,0,()=>{
    for(const turn of [0,Math.PI/2])k.box([.8,.06,.12],[0,.04,0],c.steelDark,{surface:'metal',rotate:[0,turn,0]});
    k.tube(.06,.06,.32,[0,.09,0],c.steel,{surface:'metal',sides:8}).box([.9,.13,.73],[0,SEAT_TOP-.13,0],accent,{round:.05})
      .box([.12,.36,.06],[0,.42,-.5],c.steelDark).box([.86,.48,.12],[0,.65,-.47],accent,{round:.05});
  });
  k.box([.64,.03,.38],[0,DESK_TOP,DESK_EDGE+.24],c.steel,{round:0}).box([.54,.012,.21],[0,DESK_TOP+.03,DESK_EDGE+.2],c.dark,{round:0});
  // The lid leans well back, so the face above it stays in view.
  k.at(0,DESK_TOP+.03,DESK_EDGE+.43,0,()=>k.box([.64,.36,.03],[0,-.03,.09],c.steel,{rotate:[.55,0,0],round:0})
    .screen(.56,.3,[0,.158,.072],glow,'code',[-.55,Math.PI,0]).box([.11,.11,.012],[0,.09,.112],glow,{surface:'glow',rotate:[.55,0,0],round:0}));
}

// Pieces are centred on their map cell and face +Z. Every one stays inside the
// cells that office-world.json already blocks (checked by tests/world3d/room.test.mjs).
export const furniture:Record<string,Piece>={
  computer:{build(k,glow){
    k.pool('shadow',3,2.6,0,-.2);
    k.box([2.1,SLAB,1.265],[0,DESK_TOP-SLAB,-.2325],c.wood,{round:.03}).box([.46,.8,1],[.76,.04,-.2],c.cream).box([.1,.82,1],[-.94,.02,-.2],c.woodDark)
      .box([1.4,.6,.08],[-.18,.2,.26],c.hull).screen(1.16,.44,[-.18,.5,.305],glow,'code');
    for(const y of [.18,.42,.66])k.box([.34,.05,.03],[.76,y,.32],c.steel,{surface:'metal'});
    k.box([.42,.03,.3],[-.62,DESK_TOP,.12],c.white,{rotate:[0,.25,0],round:0});
    mug(k,.6,DESK_TOP,-.5,c.coral);
    k.tube(.13,.15,.05,[.82,DESK_TOP,.14],c.steelDark).tube(.03,.03,.5,[.82,DESK_TOP,.14],c.steel,{sides:8}).tube(.06,.18,.16,[.82,DESK_TOP+.46,.14],c.amber).ball(.07,[.82,DESK_TOP+.46,.14],c.warm,{surface:'glow'});
  }},
  table:{build(k,glow){
    k.pool('shadow',4.6,2.8,0,0);
    k.box([3.265,SLAB,1.665],[-.0325,DESK_TOP-SLAB,-.0325],c.cream,{round:.03}).box([1.9,.74,.7],[.2,.1,.2],c.hull).box([2.1,.1,.9],[.2,.02,.2],c.dark)
      .screen(2.1,.78,[.4,DESK_TOP+.008,.3],glow,'blueprint',[-Math.PI/2,0,0]);
    k.box([.42,.03,.32],[-1.2,DESK_TOP,.56],c.white,{rotate:[0,.3,0],round:0});
    mug(k,0,DESK_TOP,-.45,c.teal);mug(k,1.45,DESK_TOP,-.2,c.coral);
    k.box([1.8,.04,.04],[.2,.3,.56],glow,{surface:'glow',round:0});
  }},
  analysis_station:{build(k,glow){
    k.pool('shadow',5.8,2.8,0,-.1);
    k.box([4.4,SLAB,1.365],[0,DESK_TOP-SLAB,-.1825],c.lilac,{round:.03});
    for(const x of [-1.65,1.65]){
      k.box([.95,.8,1.1],[x,.04,-.15],c.violet);
      for(const y of [.22,.52])k.box([.62,.05,.03],[x,y,.41],c.cream);
    }
    k.box([2.3,.62,.1],[0,.2,.3],c.dark).screen(2.1,.48,[0,.51,.355],glow,'radar');
    // Low scanner on one side, microscope and samples on the other: nothing stands between the worker and the view.
    k.box([1,.2,.72],[-1.5,DESK_TOP,-.15],c.white,{round:.05}).screen(.8,.5,[-1.5,DESK_TOP+.207,-.15],c.cyan,'chart',[-Math.PI/2,0,0]);
    k.box([.36,.08,.44],[1.85,DESK_TOP,-.1],c.white).box([.12,.5,.12],[1.85,DESK_TOP+.06,-.24],c.white).tube(.08,.06,.4,[1.85,DESK_TOP+.22,-.08],c.steelDark,{rotate:[.35,0,0],sides:12});
    k.box([.66,.05,.2],[1.15,DESK_TOP,.2],c.cream,{round:0});
    for(let i=0;i<4;i++)k.tube(.05,.05,.22,[.94+i*.14,DESK_TOP+.04,.2],[c.cyan,c.coral,c.amber,c.leafLight][i],{sides:10,surface:'glow'});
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
        if((i+shelf*2)%8<6)k.box([width,.34+(i*5+shelf)%3*.05,.22],[x+width/2,y+.06,.24],spine[(i*3+shelf)%6],{round:.01,outline:false});
        x+=width+.02;
      }
    }
    k.box([2.5,.04,.04],[0,2.62,.14],glow,{surface:'glow',round:0});
    plant(k,1,2.74,-.2,.42);
  }},
  sample_chamber:{build(k,glow){
    // Waist high for the actors, so that it hides nobody.
    k.pool('shadow',2.9,2.9,0,0);
    k.tube(1,1.1,.36,[0,0,0],c.steelDark,{surface:'metal'}).tube(.92,.92,.1,[0,.36,0],c.cream).ring(.94,.035,[0,.42,0],glow,{surface:'glow'})
      .tube(.92,.86,.14,[0,1.5,0],c.violet).tube(.66,.88,.08,[0,1.64,0],c.lilac).ring(.5,.03,[0,1.73,0],glow,{surface:'glow'})
      .tube(.72,.72,1.04,[0,.46,0],c.cyan,{surface:'glass',sides:28});
    for(let i=0;i<4;i++){const a=i*Math.PI/2;k.tube(.05,.05,1.06,[Math.cos(a)*.82,.45,Math.sin(a)*.82],c.cream,{sides:10});}
  },moving:glow=>[{at:[0,.9,0],build:k=>{
    k.gem(.32,[0,0,0],c.cyan).gem(.15,[.42,-.12,.1],c.lilac).gem(.13,[-.36,.14,-.16],c.white).ring(.56,.018,[0,0,0],glow,{surface:'glow',rotate:[Math.PI/2+.25,0,0]});
  },pose:(p,t,l)=>{p.rotation.y=t*(.4+l);p.position.y=.9+Math.sin(t*1.3)*.06;}}]},
  whiteboard:{build(k,glow){
    k.pool('shadow',3.6,1.7,0,0);
    for(const x of [-1.2,1.2])k.box([.12,2.5,.12],[x,.05,0],c.steel,{surface:'metal'}).box([.14,.08,.85],[x,0,0],c.steelDark,{surface:'metal'});
    k.box([2.75,1.7,.12],[0,1,0],c.violet,{round:.05}).screen(2.55,1.5,[0,1.85,.066],glow,'plan').box([2.3,.08,.2],[0,.94,.14],c.cream);
    [c.coral,c.teal,c.amber].forEach((hex,i)=>k.box([.2,.05,.06],[-.5+i*.3,1.02,.16],hex));
    k.box([.3,.3,.02],[.95,2.2,.08],c.amber,{round:0}).box([.3,.3,.02],[.95,1.84,.08],c.coral,{round:0});
  }},
  briefing_table:{build(k,glow){
    // Centred a little north of its cell so that the seats on its west and north sides have full places.
    k.at(0,0,-.3,0,()=>{
      k.pool('shadow',4.6,5.6,0,0);
      k.box([3.265,SLAB,4.585],[-.0325,DESK_TOP-SLAB,-.1925],c.cream,{round:.03}).box([1.4,.74,2.9],[.35,.1,0],c.hull,{round:.08}).box([1.7,.1,3.2],[.35,.02,0],c.dark)
        .box([.04,.04,2.6],[1.07,.4,0],glow,{surface:'glow',round:0}).box([1.5,.02,3.5],[.45,DESK_TOP,0],c.hullDark,{round:0});
      k.tube(.42,.5,.08,[.45,DESK_TOP+.02,0],c.steelDark,{surface:'metal'}).tube(.3,.3,.03,[.45,DESK_TOP+.09,0],glow,{surface:'glow'}).ring(.6,.02,[.45,DESK_TOP+.025,0],glow,{surface:'glow'});
      for(const z of [-1.2,1.2])k.screen(1.2,.8,[.45,DESK_TOP+.025,z],glow,z<0?'line':'blueprint',[-Math.PI/2,0,0]);
      mug(k,-1.35,DESK_TOP,-.85,c.amber);mug(k,-1.35,DESK_TOP,.8,c.coral);
    });
  },moving:glow=>[{at:[.45,1.85,-.3],build:k=>{for(const turn of [0,1.05,2.1])k.ring(.52,.014,[0,0,0],glow,{surface:'glow',rotate:[0,turn,0]});
    k.ring(.52,.014,[0,0,0],glow,{surface:'glow'}).ball(.5,[0,0,0],glow,{surface:'glass'}).ring(.72,.02,[0,0,0],c.amber,{surface:'glow',rotate:[1.2,.3,0]});},pose:(p,t,l)=>{p.rotation.y=t*(.25+l*.8);p.rotation.z=.35;p.position.y=1.85+Math.sin(t)*.06;}}]},
  lounge:{build(k,glow){
    // Three seats along the back, built to the chair sizes, with open floor in front and the table beyond it.
    k.pool('shadow',7,2.6,0,-.7).pool('shadow',2.2,3.6,-2.5,.3);
    k.disc(0,1.75,.8,1.9,c.cream,1).disc(0,1.5,.8,1.9,c.coralDark,2).disc(0,1.2,.8,1.9,c.amber,3);
    k.box([6.2,.24,1],[0,.12,-.78],c.coralDark,{round:.06}).box([6.2,.84,.34],[0,.24,-1.19],c.coral,{round:.13})
      .box([1.2,.24,2.5],[-2.5,.12,.35],c.coralDark,{round:.06}).box([.34,.84,2.95],[-3.05,.24,.12],c.coral,{round:.13}).box([.24,.62,.95],[3.2,.12,-.86],c.coral,{round:.1});
    for(let i=0;i<3;i++)k.box([1.5,.185,.78],[-.8+i*1.6,.34,-.63],c.coral,{round:.07});
    k.box([1.02,.185,2],[-2.34,.34,.5],c.coral,{round:.07});
    k.box([.52,.46,.18],[-2.55,.52,-.72],c.amber,{round:.08,rotate:[-.3,.5,0]}).box([.46,.18,.46],[-2.4,.52,1.1],c.teal,{round:.08,rotate:[0,.4,.1]});
    k.tube(.72,.72,.1,[.8,.52,2.35],c.wood,{sides:32}).tube(.12,.32,.5,[.8,.03,2.35],c.woodDark);
    for(const [x,z,hex] of [[2.95,2.1,c.teal],[1.95,2.8,c.amber]])k.ball(.46,[x,.27,z],hex,{squash:.6,detail:1}).tube(.2,.2,.03,[x,.52,z],c.cream,{sides:12});
    mug(k,.6,.62,2.2,c.white);mug(k,1.05,.62,2.5,c.teal);k.box([.34,.05,.26],[.9,.62,2.05],c.lilac,{rotate:[0,.5,0],round:.01});
    k.tube(.26,.32,.06,[3.35,.02,-1.6],c.steelDark).tube(.035,.035,2.2,[3.35,.06,-1.6],c.steel,{sides:8});shade(k,.2,.42,[3.35,2.15,-1.6]);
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
    k.pool('shadow',7.4,3.9,0,-.3);
    // Work counter along the back, a control block on the left and an output belt in front.
    k.box([6,.79,.55],[0,.05,-.45],c.coralDark,{round:.08}).box([6.2,SLAB,1.565],[0,DESK_TOP-SLAB,-.8825],c.cream,{round:.03}).box([.12,.8,1.2],[0,.04,-.95],c.coralDark)
      .box([1.4,.79,1.2],[-2.3,.05,.35],c.orange,{round:.08}).box([1.54,SLAB,1.35],[-2.3,DESK_TOP-SLAB,.33],c.cream,{round:.03});
    k.box([4.5,.42,.9],[.8,.05,.42],c.orange,{round:.05}).box([4.3,.06,.66],[.8,.47,.42],c.dark,{round:0});
    for(let i=0;i<4;i++)k.box([.8,.05,.04],[-.85+i*1.1,.3,.88],c.cream);
    [[-.7,c.lilac,.34],[.35,c.amber,.4],[1.35,c.teal,.32],[2.35,c.coral,.38]].forEach(([x,hex,size],i)=>k.box([size,size*.8,size],[x,.53,.42],hex,{rotate:[0,i*.5-.4,0]}));
    k.screen(1.9,.8,[-.4,DESK_TOP+.008,-.62],glow,'blueprint',[-Math.PI/2,0,0]);
    k.box([.95,.62,.08],[-2.3,DESK_TOP+.1,.6],c.dark,{rotate:[-.25,.35,0]}).screen(.82,.5,[-2.28,DESK_TOP+.41,.65],glow,'code',[-.25,.35,0]);
    k.tube(.42,.5,.14,[1.35,DESK_TOP,-.55],c.steelDark,{surface:'metal'});
    k.box([.34,.24,.3],[2.8,DESK_TOP,-.35],c.lilac);
  },moving:()=>[
    // The arm always leans over the belt, never over the aisle behind the counter.
    {at:[1.35,DESK_TOP+.14,-.55],build:k=>{k.tube(.3,.34,.24,[0,0,0],c.dark).ball(.24,[0,.34,0],c.orange);},pose:(p,t,l)=>{p.rotation.y=-.65+Math.sin(t*(.5+l))*.5;}},
    {parent:0,at:[0,.34,0],build:k=>{k.box([.24,1.25,.24],[0,0,0],c.orange,{round:.08}).ball(.19,[0,1.25,0],c.dark);},pose:(p,t,l)=>{p.rotation.z=-.55+Math.sin(t*(.8+l)+1)*.16;}},
    {parent:1,at:[0,1.25,0],build:k=>{k.box([.18,.95,.18],[0,0,0],c.amber,{round:.06}).tube(.05,.13,.22,[0,.9,0],c.steel,{sides:10}).ball(.06,[0,1.13,0],c.cyan,{surface:'glow'});},pose:(p,t,l)=>{p.rotation.z=-1.75+Math.sin(t*(1.1+l))*.22;}}
  ]},
  // Planter with benches in the middle of the main corridor.
  garden:{build(k,glow){
    k.pool('shadow',4.8,2.9,0,0).pool('light',6.4,4.6,0,0,c.warm);
    k.box([3.7,.1,1.7],[0,0,0],c.steelDark,{round:.03}).box([3.5,.05,1.5],[0,.1,0],glow,{surface:'glow',round:0}).box([1.9,.5,1.6],[0,.15,0],c.cream,{round:.08}).box([1.66,.04,1.36],[0,.64,0],c.soil,{round:0});
    for(const x of [-1,1]){
      k.box([.82,.3,1.4],[x*1.37,.15,0],c.white,{round:.05});
      for(let i=0;i<4;i++)k.box([.86,.07,.3],[x*1.37,.45,-.51+i*.34],c.wood,{round:.02});
    }
    k.tube(.07,.11,1.1,[-.15,.66,-.1],c.woodDark,{sides:8});
    k.ball(.62,[-.15,1.95,-.1],c.leaf,{squash:.8,detail:1}).ball(.42,[.3,1.7,.15],c.leafLight,{squash:.8,detail:1}).ball(.38,[-.55,1.65,.1],c.leafDark,{squash:.8,detail:1});
    plant(k,.55,.66,.4,.42);plant(k,-.6,.66,.42,.36);
    for(const [x,z,hex] of [[.1,.5,c.coral],[.72,-.35,c.amber],[-.65,-.4,c.lilac],[-.2,.52,c.amber]])k.ball(.09,[x,.8,z],hex);
  }},
  power_cell:{build(k,glow){
    k.pool('shadow',3.4,3,.35,0);
    k.box([2.5,.2,1.7],[.35,0,0],c.steelDark,{surface:'metal'});
    for(const [x,z,h] of [[-.4,-.3,1.15],[.4,-.35,1.35],[1.15,.1,.9]] as const){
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

