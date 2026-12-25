import {c,family,hue,pairs,type Design,type Pen} from './pen.ts';

type Tub=readonly [string,(p:Pen,r:number)=>number];
const tubs:Record<string,Tub>={
  round:['둥근 화분',(p,r)=>{const h=r*1.3;p.tube(r,r*.72,h,0,0,0,p.main,12).tube(r*.88,r*.88,.02,0,h-.01,0,c.soil,10);return h;}],
  box:['네모 화분',(p,r)=>{const h=r*1.5;p.bar(r*1.75,h,r*1.75,0,0,0,p.main).chip(r*1.5,.02,r*1.5,0,h-.01,0,c.soil);return h;}],
  basket:['바구니',(p,r)=>{const h=r*1.25;p.tube(r*.95,r*.8,h,0,0,0,hue.sand,10).tube(r*.99,r*.99,.04,0,h-.04,0,p.wood,10).tube(r*.9,r*.88,.04,0,h*.45,0,p.wood,10).tube(r*.85,r*.85,.012,0,h,0,c.soil,8);return h;}],
  stand:['다리 화분',(p,r)=>{const h=r*2.1;p.legs(r*1.6,r*1.6,h*.55,p.wood,'square',.04).tube(r*.95,r*.75,h*.6,0,h*.4,0,p.main,12).tube(r*.82,r*.82,.02,0,h-.01,0,c.soil,10);return h;}]
};
type Plant=readonly [string,(p:Pen,y:number,h:number,r:number)=>void];
const plants:Record<string,Plant>={
  monstera:['몬스테라',(p,y,h,r)=>{p.leaves(6,Math.min(h*.85,r*1.55),r*.7,0,y,0,1.25,.4);p.leaves(3,Math.min(h*.98,r*2.3),r*.62,0,y,0,1.5,.1);}],
  snake:['산세비에리아',(p,y,h,r)=>{for(let i=0;i<9;i++){const a=i*2.4,q=i?r*(.2+i*.036):0,t=h*(i?.96-i*.065:.98);p.k.tube(.004,r*.17,t,[Math.sin(a)*q,y,Math.cos(a)*q],[c.leafDark,c.leaf,c.leafLight][i%3],{sides:4,outline:false,rotate:[Math.cos(a)*.09,0,-Math.sin(a)*.09]});}}],
  fig:['떡갈고무나무',(p,y,h,r)=>{p.stick([0,y,0],[.02,y+h*.75,0],.045,c.woodDark);for(let i=0;i<9;i++){const a=i*2.4,q=r*(.62-i*.05);p.ball(r*(.52-i*.012),Math.sin(a)*q,y+h*(.38+i*.066),Math.cos(a)*q,[c.leaf,c.leafDark,c.leafLight][i%3],.5,0);}}],
  palm:['야자',(p,y,h,r)=>{p.stick([0,y,0],[.03,y+h*.64,0],.06,c.wood);p.leaves(9,Math.min(h*.5,r*1.25),r*.44,.03,y+h*.62,0,1.05,.5);}],
  topiary:['공 모양 나무',(p,y,h,r)=>{p.tube(.03,.035,h*.8,0,y,0,c.woodDark,6).ball(r*.92,0,y+h*.36,0,c.leafDark,.7,1).ball(r*.7,0,y+h-r*.6,0,c.leaf,.85,1);}],
  cone:['원뿔 나무',(p,y,h,r)=>p.tube(.03,.03,h*.14,0,y,0,c.woodDark,6).tube(.01,r*.96,h*.86,0,y+h*.12,0,c.leaf,10)],
  olive:['올리브',(p,y,h,r)=>{p.stick([0,y,0],[-.05,y+h*.5,0],.05,c.woodDark).stick([-.05,y+h*.5,0],[.1,y+h*.75,.03],.03,c.woodDark);for(const [x,q,z,s] of [[-.4,.66,-.1,.55],[.45,.72,0,.5],[0,.84,-.35,.55],[.05,.6,.45,.45]])p.ball(r*s,x*r,y+h*q,z*r,s>.5?hue.mint:c.leafLight,.75,0);}],
  cactus:['선인장',(p,y,h,r)=>{p.tube(r*.26,r*.3,h*.9,0,y,0,c.leaf,8).ball(r*.26,0,y+h*.9,0,c.leaf,.6,0).bar(r*.45,r*.24,r*.24,r*.38,y+h*.36,0,c.leaf).tube(r*.14,r*.14,h*.28,r*.6,y+h*.36,0,c.leaf,7).bar(r*.4,r*.22,r*.22,-r*.36,y+h*.52,0,c.leaf).tube(r*.13,r*.13,h*.24,-r*.55,y+h*.52,0,c.leaf,7).gem(.05,0,y+h*.96,.03,hue.rose);}],
  bamboo:['대나무',(p,y,h,r)=>{for(let i=0;i<5;i++){const x=Math.sin(i*2.5)*r*.4,z=Math.cos(i*2.5)*r*.36,t=h*(.94-(i%3)*.12);p.tube(.022,.026,t,x,y,z,c.leafLight,5).chip(r*.5,.012,.06,x+r*.05,y+t*.78,z,c.leaf,[0,i,.5]).chip(r*.5,.012,.06,x-r*.05,y+t*.55,z,c.leafDark,[0,i+2,.5]);}}]
};
// Narrow plants get a footprint of their own, so that a room can stand them closer.
const SIZES:Record<string,Record<string,readonly [number,number,number]>>={
  snake:{m:[.54,1.05,.58],s:[.42,.7,.46]},cactus:{m:[.6,1.15,.46],s:[.48,.8,.36]},bamboo:{m:[.58,1.6,.56],t:[.66,2.2,.64]}
};
const talls=new Set(['fig','palm','topiary','cone','olive','bamboo']);
const potted=pairs(plants,tubs,(plant,tub,name):Design=>{
  const key=Object.keys(plants).find(k=>plants[k][1]===plant)!,big=talls.has(key);
  return [`=${name}`,SIZES[key]??(big?{m:[.76,1.6,.76],t:[.96,2.1,.96]}:{m:[.8,1.15,.8],s:[.56,.75,.56]}),(p,w,h,d)=>{
    const y=tub(p,(SIZES[key]?d*.48:w*.3));plant(p,y-.01,h-y-.01,SIZES[key]?.36*d/.44:w*.46);
  }];
});
const petal=[c.coral,c.amber,c.white,c.lilac,hue.rose];
const flower=(p:Pen,x:number,y:number,z:number,i:number,r=.06)=>p.stick([x,y,z],[x,y+.14+i%3*.04,z],.016,c.leafDark).gem(r,x,y+.18+i%3*.04,z,petal[(i+p.seed)%5]);

export const greenery=[
  ...family('plant','화분','floor',potted),
  ...family('planter','화단','stand',{
    box:['긴',{m:[1.2,.68,.42],w:[1.8,.68,.42],n:[.8,.68,.42]},(p,w,_h,d)=>{p.bar(w,.36,d,0,0,0,p.wood).chip(w-.08,.01,d-.08,0,.358,0,c.soil);p.row(Math.round(w/.2),.19,(x,i)=>p.ball(.1,x,.4,(i%2-.5)*-.16,i%3?c.leaf:c.leafDark,.8,0));p.row(Math.round(w/.2),.19,(x,i)=>flower(p,x,.34,(i%2-.5)*.16,i,.075));}],
    hedge:['울타리',{m:[1.3,.95,.42],w:[2,.95,.42],b:[1.3,.65,.42]},(p,w,h,d)=>{p.bar(w,.3,d,0,0,0,p.main).bar(w-.1,h-.42,d-.16,0,.29,0,c.leafDark);const n=Math.round(w/.27),g=(w-.3)/(n-1);p.row(n,g,(x,i)=>p.ball(.15,x,h-.14,0,i%2?c.leaf:c.leafLight,.85,0).ball(.13,x+(i<n-1?g/2:0),.42+(i%2)*(h-.65)*.4,d/2-.15,i%2?c.leafLight:c.leaf,.85,0));}],
    wall:['수직',{m:[1.16,2.1,.54],w:[1.78,2.1,.5]},(p,w,h,d)=>{p.bar(w,h,.06,0,0,-d/2+.03,p.wood);for(let r=0;r<4;r++){const y=.12+r*(h-.3)/4;p.bar(w-.06,.16,.18,0,y,-.06,p.main);p.row(Math.round(w/.36),.33,(x,i)=>p.leaves(4,.26,.1,x+(r%2?.06:-.06),y+.15,-.05,.9,.4,[c.leaf,(i+r)%2?c.leafLight:c.leafDark]));}}],
    ladder:['사다리',{m:[.95,1.5,.6]},(p,w,h,d)=>{for(const s of [-1,1])p.stick([s*w*.46,.02,d*.44],[s*w*.46,h-.02,-d*.42],.04,p.wood);for(let i=0;i<4;i++){const y=.16+i*.32,q=d*(.82-i*.17);p.bar(w*.92,.03,q,0,y,-d/2+q/2+.02,p.wood);const z=-d/2+q*.6;for(const x of [-.22,.2])p.tube(.075,.055,.11,x+(i%2)*.05,y+.03,z,p.spine(i*2+(x>0?1:0)),7).ball(.08,x+(i%2)*.05,y+.19,z,(i+(x>0?1:0))%2?c.leaf:c.leafLight,.8,0);}}],
    trellis:['덩굴',{m:[1,1.9,.42]},(p,w,h,d)=>{p.bar(w,.34,d,0,0,0,p.main);for(let i=0;i<4;i++)p.bar(.03,h-.34,.03,-w*.42+i*w*.28,.33,-.1,p.wood);for(let i=0;i<4;i++)p.bar(w*.9,.03,.03,0,.55+i*.38,-.08,p.wood);for(let i=0;i<9;i++)p.ball(.12,Math.sin(i*2.1)*w*.36,.42+i*.155,-.04,i%2?c.leaf:c.leafDark,.8,0);for(let i=0;i<5;i++)p.gem(.045,Math.sin(i*2.7)*w*.34,.6+i*.26,.06,hue.rose);}],
    hydro:['수경 재배',{m:[1.1,1.8,.5],b:[1.1,1,.5]},(p,w,h,d)=>{const n=h>1.4?3:2,g=(h-.14)/n;for(const s of [-1,1])p.bar(.05,h,d,s*(w/2-.025),0,0,c.white);p.bar(w,.06,d,0,h-.06,0,c.white);for(let i=0;i<n;i++){const y=.08+i*g;p.bar(w-.1,.1,d-.06,0,y,0,c.white).lit(w-.2,.02,.08,0,y+g-.05,0,hue.rose);p.row(4,w*.22,(x,j)=>p.leaves(4,.16,.09,x,y+.1,0,1,.4,[(i+j)%2?c.leafLight:hue.mint,c.leaf]));}}],
    herb:['허브 수레',{m:[1,.95,.5]},(p,w,_h,d)=>{p.bar(w-.14,.05,d-.06,.03,.16,0,p.wood).bar(w-.14,.16,d-.04,.03,.6,0,p.wood).legs(w-.2,d-.1,.62,p.wood,'square',.045);p.row(5,.16,(x,i)=>p.ball(.09,x+.03,.8,0,i%2?c.leaf:c.leafLight,.8,0));p.dial(.12,.04,w/2-.14,.13,d/2-.06,c.dark,10).bar(.3,.24,.26,-.1,.21,0,p.main);}],
    stones:['돌 정원',{m:[1.2,.5,.6]},(p,w,_h,d)=>{p.bar(w,.18,d,0,0,0,hue.ash).chip(w-.1,.01,d-.1,0,.178,0,hue.sand);p.ball(.15,-.3,.26,0,hue.grey,.75,0).ball(.1,-.1,.23,.1,c.steel,.7,0).stick([.25,.17,-.05],[.35,.36,-.05],.04,c.woodDark).ball(.14,.36,.41,-.05,c.leafDark,.55,1).chip(.5,.004,.02,.1,.19,.18,c.white).chip(.6,.004,.02,.1,.19,.13,c.white);}],
    tulips:['층층',{m:[1.1,.94,.72]},(p,w,_h,d)=>{for(let i=0;i<3;i++){const q=d/3,z=d/2-q/2-i*q,t=.2+i*.2;p.bar(w,t,q-.01,0,0,z,p.wood);p.row(4,.24,(x,j)=>p.ball(.08,x+(i%2)*.06,t+.03,z,j%2?c.leaf:c.leafDark,.7,0));p.row(4,.24,(x,j)=>flower(p,x+(i%2)*.06,t-.01,z,i+j,.075));}}]
  }),
  ...family('garden','정원 소품','floor',{
    stump:['=나무 그루터기',{s:[.5,.42,.5],m:[.75,.5,.75]},(p,w,h)=>p.tube(w*.44,w*.48,h*.86,0,0,0,c.woodDark,10).tube(w*.4,w*.4,.02,0,h*.86,0,c.wood,10).tube(w*.22,w*.22,.006,0,h*.86+.02,0,c.woodDark,8).tube(w*.17,w*.17,.007,0,h*.86+.021,0,c.wood,8).ball(w*.12,w*.32,h*.2,w*.34,c.leafLight,.6,0)],
    pond:['=작은 연못',{m:[1.3,.24,1.2]},(p)=>{for(let i=0;i<11;i++){const a=i*Math.PI*2/11;p.ball(.13,Math.sin(a)*.5,.06,Math.cos(a)*.46,i%2?hue.grey:c.steel,.7,0);}p.tube(.46,.46,.05,0,.02,0,hue.sky,14).tube(.1,.1,.012,.15,.07,.12,c.leafLight,8).tube(.08,.08,.012,-.18,.07,-.05,c.leaf,8).gem(.05,.15,.12,.12,hue.rose).chip(.12,.01,.05,-.1,.072,.2,c.orange,[0,.6,0]);}],
    fountain:['=분수',{m:[1.1,1.15,1.1],s:[.7,.75,.7]},(p,w,h)=>{p.tube(w*.46,w*.42,h*.2,0,0,0,hue.grey,12).tube(w*.4,w*.4,.02,0,h*.2,0,hue.sky,12).tube(w*.05,w*.09,h*.4,0,h*.19,0,hue.grey,8).tube(w*.26,w*.1,h*.1,0,h*.56,0,hue.grey,12).tube(w*.23,w*.23,.015,0,h*.66,0,hue.sky,12).tube(w*.03,w*.05,h*.16,0,h*.66,0,hue.grey,7).gem(w*.06,0,h*.92,0,c.cyan,'glow');}],
    gnome:['=정원 요정',{m:[.44,.85,.4]},(p,_w,h)=>{const s=h/.84;p.tube(.12*s,.17*s,.3*s,0,.06*s,0,hue.navy,9).ball(.12*s,0,.43*s,.0,hue.birch,1,1).tube(.005,.14*s,.36*s,0,.48*s,0,c.red,9).k.tube(.11*s,.015*s,.2*s,[0,.24*s,.07*s],c.white,{sides:7});p.gem(.03*s,0,.44*s,.13*s,c.coral);for(const e of [-1,1])p.bar(.11*s,.07*s,.17*s,e*.08*s,0,.03*s,c.dark);}],
    birdbath:['=새 물그릇',{m:[.7,.95,.7]},(p,w,h)=>p.tube(.15,.2,.08,0,0,0,hue.grey,10).tube(.06,.09,h-.26,0,.07,0,hue.grey,8).tube(w*.46,.12,.12,0,h-.22,0,hue.grey,12).tube(w*.4,w*.4,.01,0,h-.1,0,hue.sky,12).ball(.06,.2,h-.04,0,hue.sky,.9,0).gem(.03,.26,h-.03,0,c.amber)],
    birdhouse:['=새집',{m:[.46,1.5,.4]},(p,_w,h)=>{p.tube(.12,.15,.05,0,0,0,p.wood,8).tube(.025,.025,h-.45,0,.04,0,p.wood,6).bar(.28,.28,.26,0,h-.46,0,p.main).bar(.28,.03,.36,-.1,h-.16,0,c.dark,[0,0,.7]).bar(.28,.03,.36,.1,h-.16,0,c.dark,[0,0,-.7]).dial(.05,.012,0,h-.32,.125,c.dark,9).spar(.012,.08,0,h-.41,.16,p.wood,5);}],
    scarecrow:['=허수아비',{m:[1,1.7,.54]},(p,_w,h)=>{p.tube(.14,.16,.06,0,0,0,c.soil,8).bar(.05,h-.4,.05,0,.05,0,p.wood).bar(.9,.05,.05,0,h-.68,0,p.wood).bar(.34,.42,.18,0,h-.98,0,p.main).bar(.24,.13,.14,-.27,h-.71,0,p.main).bar(.24,.13,.14,.27,h-.71,0,p.main).ball(.15,0,h-.4,0,hue.sand,1,1).tube(.25,.25,.02,0,h-.3,0,hue.oak,10).tube(.09,.14,.16,0,h-.28,0,hue.oak,8).chip(.03,.03,.01,-.05,h-.4,.145,c.dark).chip(.03,.03,.01,.05,h-.4,.145,c.dark);}],
    lantern:['=석등',{m:[.6,1.15,.6],s:[.42,.7,.42]},(p,w,h)=>{const s=h/1.14;p.bar(w*.7,.1*s,w*.7,0,0,0,hue.grey).tube(w*.14,w*.18,.4*s,0,.1*s,0,hue.grey,8).bar(w*.66,.07*s,w*.66,0,.5*s,0,hue.grey).lit(w*.36,.22*s,w*.36,0,.57*s,0,c.warm);for(const x of [-1,1])for(const z of [-1,1])p.bar(w*.08,.22*s,w*.08,x*w*.2,.57*s,z*w*.2,hue.grey);p.k.tube(w*.12,w*.64,.18*s,[0,.79*s,0],hue.grey,{sides:4,rotate:[0,Math.PI/4,0]});p.ball(.07*s,0,1.02*s,0,hue.grey,1,0);}],
    well:['=우물',{m:[1,1.7,.9]},(p,w,h)=>{p.tube(.4,.42,.55,0,0,0,hue.grey,12).tube(.33,.33,.01,0,.551,0,hue.navy,12);for(const s of [-1,1])p.bar(.07,h-.55,.07,s*.36,.4,0,p.wood);p.rail(.04,.7,0,1.1,0,p.wood,7).stick([0,1.1,.04],[0,.8,.04],.014,c.cream).tube(.09,.07,.13,0,.68,.04,p.wood,8);for(const s of [-1,1])p.bar(w*.96,.04,.5,0,h-.2,s*.18,p.main,[s*.6,0,0]);}],
    watering:['=물뿌리개와 화분',{m:[.9,.5,.5]},p=>{p.tube(.15,.17,.28,-.15,0,0,p.main,10).stick([-.02,.1,0],[.2,.34,0],.045,p.main).tube(.07,.03,.05,.2,.31,0,p.main,7,undefined,[0,0,-.8]).arc(.12,.025,-.2,.28,0,p.main,.2,Math.PI,5).tube(.1,.075,.13,.3,0,.08,c.coral,8).ball(.09,.3,.18,.08,c.leaf,.8,0);}],
    barrel:['=꽃 술통',{m:[.7,.9,.7]},(p,w)=>{p.tube(w*.44,w*.38,.2,0,.18,0,p.wood,10).tube(w*.38,w*.44,.2,0,0,0,p.wood,10).tube(w*.45,w*.45,.035,0,.18,0,c.steel,10).tube(w*.4,w*.4,.01,0,.38,0,c.soil,10);for(let i=0;i<7;i++){const a=i*.9,q=i?.18:0;flower(p,Math.sin(a)*q,.37,Math.cos(a)*q,i+2,.075);}for(let i=0;i<4;i++)p.ball(.09,Math.sin(i*1.57)*.17,.44,Math.cos(i*1.57)*.17,c.leaf,.7,0);}],
    cherry:['=벚나무',{m:[1.3,2.2,1.12]},(p,_w,h)=>{p.tube(.42,.45,.24,0,0,0,p.main,12).tube(.38,.38,.02,0,.235,0,c.leafLight,12).stick([0,.24,0],[.05,1.1,0],.1,c.woodDark).stick([.05,1.05,0],[-.25,1.5,.05],.06,c.woodDark).stick([.05,1.05,0],[.32,1.45,0],.06,c.woodDark);for(const [x,y,z,r] of [[-.28,1.6,.05,.32],[.3,1.55,.05,.3],[0,1.85,-.05,.31],[.02,1.5,.28,.26]])p.ball(r,x,Math.min(y,h-r),z,r>.3?hue.rose:0xf6c3d6,.8,1);}],
    autumn:['=단풍나무',{m:[1.1,2,.94]},(p,_w,h)=>{p.bar(.75,.26,.75,0,0,0,p.wood).chip(.65,.01,.65,0,.26,0,c.soil).stick([0,.26,0],[0,1.2,0],.09,c.woodDark);for(const [x,y,z,r,i] of [[-.22,1.25,.05,.3,0],[.24,1.35,0,.29,1],[0,1.65,0,.31,2],[.05,1.2,.27,.23,3]])p.ball(r,x,Math.min(y,h-r),z,[c.orange,c.amber,c.coral,c.orange][i],.85,0);}],
    pine:['=눈 쌓인 전나무',{m:[1.1,2.1,1.1],s:[.7,1.2,.7]},(p,w,h)=>{p.tube(w*.16,w*.13,h*.13,0,0,0,p.main,10).tube(.04,.05,h*.14,0,h*.12,0,c.woodDark,6);for(let i=0;i<4;i++){const r=w*(.46-i*.09),y=h*(.24+i*.17);p.tube(r*.42,r,h*.2,0,y,0,i%2?c.leaf:c.leafDark,9).tube(r*.3,r*.56,h*.05,0,y+h*.155,0,c.white,8);}p.gem(w*.06,0,h-.07,0,c.amber,'glow');}],
    xmas:['=장식한 트리',{m:[1.1,2.2,1.1],s:[.7,1.3,.7]},(p,w,h)=>{p.bar(w*.26,h*.12,w*.26,0,0,0,c.coral);for(let i=0;i<3;i++)p.tube(.015,w*(.46-i*.1),h*.36,0,h*(.12+i*.23),0,i%2?c.leaf:c.leafDark,10);for(let i=0;i<13;i++){const t=i/13,a=i*1.7,r=w*(.42-t*.36);p.gem(w*.035,Math.sin(a)*r,h*(.18+t*.66),Math.cos(a)*r,p.spine(i),i%2?'glow':undefined);}p.gem(w*.075,0,h-w*.08,0,c.amber,'glow');}]
  })
];
