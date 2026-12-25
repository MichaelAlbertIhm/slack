import {c,family,hue,pairs,type Design,type Pen} from './pen.ts';

const poles:Record<string,readonly [string,(p:Pen,h:number)=>void]>={
  plain:['외기둥',(p,h)=>p.tube(.17,.19,.05,0,0,0,c.steelDark,12).tube(.02,.02,h,0,.04,0,c.steel,6)],
  tripod:['삼각대',(p,h)=>{for(let i=0;i<3;i++){const a=i*2.094+.4;p.stick([Math.sin(a)*.24,.01,Math.cos(a)*.24],[0,h*.72,0],.032,p.wood);}p.tube(.05,.05,.07,0,h*.68,0,c.dark,8).tube(.02,.02,h*.3,0,h*.74,0,c.dark,6);}],
  turned:['깎은 기둥',(p,h)=>{p.bar(.3,.06,.3,0,0,0,p.wood).tube(.03,.06,h*.3,0,.05,0,p.wood,8).ball(.055,0,.06+h*.33,0,p.wood,1,1).tube(.035,.03,h*.6,0,.06+h*.36,0,p.wood,8);}],
  shelf:['선반',(p,h)=>{for(const x of [-1,1])for(const z of [-1,1])p.bar(.025,h,.025,x*.16,0,z*.16,p.wood);for(const y of [.06,h*.36,h*.68])p.bar(.36,.025,.36,0,y,0,p.wood);p.books(-.13,.1,h*.36+.025,0,.2,h*.2).knick(4,0,h*.68+.025,0,.12);}]
};
const shades:Record<string,readonly [string,(p:Pen,y:number,r:number)=>void]>={
  cone:['갓',(p,y,r)=>p.tube(r*.62,r,.3,0,y,0,0xf0c078,12,'glow').tube(r*.64,r*.64,.02,0,y+.3,0,c.cream,12)],
  drum:['원통 갓',(p,y,r)=>p.tube(r*.92,r*.92,.3,0,y,0,0xffe2b0,12,'glow').tube(r*.94,r*.94,.035,0,y+.28,0,p.main,12).tube(r*.94,r*.94,.035,0,y-.01,0,p.main,12)],
  globe:['유리공',(p,y,r)=>p.ball(r*.7,0,y+r*.6,0,c.warm,1,1,'glow').tube(.07,.07,.04,0,y-.03,0,c.dark,8)],
  stack:['겹 갓',(p,y,r)=>{for(let i=0;i<3;i++)p.tube(r*(.4-i*.08),r*(.95-i*.2),.1,0,y+i*.1,0,i%2?p.second:p.main,12);p.tube(r*.7,r*.7,.02,0,y-.01,0,c.warm,10,'glow');}]
};
const lamps=pairs(shades,poles,(shade,pole,name):Design=>[name,{m:[.54,1.75,.54],...(shade===shades.cone[1]?{b:[.54,1.3,.54]}:{})},(p,_w,h)=>{pole(p,h-.42);shade(p,h-.4,.25);}]);
const lit=(p:Pen,x:number,y:number,z:number,r=.09)=>p.tube(r*.5,r,r*1.1,x,y,z,p.main,8).ball(r*.55,x,y,z,c.warm,1,0,'glow');

export const lighting=[
  ...family('floorlamp','스탠드 조명','floor',{...lamps,
    arc:['아치',{m:[1.3,2,.44]},(p,_w,h)=>{p.tube(.2,.21,.07,-.42,0,0,c.dark,12).tube(.022,.022,h-.7,-.42,.06,0,c.steel,6).arc(.45,.035,.03,h-.66,0,c.steel,.35,Math.PI,8);lit(p,.45,h-.66,0,.18);}],
    reading:['독서',{m:[.7,1.6,.4]},(p,_w,h)=>{p.tube(.16,.18,.05,-.12,0,0,c.dark,10).tube(.018,.018,h-.35,-.12,.04,0,c.steel,6).stick([-.12,h-.33,0],[.18,h-.1,0],.026,c.steel);lit(p,.2,h-.28,0,.13);}],
    trio:['세 갈래',{m:[.72,1.8,.56]},(p,_w,h)=>{p.tube(.17,.19,.05,0,0,0,c.dark,12).tube(.02,.02,h-.2,0,.04,0,c.steel,6);for(const [i,a] of [[0,.5],[1,2.6],[2,4.7]] as const){const y=h-.25-i*.3,x=Math.sin(a)*.24,z=Math.cos(a)*.16;p.stick([0,y,0],[x,y+.08,z],.022,c.steel);lit(p,x,y-.02,z,.11);}}],
    tube:['빛기둥',{m:[.3,1.7,.3],l:[.36,2.2,.36],b:[.3,1,.3]},(p,w,h)=>p.tube(w*.46,w*.48,.08,0,0,0,c.dark,10).tube(w*.27,w*.27,h-.16,0,.08,0,p.glow,10,'glow').tube(w*.31,w*.31,.08,0,h-.08,0,c.dark,10)],
    ring:['고리',{m:[.96,1.55,.3],b:[.96,1.05,.3]},(p,_w,h)=>{p.bar(.5,.07,.26,0,0,0,p.wood).bar(.05,h-.96,.05,0,.06,0,p.wood).arc(.42,.06,0,h-.46,0,c.warm,0,Math.PI*2,16,'glow',.06);}],
    paper:['종이 등롱',{m:[.44,1.3,.44],b:[.44,.8,.44],t:[.44,1.75,.44]},(p,w,h)=>{const n=Math.round(h/.22);for(const x of [-1,1])for(const z of [-1,1])p.bar(.025,h,.025,x*(w/2-.015),0,z*(w/2-.015),p.wood);p.lit(w-.08,h-.12,w-.08,0,.08,0,0xffe8c4);for(let i=0;i<=n;i++)p.bar(w,.018,w,0,.06+i*(h-.09)/n,0,p.wood);}],
    cloud:['구름',{m:[.9,1.7,.55]},(p,_w,h)=>{p.tube(.17,.19,.05,0,0,0,c.white,12).tube(.02,.02,h-.4,0,.04,0,c.white,6);for(const [x,y,z,r] of [[-.22,.18,0,.17],[.04,.26,0,.23],[.25,.17,.02,.16],[.02,.14,.12,.15]])p.ball(r,x,h-.55+y+.04,z,c.white,.9,1,'glow');}],
    street:['가로등',{m:[.5,2.4,.5],b:[.5,1.5,.5]},(p,_w,h)=>{p.tube(.12,.18,.16,0,0,0,c.dark,8).tube(.035,.05,h-.62,0,.15,0,c.dark,8).tube(.13,.08,.06,0,h-.5,0,c.dark,6).tube(.17,.11,.26,0,h-.44,0,c.warm,6,'glow').tube(.03,.21,.13,0,h-.18,0,c.dark,6).ball(.035,0,h-.04,0,hue.brass,1,0);}],
    twin:['쌍둥이 가로등',{m:[.96,2.3,.42]},(p,_w,h)=>{p.tube(.12,.18,.16,0,0,0,c.dark,8).tube(.035,.05,h-.4,0,.15,0,c.dark,8).bar(.64,.035,.035,0,h-.42,0,c.dark);for(const s of [-1,1])p.tube(.05,.05,.05,s*.31,h-.42,0,c.dark,6).ball(.13,s*.31,h-.24,0,c.warm,1,1,'glow');p.ball(.05,0,h-.22,0,hue.brass,1,0);}],
    studio:['촬영',{m:[.8,1.7,.66]},(p,_w,h)=>{for(let i=0;i<3;i++){const a=i*2.094+.5;p.stick([Math.sin(a)*.29,.015,Math.cos(a)*.29],[0,.5,0],.028,c.dark);}p.tube(.02,.02,h-.75,0,.4,0,c.dark,6).bar(.72,.5,.16,0,h-.56,.04,c.dark,[-.12,0,0]).lit(.64,.42,.01,0,h-.52,.127,c.warm,[-.12,0,0]);}],
    spot:['무대',{m:[.62,1.2,.62]},(p,_w,h)=>{p.tube(.2,.23,.06,0,0,0,c.dark,12).tube(.025,.025,h-.5,0,.05,0,c.steel,6).tube(.13,.15,.32,0,h-.5,-.02,c.dark,10,undefined,[1.15,.3,0]).tube(.13,.13,.02,.06,h-.31,.13,p.glow,10,'glow',[1.15,.3,0]);}],
    crystal:['수정',{m:[.56,1.3,.56],b:[.56,.8,.56]},(p,_w,h)=>{p.tube(.22,.26,.1,0,0,0,c.steelDark,8);for(const [x,z,t,r] of [[0,0,1,.11],[-.13,.05,.55,.08],[.13,-.03,.68,.08],[.06,.13,.4,.07]])p.k.tube(.005,r,(h-.12)*t,[x,.09,z],p.glow,{surface:'glow',sides:6,outline:false});}],
    mushroom:['버섯',{m:[.7,.95,.7],l:[.95,1.5,.95],s:[.5,.6,.5]},(p,w,h)=>p.tube(w*.12,w*.19,h*.66,0,0,0,c.cream,10).tube(w*.4,w*.42,h*.06,0,h*.58,0,c.warm,12,'glow').tube(w*.16,w*.47,h*.34,0,h*.64,0,p.main,12).ball(w*.06,w*.2,h*.85,w*.18,c.white,.6,0).ball(w*.07,-w*.12,h*.88,w*.2,c.white,.6,0).ball(w*.05,w*.05,h*.75,w*.38,c.white,.6,0)],
    palm:['야자수',{m:[.8,1.8,.8]},(p,_w,h)=>{p.tube(.2,.23,.08,0,0,0,hue.sand,10).stick([0,.05,0],[.08,h-.45,0],.07,c.wood);p.leaves(7,.45,.13,.08,h-.47,0,.9,.6,[p.glow,c.leaf]);for(let i=0;i<3;i++)p.ball(.055,.08+Math.sin(i*2.1)*.08,h-.5,Math.cos(i*2.1)*.08,c.warm,1,0,'glow');}],
    lava:['용암',{m:[.42,1.4,.42]},(p,w,h)=>p.tube(w*.28,w*.45,h*.24,0,0,0,c.steelDark,10).tube(w*.4,w*.28,h*.18,0,h*.24,0,p.glow,10,'glow').tube(w*.28,w*.4,h*.32,0,h*.42,0,hue.rose,10,'glow').tube(w*.14,w*.28,h*.24,0,h*.74,0,c.steelDark,10)],
    bulb:['큰 전구',{m:[.62,1.3,.62]},(p,_w,h)=>p.tube(.2,.23,.05,0,0,0,p.wood,12).tube(.12,.12,h*.3,0,.04,0,hue.brass,10).tube(.13,.13,.03,0,h*.14,0,c.dark,10).tube(.25,.12,h*.24,0,h*.33,0,c.warm,10,'glow').ball(.27,0,h-.3,0,c.warm,1,1,'glow')]
  }),
  ...family('lightsign','빛 간판','floor',{
    arrow:['화살표',{m:[1.1,1,.3]},(p,_w,h)=>{p.bar(.7,.05,.26,0,0,0,c.dark).bar(.05,.4,.05,-.2,.04,0,c.dark).bar(.05,.4,.05,.2,.04,0,c.dark).bar(.62,.26,.12,-.18,h*.5,0,p.main);p.stick([.12,h*.44,0],[.5,h*.63,0],.12,p.main).stick([.12,h*.84,0],[.5,h*.63,0],.12,p.main);for(let i=0;i<5;i++)p.ball(.035,-.4+i*.15,h*.63,.07,c.warm,1,0,'glow');}],
    heart:['하트',{m:[.9,1.15,.3]},(p,_w,h)=>{p.bar(.5,.05,.26,0,0,0,c.dark).tube(.02,.02,h-.75,0,.04,0,c.dark,6);p.stick([0,h-.78,0],[-.36,h-.36,0],.05,hue.rose,'glow').stick([0,h-.78,0],[.36,h-.36,0],.05,hue.rose,'glow');for(const s of [-1,1])p.arc(.19,.05,s*.19,h-.27,0,hue.rose,-.3,Math.PI+.3,6,'glow',.05);}],
    star:['별',{m:[1,1.2,.3]},(p,_w,h)=>{p.bar(.5,.05,.26,0,0,0,c.dark).tube(.02,.02,.3,0,.04,0,c.dark,6);const y=h-.48,at=(i:number):[number,number,number]=>{const a=i*Math.PI/5,r=i%2?.2:.44;return [Math.sin(a)*r,y+Math.cos(a)*r,0];};for(let i=0;i<10;i++)p.stick(at(i),at(i+1),.045,c.amber,'glow');}],
    letters:['세움',{m:[.9,1.2,.36],s:[.6,.85,.3]},(p,w,h,d)=>{p.bar(w,h-.12,d*.45,0,.1,0,c.dark).lit(w-.12,h-.26,.01,0,.17,d*.225+.004,c.warm).chip(w*.6,.05,.01,0,h*.72,d*.225+.014,p.main);for(let i=0;i<3;i++)p.chip(w*(.62-i*.12),.035,.01,0,h*.56-i*.1,d*.225+.014,c.dark);for(const s of [-1,1])p.bar(.06,.1,d,s*w*.35,0,0,c.steelDark);}],
    cube:['발광 큐브',{s:[.42,.42,.42],m:[.62,.62,.62]},(p,w,h,d)=>{p.lit(w-.05,h-.05,d-.05,0,.02,0,c.warm);for(const y of [0,h-.035])for(const s of [-1,1])p.bar(w,.035,.035,0,y,s*(d/2-.018),c.dark).bar(.035,.035,d,s*(w/2-.018),y,0,c.dark);for(const [x,z] of [[1,1],[-1,1],[1,-1]])p.bar(.035,h,.035,x*(w/2-.018),0,z*(d/2-.018),c.dark);p.chip(w*.4,h*.08,.012,0,h*.46,d/2-.024,p.main).chip(w*.08,h*.4,.012,0,h*.3,d/2-.024,p.main).chip(.012,h*.08,d*.4,w/2-.024,h*.46,0,p.second);}],
    moon:['초승달',{m:[.74,1.2,.3]},(p,_w,h)=>{p.bar(.5,.05,.26,0,0,0,c.dark).tube(.02,.02,.32,0,.04,0,c.dark,6).arc(.36,.09,.05,h-.46,0,c.warm,Math.PI*.35,Math.PI*1.65,12,'glow',.07).gem(.07,.22,h-.42,0,c.amber,'glow').gem(.05,.06,h-.3,0,c.white,'glow');}],
    cactus:['선인장',{m:[.75,1.2,.3]},(p,_w,h)=>{p.bar(.45,.05,.26,0,0,0,c.dark).stick([0,.05,0],[0,h-.1,0],.07,c.leafLight,'glow').stick([0,h*.4,0],[-.24,h*.4,0],.06,c.leafLight,'glow').stick([-.24,h*.38,0],[-.24,h*.66,0],.06,c.leafLight,'glow').stick([0,h*.55,0],[.24,h*.55,0],.06,c.leafLight,'glow').stick([.24,h*.53,0],[.24,h*.8,0],.06,c.leafLight,'glow').gem(.06,0,h-.07,0,hue.rose,'glow');}],
    bolt:['번개',{m:[.5,1.2,.3]},(p,_w,h)=>{p.bar(.45,.05,.26,0,0,0,c.dark).stick([.12,h-.04,0],[-.2,h*.55,0],.06,c.amber,'glow').stick([-.2,h*.55,0],[.18,h*.58,0],.06,c.amber,'glow').stick([.18,h*.58,0],[-.1,.06,0],.06,c.amber,'glow');}]
  })
];
