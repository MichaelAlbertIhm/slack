import {c,family,hue,pairs,type Design,type Pen} from './pen.ts';

type Part=(p:Pen,w:number,h:number,d:number)=>void;
/** Height of a seat, as on the workers' chairs. */
const SEAT=.5;

const legged:Record<string,readonly [string,(p:Pen,w:number,d:number,h:number)=>void]>={
  four:['네 다리',(p,w,d,h)=>p.legs(w,d,h,p.wood,'square',.06)],
  splay:['벌어진 다리',(p,w,d,h)=>p.legs(w,d,h,p.wood,'splay',.07)],
  sled:['썰매 다리',(p,w,d,h)=>p.legs(w,d,h,c.dark,'sled',.04)],
  pedestal:['외다리',(p,w,_d,h)=>p.tube(.04,.05,h,0,0,0,c.steel,8).tube(w*.2,w*.42,.05,0,0,0,c.steelDark,12)],
  cross:['X자 다리',(p,w,d,h)=>{for(const s of [-1,1]){const z=s*(d/2-.03);p.stick([-w/2+.04,.02,z],[w/2-.04,h,z],.045,p.wood).stick([w/2-.04,.02,z],[-w/2+.04,h,z],.045,p.wood);}}]
};
const backs:Record<string,readonly [string,Part]>={
  panel:['네모 등받이',(p,w,h,d)=>p.soft(w,h*.75,.06,0,h*.25,-d/2+.03,p.main).bar(.05,h*.4,.04,-w*.3,0,-d/2+.03,p.wood).bar(.05,h*.4,.04,w*.3,0,-d/2+.03,p.wood)],
  slats:['살대 등받이',(p,w,h,d)=>{for(const s of [-1,1])p.bar(.055,h,.05,s*(w/2-.03),0,-d/2+.03,p.wood);for(const y of [.2,.5,.8])p.bar(w-.1,h*.15,.03,0,h*y,-d/2+.03,p.wood);}],
  spindle:['막대 등받이',(p,w,h,d)=>{p.row(6,(w-.1)/5,x=>p.bar(.025,h-.06,.025,x,0,-d/2+.03,p.wood)).soft(w,.1,.06,0,h-.1,-d/2+.03,p.wood);}],
  loop:['둥근 등받이',(p,w,h,d)=>p.bar(.045,h-w/2+.05,.045,-w/2+.04,0,-d/2+.03,p.wood).bar(.045,h-w/2+.05,.045,w/2-.04,0,-d/2+.03,p.wood).arc(w/2-.045,.045,0,h-w/2+.02,-d/2+.03,p.wood,0,Math.PI,6).bar(.05,h-.04,.03,0,0,-d/2+.03,p.wood)],
  shell:['조개 등받이',(p,w,h,d)=>{for(const [x,turn] of [[-w*.33,.4],[0,0],[w*.33,-.4]])p.bar(w*.37,h*(turn?.9:1),.045,x,0,-d/2+(turn?.065:.03),p.main,[0,turn,0]);}]
};
const chairs=pairs(legged,backs,(legs,back,name):Design=>[name,{m:[.56,1.1,.58]},(p,w,h,d)=>{
  legs(p,w,d,SEAT-.06);p.soft(w,.08,d,0,SEAT-.07,0,p.second,.03);p.at(0,SEAT,0,0,()=>back(p,w,h-SEAT,d));
}]);

const seats:Record<string,readonly [string,(p:Pen,w:number,y:number,d:number)=>void]>={
  disc:['동그란',(p,w,y)=>p.tube(w/2,w/2-.02,.07,0,y-.07,0,p.wood,16)],
  square:['네모난',(p,w,y,d)=>p.soft(w,.08,d,0,y-.08,0,p.wood,.025)],
  pad:['쿠션',(p,w,y)=>p.tube(w/2-.02,w/2,.12,0,y-.12,0,p.main,14).tube(w/2,w/2,.03,0,y-.14,0,p.second,14)],
  saddle:['안장',(p,w,y,d)=>p.bar(w*.5,.05,d,0,y-.08,0,p.main).bar(w*.3,.05,d,-w*.35,y-.06,0,p.main,[0,0,-.3]).bar(w*.3,.05,d,w*.35,y-.06,0,p.main,[0,0,.3])]
};
const stoolLegs:Record<string,readonly [string,(p:Pen,w:number,d:number,h:number)=>void]>={
  splay:['나무',(p,w,d,h)=>{p.legs(w,d,h,p.wood,'splay',.065);if(h>.6)p.hoop(w*.36,.03,0,h*.3,0,hue.brass,4);}],
  pole:['높이 조절',(p,w,_d,h)=>{p.tube(.035,.035,h,0,0,0,c.steel,8).tube(w*.22,w*.46,.05,0,0,0,c.steelDark,12);if(h>.6)p.hoop(w*.3,.03,0,h*.35,0,c.steel,6).bar(w*.56,.025,.025,0,h*.35,0,c.steel);}],
  hairpin:['철사 다리',(p,w,d,h)=>p.legs(w,d,h,c.dark,'hairpin')],
  block:['원통 받침',(p,w,_d,h)=>p.tube(w*.36,w*.4,h,0,0,0,p.second,10)]
};
const stools=pairs(seats,stoolLegs,(seat,legs,name):Design=>[name,{m:[.5,.52,.5],t:[.48,.9,.48]},(p,w,h,d)=>{legs(p,w*.94,d*.94,h-.07);seat(p,w,h,d);}]);

const cushions=(p:Pen,n:number,g:number,w:number,y:number,z:number,d:number,hex:number)=>p.row(n,g,x=>p.soft(w,.17,d,x,y,z,hex,.05));
const throwPillow=(p:Pen,x:number,y:number,z:number,hex:number,turn=.2)=>p.bar(.34,.32,.13,x,y,z,hex,[-.3,turn,0]);
/** Seats fit a depth of 0.85, as sofas stand against a wall. */
const sofa=(name:string,draw:(p:Pen,w:number,h:number,d:number,n:number)=>void,h=1.05,wide=0):Design=>{
  const size=(w:number)=>[Math.round((w+wide)*100)/100,h,.85] as const;
  return [name,{o:size(1.15),d:size(1.9),r:size(2.65)},(p,w,t,d)=>draw(p,w,t,d,Math.round((w-.3)/.75))];
};

export const seating=[
  ...family('chair','의자','floor',{...chairs,
    folding:['접이식',{m:[.55,1,.6]},(p,w,h,d)=>{for(const s of [-1,1])p.stick([s*w*.45,.02,d*.45],[s*w*.45,h,-d*.45],.035,c.steelDark).stick([s*w*.4,.02,-d*.4],[s*w*.4,.52,d*.2],.035,c.steelDark);p.bar(w*.86,.04,d*.62,0,SEAT-.04,0,p.main).bar(w*.9,.22,.03,0,h-.3,-d*.33,p.main,[-.4,0,0]);}],
    cantilever:['캔틸레버',{m:[.58,1.1,.62]},(p,w,h,d)=>{for(const s of [-1,1]){const x=s*(w/2-.025);p.bar(.04,.04,d,x,0,0,c.steel).bar(.04,SEAT-.04,.04,x,.02,d/2-.02,c.steel).bar(.04,.04,d,x,SEAT-.06,0,c.steel).bar(.04,h-SEAT,.04,x,SEAT-.04,-d/2+.02,c.steel);}p.bar(w-.08,.05,d-.06,0,SEAT-.05,0,p.main).bar(w-.08,.3,.04,0,h-.34,-d/2+.03,p.main);}],
    director:['감독',{m:[.66,1.1,.55],t:[.66,1.45,.55]},(p,w,h,d)=>{const y=h-.55;for(const s of [-1,1]){const z=s*(d/2-.05);p.stick([-w/2+.05,.02,z],[w/2-.05,y,z],.04,p.wood).stick([w/2-.05,.02,z],[-w/2+.05,y,z],.04,p.wood).bar(.05,h-y,.04,s*(w/2-.03),y,-d/2+.04,p.wood).bar(.07,.03,d,s*(w/2-.035),y+.22,0,p.wood).bar(.04,.24,.04,s*(w/2-.035),y,d/2-.05,p.wood);}p.bar(w-.04,.03,d-.06,0,y,0,p.main).bar(w-.02,.22,.03,0,h-.23,-d/2+.04,p.main);}],
    throne:['=왕좌',{m:[.9,1.9,.75]},(p,w,h,d)=>{p.soft(w,.42,d,0,0,0,c.woodDark).bar(w*.8,.1,d*.8,0,.42,.03,c.coral).soft(w*.84,h-.5,.12,0,.42,-d/2+.06,c.woodDark).chip(w*.6,h-.85,.03,0,.6,-d/2+.13,c.coral);for(const s of [-1,1])p.bar(.12,.34,d*.85,s*(w/2-.06),.42,.03,c.woodDark).ball(.08,s*(w/2-.09),.78,d/2-.12,hue.brass,1,1).gem(.09,s*w*.34,h-.09,-d/2+.1,hue.brass);p.gem(.1,0,h-.1,-d/2+.1,c.red);}]
  }),
  ...family('stool','스툴','floor',{...stools,
    mushroom:['버섯',{m:[.5,.5,.5]},(p,_w,h)=>{p.tube(.12,.16,h-.2,0,0,0,c.cream,10).ball(.23,0,h-.21,0,c.coral,.85,1);for(let i=0;i<5;i++)p.ball(.04,Math.sin(i*1.9)*.15,h-.1,Math.cos(i*1.9)*.15,c.white,.6,0);}],
    log:['그루터기',{m:[.55,.48,.55]},(p,w,h)=>{const r=w/2-.02;p.tube(r*.94,r,h,0,0,0,c.woodDark,11).tube(r*.8,r*.8,.01,0,h-.006,0,hue.oak,11).tube(r*.5,r*.5,.01,0,h-.003,0,c.wood,11);}],
    hourglass:['모래시계 모양',{m:[.46,.52,.46]},(p,w,h)=>{const r=w/2;p.tube(r*.5,r,h/2,0,0,0,p.main,12).tube(r,r*.5,h/2-.04,0,h/2,0,p.main,12).tube(r,r,.04,0,h-.04,0,p.second,12);}],
    steps:['=발판 계단',{two:[.55,.5,.5],three:[.6,.8,.7]},(p,w,h,d)=>{const n=Math.round(h/.26);for(let i=0;i<n;i++)p.bar(w-.08,.05,d/n+.03,0,(i+1)*h/n-.05,d/2-(i+.5)*d/n,p.wood);for(const s of [-1,1])p.stick([s*(w/2-.03),.02,d/2-.03],[s*(w/2-.03),h-.03,-d/2+.12],.05,p.main).bar(.05,h,.05,s*(w/2-.03),0,-d/2+.03,p.main);}]
  }),
  ...family('sofa','소파','stand',{
    boxy:sofa('네모',(p,w,h,d,n)=>{p.soft(w,.24,d,0,.1,0,p.main).soft(w,h-.3,.24,0,.3,-d/2+.12,p.main);for(const s of [-1,1])p.soft(.16,.56,d,s*(w/2-.08),.1,0,p.main);cushions(p,n,(w-.36)/n,(w-.36)/n-.02,.34,.1,d-.26,p.second);throwPillow(p,-w/2+.38,.5,-.08,p.pick([c.amber,c.teal,c.coral]));p.legs(w-.1,d-.1,.11,c.dark);}),
    round:sofa('둥근 팔걸이',(p,w,h,d,n)=>{p.soft(w-.2,.3,d-.04,0,.06,0,p.main).soft(w-.2,h-.3,.26,0,.3,-d/2+.13,p.main);for(const s of [-1,1])p.spar(.15,d-.02,s*(w/2-.15),.54,0,p.main,12).bar(.2,.45,d-.06,s*(w/2-.15),.05,0,p.main);cushions(p,n,(w-.6)/n,(w-.6)/n-.02,.35,.12,d-.28,p.main);throwPillow(p,w/2-.5,.52,-.05,p.second,-.3);}),
    timber:sofa('나무 프레임',(p,w,h,d,n)=>{for(const s of [-1,1])p.bar(.07,.66,.07,s*(w/2-.035),0,d/2-.04,p.wood).bar(.07,h-.15,.07,s*(w/2-.035),0,-d/2+.04,p.wood).bar(.1,.05,d,s*(w/2-.05),.64,0,p.wood);p.bar(w-.1,.08,d-.08,0,.26,0,p.wood).bar(w-.1,.07,.05,0,h-.22,-d/2+.04,p.wood);p.row(n*3,(w-.2)/n/3,x=>p.bar(.035,h-.55,.03,x,.33,-d/2+.04,p.wood));cushions(p,n,(w-.18)/n,(w-.18)/n-.02,.34,.05,d-.18,p.main);p.row(n,(w-.18)/n,x=>p.bar((w-.18)/n-.05,.42,.13,x,.5,-d/2+.16,p.main,[-.15,0,0]));}),
    tufted:sofa('체스터필드',(p,w,h,d,n)=>{const y=h-.2;p.soft(w,.28,d,0,.08,0,p.main).bar(w-.1,y-.36,.18,0,.36,-d/2+.12,p.main).rail(.12,w-.04,0,y,-d/2+.13,p.main,10);for(const s of [-1,1])p.bar(.18,y-.36,d-.1,s*(w/2-.12),.36,0,p.main).spar(.12,d-.02,s*(w/2-.12),y,0,p.main,10);cushions(p,n,(w-.46)/n,(w-.46)/n-.02,.34,.1,d-.3,p.main);p.row(n*3,(w-.5)/n/3,(x,i)=>p.gem(.025,x,.62+(i%2)*.1,-d/2+.22,hue.brass));p.legs(w-.1,d-.1,.1,c.woodDark,'round',.09);},.9),
    low:sofa('낮은 모듈',(p,w,h,d,n)=>{const g=w/n;p.row(n,g,(x,i)=>p.soft(g-.02,.34,d,x,.02,0,i%2?p.second:p.main,.05).soft(g-.02,h-.36,.24,x,.36,-d/2+.12,i%2?p.second:p.main,.05));throwPillow(p,-w*.3,.36,-.1,c.amber).bar(.34,.32,.13,w*.25,.36,-.1,c.cream,[-.3,-.2,0]);},.78,-.1),
    curved:sofa('조개',(p,w,h,d,n)=>{p.soft(w-.06,.34,d-.04,0,.1,.0,p.main,.05).legs(w-.3,d-.2,.12,hue.brass,'round',.08);const m=n*2+1,g=w/m;p.row(m,g,(x,i)=>{const e=Math.abs(i-(m-1)/2)/((m-1)/2||1);p.tube(g*.52-.01,g*.52-.01,h-.44-e*e*.25,x*.94,.42,-d/2+g*.5+e*e*.05,p.main,8);});},1.1),
    winged:sofa('윙백',(p,w,h,d,n)=>{p.soft(w,.26,d,0,.14,0,p.main).legs(w-.08,d-.08,.15,c.woodDark,'round',.08).soft(w,h-.4,.17,0,.4,-d/2+.09,p.main);for(const s of [-1,1])p.bar(.13,h-.52,d*.45,s*(w/2-.07),.4,-d*.24,p.main).bar(.15,.26,d-.02,s*(w/2-.08),.4,0,p.main);cushions(p,n,(w-.32)/n,(w-.32)/n-.02,.38,.08,d-.2,p.second);},1.35),
    pallet:sofa('팔레트',(p,w,h,d,n)=>{for(const y of [0,.17])p.row(3,w/2-.06,x=>p.bar(.1,.1,d,x,y,0,p.wood)).bar(w,.04,d,0,y+.1,0,p.wood);cushions(p,n,w/n,w/n-.02,.32,.05,d-.12,p.main);p.row(n,w/n,(x,i)=>p.bar(w/n-.05,.45,.15,x,.48,-d/2+.13,i%2?p.second:p.main,[-.15,0,0]));},.95,-.1),
    chaise:['카우치',{m:[2,.95,.85],l:[2.7,.95,.85]},(p,w,h,d)=>{p.soft(w,.22,d,0,.1,0,p.main).legs(w-.1,d-.1,.11,hue.brass,'round',.07).soft(w*.98,.16,d-.06,0,.32,.0,p.second,.05).soft(.2,h-.3,d,-w/2+.11,.3,0,p.main).soft(w*.6,h-.42,.2,-w*.19,.42,-d/2+.1,p.main);p.rail(.1,.0+d*.7,-w/2+.36,.58,.02,p.second,8);throwPillow(p,-w*.1,.48,-.12,c.amber);}]
  }),
  ...family('armchair','안락의자','floor',{
    club:['클럽',{m:[1,1,.95]},(p,w,h,d)=>{p.soft(w,.32,d,0,.06,0,p.main).soft(w*.8,h-.35,.22,0,.35,-d/2+.11,p.main);for(const s of [-1,1])p.soft(.2,.6,d,s*(w/2-.1),.06,0,p.main);p.soft(w-.42,.17,d-.26,0,.36,.12,p.second);}],
    wing:['윙백',{m:[.95,1.5,.95]},(p,w,h,d)=>{p.legs(w-.1,d-.1,.2,c.woodDark,'round',.08).soft(w,.2,d,0,.18,0,p.main).soft(w-.1,h-.38,.18,0,.38,-d/2+.1,p.main);for(const s of [-1,1])p.bar(.14,.28,d-.05,s*(w/2-.07),.38,0,p.main).bar(.12,h-.8,d*.4,s*(w/2-.08),.66,-d*.28,p.main);p.soft(w-.32,.15,d-.25,0,.38,.1,p.second).bar(.36,.22,.12,0,.56,-.18,p.second,[-.2,0,0]);}],
    tub:['통',{m:[1,.95,.95]},(p,w,h)=>{const r=w/2-.12;p.tube(r+.03,r-.03,.36,0,.06,0,p.main,14).tube(r-.12,r-.12,.12,0,.42,.03,p.second,14);for(let i=0;i<7;i++){const a=Math.PI*(.62+i*.127)+0;p.bar(.36,h-.4-Math.abs(i-3)*.05,.12,Math.sin(a)*r,.4,Math.cos(a)*r,p.main,[0,a,0]);}p.tube(.3,.3,.06,0,0,0,c.dark,10);}],
    egg:['달걀',{m:[1,1.5,.95]},(p,w,h,d)=>{p.tube(.04,.04,.4,0,.03,0,c.steel,8).tube(.1,.34,.05,0,0,0,c.steelDark,12).tube(.42,.26,.2,0,.36,0,p.main,12).tube(.32,.34,.1,0,.52,.04,p.second,12);for(let i=0;i<5;i++){const a=Math.PI*(.68+i*.16);p.bar(.38,h-.62-Math.abs(i-2)*.2,.09,Math.sin(a)*(w/2-.1),.52,Math.cos(a)*(d/2-.1),p.main,[0,a,0]);}}],
    lounge:['라운지',{m:[.95,1.15,1.03]},(p,w,h,d)=>{for(let i=0;i<5;i++){const a=i*Math.PI*2/5;p.stick([0,.14,0],[Math.sin(a)*.38,.03,Math.cos(a)*.38],.05,c.steelDark);}p.tube(.05,.05,.22,0,.1,0,c.steel,8).bar(w-.16,.06,.62,0,.34,.08,hue.walnut,[-.12,0,0]).soft(w-.22,.13,.6,0,.4,.1,p.main,.04,[-.12,0,0]).bar(w-.16,.66,.06,0,.42,-.36,hue.walnut,[-.38,0,0]).bar(w-.24,.32,.12,0,.5,-.26,p.main,[-.38,0,0]).bar(w-.24,.28,.12,0,.82,-.39,p.main,[-.38,0,0]);for(const s of [-1,1])p.bar(.11,.06,.42,s*(w/2-.06),.62,.0,p.main).bar(.04,.24,.06,s*(w/2-.1),.4,-.05,c.dark);}],
    rocking:['흔들',{m:[.75,1.3,1.1]},(p,w,h,d)=>{for(const s of [-1,1]){const x=s*(w/2-.04);p.stick([x,.12,d/2-.03],[x,.02,d*.15],.05,p.wood).stick([x,.02,d*.15],[x,.02,-d*.15],.05,p.wood).stick([x,.02,-d*.15],[x,.12,-d/2+.03],.05,p.wood).stick([x,.03,.24],[x,.72,.24],.05,p.wood).stick([x,.03,-.2],[x,h-.04,-.38],.05,p.wood).bar(.07,.04,.62,x,.72,-.02,p.wood);}p.soft(w-.1,.1,.58,0,.42,0,p.main,.03);p.row(5,.12,x=>p.stick([x,.5,-.27],[x,h-.1,-.38],.03,p.wood)).bar(w,.12,.05,0,h-.14,-.38,p.wood);}],
    sling:['가죽 슬링',{m:[.8,1,.9]},(p,w,h,d)=>{for(const s of [-1,1]){const x=s*(w/2-.03);p.stick([x,.02,d/2-.05],[x,.62,d/2-.05],.05,p.wood).stick([x,.02,-d/2+.05],[x,h-.05,-d/2+.05],.05,p.wood).bar(.07,.05,d,x,.62,0,p.wood).bar(.05,.05,d-.1,x,.22,0,p.wood);}p.bar(w-.12,.04,.6,0,.36,.1,hue.copper,[.16,0,0]).bar(w-.12,.62,.04,0,.34,-.27,hue.copper,[-.28,0,0]);}],
    butterfly:['나비',{m:[.9,1.05,.85]},(p,w,h,d)=>{for(const s of [-1,1])for(const z of [-1,1])p.stick([s*(w/2-.05),z<0?h-.05:.68,z*(d/2-.06)],[-s*(w/2-.1),.02,z*(d/2-.12)],.035,c.dark);p.bar(w*.62,.05,.5,0,.36,.05,p.main).bar(w*.7,.6,.05,0,.38,-.25,p.main,[-.24,0,0]);for(const s of [-1,1])p.bar(.34,.05,.55,s*.3,.46,.08,p.main,[0,0,s*.7]).bar(.3,.05,.0+.4,s*.3,.72,-.22,p.main,[-1.2,0,s*.4]);}],
    cube:['큐브',{s:[.8,.7,.8],l:[1.2,.8,1]},(p,w,h,d)=>{p.bar(w,.05,d,0,.05,0,c.steel);for(const s of [-1,1])p.soft(.17,h-.12,d,s*(w/2-.09),.1,0,p.main).soft(w,h-.02-.1,.17,0,.1,-d/2+.09,p.main);p.soft(w-.38,.36,d-.2,0,.1,.09,p.second);}],
    cloud:['구름',{m:[1.2,1,1.12]},(p,w,h,d)=>{p.k.ball(.5,[0,.3,0],c.white,{squash:.55,detail:1});for(const [x,z,r,y] of [[-.34,-.22,.24,.6],[.34,-.22,.24,.6],[0,-.27,.28,.7],[-.36,.18,.2,.44],[.36,.18,.2,.44]])p.ball(r,x*w*.9,y*h,z*d*.95,c.white,.95,1);}]
  }),
  ...family('officechair','사무용 의자','floor',{
    mesh:['메시',{m:[.75,1.35,.75]},(p,w,h,d)=>{base(p,w,c.dark);p.soft(w*.74,.09,.56,0,.46,.04,p.main,.03).bar(.06,.4,.05,0,.44,-.28,c.steelDark).bar(w*.68,.6,.04,0,.68,-.3,p.main,[-.08,0,0]);for(const s of [-1,1])p.bar(.04,.6,.05,s*w*.35,.68,-.3,c.dark,[-.08,0,0]).bar(.05,.24,.05,s*w*.42,.46,.02,c.dark).bar(.08,.04,.3,s*w*.42,.69,.04,c.dark);p.bar(w*.42,.14,.05,0,h-.16,-d/2+.09,c.dark);}],
    exec:['임원',{m:[.85,1.55,.85]},(p,w,h)=>{base(p,w,c.steel);p.soft(w*.76,.16,.64,0,.42,.04,hue.walnut).soft(w*.72,h-.62,.15,0,.6,-.31,hue.walnut);for(let i=1;i<4;i++)p.chip(w*.7,.02,.01,0,.6+i*.22,-.228,c.dark);for(const s of [-1,1])p.soft(.1,.08,.46,s*w*.43,.72,0,hue.walnut,.03).bar(.05,.24,.06,s*w*.43,.5,.04,c.steel);}],
    gaming:['=게이밍 의자',{m:[.82,1.6,.82]},(p,w,h)=>{base(p,w,p.main);p.soft(w*.76,.14,.6,0,.42,.05,c.dark).bar(w*.5,.02,.5,0,.555,.05,p.main);p.soft(w*.62,h-.6,.13,0,.58,-.3,c.dark);for(const s of [-1,1])p.bar(.1,.5,.17,s*w*.31,.62,-.27,p.main).bar(.08,.22,.15,s*w*.32,h-.36,-.28,p.main).bar(.09,.05,.32,s*w*.43,.74,.03,c.dark).bar(.05,.2,.05,s*w*.43,.55,.03,c.dark);p.bar(.3,.16,.08,0,h-.3,-.2,p.main).bar(.36,.18,.09,0,.64,-.2,p.main);}],
    drafting:['제도용',{m:[.7,1.5,.7]},(p,w,h)=>{base(p,w,c.steelDark,.72);p.hoop(.24,.03,0,.4,0,c.steel,8).bar(.48,.025,.025,0,.4,0,c.steel).tube(.25,.25,.1,0,.78,.02,p.main,14).bar(.05,.42,.04,0,.82,-.24,c.steelDark).soft(.44,.24,.07,0,h-.26,-.26,p.main,.03);}],
    kneeling:['무릎',{m:[.6,.75,.85]},(p,w,h,d)=>{for(const s of [-1,1])p.stick([s*w*.4,.03,d*.45],[s*w*.3,h-.12,-d*.28],.05,p.wood).stick([s*w*.4,.03,-d*.45],[s*w*.3,.38,d*.24],.05,p.wood);p.bar(w*.86,.05,.05,0,.02,d*.45,p.wood).bar(w*.86,.05,.05,0,.02,-d*.45,p.wood).soft(w*.85,.11,.36,0,h-.14,-d*.25,p.main,.04,[.2,0,0]).soft(w*.85,.09,.28,0,.33,d*.26,p.main,.03,[.45,0,0]);}],
    ball:['짐볼',{m:[.75,1.05,.75]},(p,w,h)=>{for(let i=0;i<4;i++){const a=i*Math.PI/2+.785;p.stick([Math.sin(a)*.2,.16,Math.cos(a)*.2],[Math.sin(a)*.44,.05,Math.cos(a)*.44],.05,c.dark);}p.tube(.36,.24,.14,0,.1,0,c.dark,12).ball(.33,0,.42,0,p.main,.95,2);p.bar(.05,.75,.04,0,.14,-.34,c.dark).bar(.4,.24,.05,0,h-.24,-.33,c.dark);}],
    stool:['=바퀴 스툴',{m:[.55,.58,.55]},(p,w,h)=>{base(p,w,c.steel,.4);p.tube(.22,.22,.1,0,h-.1,0,p.main,14);}]
  }),
  ...family('bench','벤치','floor',{
    plank:['통판',{m:[1.4,.5,.42],g:[2.2,.5,.42]},(p,w,h,d)=>p.soft(w,.09,d,0,h-.09,0,p.wood,.025).legs(w-.2,d-.02,h-.09,c.dark,'sled',.05)],
    slatted:['살대',{m:[1.4,.5,.5],g:[2.4,.5,.5]},(p,w,h,d)=>{for(let i=0;i<5;i++)p.bar(w,.05,d/5-.025,0,h-.05,-d/2+(i+.5)*d/5,p.wood);p.row(Math.round(w/.9)+1,(w-.2)/Math.round(w/.9),x=>p.bar(.07,h-.05,d-.06,x,0,0,c.steelDark));}],
    park:['공원',{m:[1.6,1.05,.7],g:[2.4,1.05,.7]},(p,w,h,d)=>{for(let i=0;i<4;i++)p.bar(w,.045,.1,0,.46,.26-i*.125,p.wood);for(let i=0;i<3;i++)p.bar(w,.11,.04,0,.6+i*.15,-.22-i*.03,p.wood,[-.18,0,0]);for(const s of [-1,1]){const x=s*(w/2-.14);p.bar(.06,.46,.06,x,0,.24,c.leafDark).stick([x,.02,-d/2+.08],[x,h-.05,-d/2+.05],.055,c.leafDark).bar(.06,.05,.55,x,.41,0,c.leafDark).bar(.06,.05,.5,x,.7,.04,c.leafDark).bar(.05,.24,.05,x,.46,.26,c.leafDark);}}],
    padded:['가죽',{m:[1.4,.52,.5],g:[2.3,.52,.5]},(p,w,h,d)=>{p.soft(w,.16,d,0,h-.16,0,p.main).legs(w-.16,d-.04,h-.15,hue.brass,'round',.07);const n=Math.round(w/.36);p.row(n,w/n,x=>p.ball(.025,x,h-.002-.01,0,hue.brass,.5,0));for(let i=1;i<n;i++)p.chip(.012,.004,d-.08,-w/2+i*w/n,h-.003,0,c.dark);}],
    stone:['돌',{m:[1.5,.5,.5]},(p,w,h,d)=>p.soft(w,.13,d,0,h-.13,0,hue.grey,.03).bar(.28,h-.12,d-.12,-w*.32,0,0,c.steel).bar(.28,h-.12,d-.12,w*.32,0,0,c.steel)],
    planter:['화분 달린',{m:[2.6,.95,.6]},(p,w,h,d)=>{for(const s of [-1,1]){const x=s*(w/2-.28);p.soft(.56,.56,d,x,0,0,p.main).bar(.46,.02,d-.1,x,.55,0,c.soil).leaves(7,.42,.17,x,.55,0,1.4,.3);}for(let i=0;i<4;i++)p.bar(w-1.14,.05,d/4-.03,0,.42,-d/2+(i+.5)*d/4,p.wood);p.bar(w-1.14,.08,d-.1,0,.34,0,c.steelDark);void h;}],
    storage:['수납',{m:[1.3,.52,.5],g:[2.1,.52,.5]},(p,w,h,d)=>{p.bar(w,.05,d,0,0,0,p.wood).bar(w,.05,d,0,h-.15,0,p.wood).soft(w,.1,d,0,h-.1,0,p.main,.03);const n=Math.round(w/.55);for(let i=0;i<=n;i++)p.bar(.05,h-.2,d,-w/2+.025+i*(w-.05)/n,.05,0,p.wood);p.row(n,(w-.05)/n,(x,i)=>p.bar(w/n-.12,.24,d-.06,x,.05,0,i%2?hue.sand:p.second));}],
    locker:['탈의실',{m:[1.6,1.9,.6]},(p,w,h,d)=>{for(const s of [-1,1])p.bar(.06,h-.05,.06,s*(w/2-.05),.05,-d*.2,c.steelDark).bar(.06,.05,d,s*(w/2-.05),0,0,c.steelDark);for(let i=0;i<3;i++)p.bar(w,.04,.13,0,.46,.18-i*.16,p.wood);p.bar(w,.12,.04,0,h-.25,-d*.2+.04,p.wood);p.row(6,.24,x=>p.bar(.03,.03,.1,x,h-.2,-d*.2+.09,c.steel)).chip(.2,.5,.08,-.36,h-.75,-d*.2+.12,p.main).chip(.24,.34,.12,.4,h-.6,-d*.2+.13,p.second);}]
  }),
  ...family('beanbag','빈백','floor',{
    drop:['물방울',{m:[.9,.85,.9],l:[1.2,1.05,1.2]},(p,w,h)=>p.k.ball(w*.47,[0,w*.3,0],p.main,{squash:.62,detail:2})&&p.tube(.05,w*.3,h-w*.47,0,w*.47,-w*.08,p.main,12).ball(.06,0,h-.07,-w*.08,p.second,1,0)],
    duck:['오리',{m:[.95,.95,1],l:[1.25,1.1,1.3]},(p,w,h,d)=>{p.ball(w*.46,0,w*.25,.04,p.main,.52,2).ball(w*.36,0,h-w*.36,-d*.5+w*.37,p.main,.96,1);p.bar(.18,.07,.16,0,h-w*.4,-d*.5+w*.73,c.orange);for(const s of [-1,1])p.ball(.04,s*w*.17,h-w*.26,-d*.5+w*.65,c.dark,1,0);}],
    ball:['축구공',{m:[.85,.65,.85]},(p,w,h)=>{const r=w/2-.03;p.ball(r,0,h/2+.0,0,c.white,(h/2)/r*.98,1);for(let i=0;i<6;i++){const a=i*1.05;p.gem(.09,Math.sin(a)*r*.86,h*.55+(i%2)*.1,Math.cos(a)*r*.86,c.dark);}}],
    pillow:['네모',{m:[1.35,.45,1.35]},(p,w,h,d)=>p.soft(w*.96,h*.8,d*.96,0,.01,0,p.main,.05).soft(w*.7,h*.24,d*.7,0,h*.75,0,p.main,.04).bar(.1,.12,.02,w*.3,.12,d*.48,p.second)]
  }),
  ...family('cushion','방석','floor',{
    square:['네모',{m:[.6,.16,.6],l:[.8,.2,.8]},(p,w,h,d)=>p.soft(w,h,d,0,0,0,p.main).chip(w*.6,.006,d*.6,0,h-.002,0,p.second)],
    round:['동그란',{m:[.65,.18,.65]},(p,w,h)=>p.tube(w/2-.03,w/2,h,0,0,0,p.main,16).tube(w*.3,w*.3,.008,0,h-.004,0,p.second,12).ball(.04,0,h-.02,0,c.cream,.5,0)],
    flower:['꽃',{m:[.8,.18,.8]},(p,w,h)=>{for(let i=0;i<6;i++){const a=i*Math.PI/3;p.tube(.14,.15,h-.02,Math.sin(a)*(w/2-.16),0,Math.cos(a)*(w/2-.16),p.main,10);}p.tube(.14,.15,h,0,0,0,c.amber,10);}],
    stack:['쌓아 둔',{m:[.6,.6,.6]},(p,w,h)=>{for(let i=0;i<4;i++)p.at(0,i*h/4,0,i*.25-.3,()=>p.soft(w*.78,h/4-.005,w*.78,0,0,0,[p.main,p.second,c.cream,hue.sand][i],.04));}],
    legless:['=좌식 의자',{m:[.6,.75,.75]},(p,w,h,d)=>p.soft(w,.1,d*.72,0,0,d*.13,p.main,.03).soft(w,h-.06,.09,0,.04,-d/2+.15,p.main,.03,[-.14,0,0]).bar(w-.1,.05,d*.55,0,.095,d*.14,p.second)],
    dango:['경단',{m:[.95,.32,.4]},(p,_w,h)=>{p.row(3,.27,(x,i)=>p.ball(.15,x,h/2-.0,0,[hue.rose,c.white,c.leafLight][i],1,1)).rail(.02,.9,0,h/2,0,p.wood);}]
  }),
  ...family('ottoman','발받침','floor',{
    drum:['원통',{s:[.5,.42,.5],l:[.9,.45,.9]},(p,w,h)=>p.tube(w/2-.01,w/2-.01,h,0,0,0,p.main,18).tube(w/2,w/2,.03,0,h*.3,0,p.second,18).tube(w/2,w/2,.03,0,h*.65,0,p.second,18)],
    cube:['상자',{s:[.5,.45,.5],w:[1,.45,.5]},(p,w,h,d)=>p.soft(w,h*.7,d,0,0,0,p.main).soft(w,h*.28,d,0,h*.71,0,p.second,.03)],
    legs:['다리 달린',{m:[.7,.45,.55]},(p,w,h,d)=>p.soft(w,.2,d,0,h-.2,0,p.main).legs(w-.05,d-.05,h-.19,p.wood,'splay')],
    knit:['뜨개',{m:[.65,.42,.65]},(p,w,h)=>{const r=w/2-.03;p.tube(r*.7,r,h*.3,0,h*.68,0,p.main,14).tube(r,r,h*.4,0,h*.3,0,p.main,14).tube(r,r*.75,h*.3,0,0,0,p.main,14);for(let i=0;i<8;i++){const a=i*Math.PI/4;p.bar(.045,h*.5,.045,Math.sin(a)*(r),h*.25,Math.cos(a)*(r),p.second,[0,a,0]);}}],
    sheep:['양',{m:[.7,.6,.45]},(p,w,h,d)=>{p.legs(w*.6,d*.7,.2,c.dark,'square',.06);for(const [x,z] of [[-.14,.07],[.08,.07],[-.14,-.07],[.08,-.07],[-.03,0]])p.ball(.15,x,.36,z,c.cream,1,1);p.ball(.09,w/2-.1,h-.18,0,c.dark,1.15,1).ball(.07,w/2-.12,h-.08,0,c.cream,1,0);}],
    dog:['강아지',{m:[.75,.65,.4]},(p,w,h,d)=>{p.soft(w*.62,.24,d*.8,-.06,.18,0,p.main).legs(w*.55,d*.7,.2,p.main,'square',.09).soft(.24,.24,.26,w/2-.14,h-.3,0,p.main,.04).bar(.05,.18,.05,w/2-.17,h-.26,.15,c.woodDark).bar(.05,.18,.05,w/2-.17,h-.26,-.15,c.woodDark).ball(.03,w/2-.02,h-.18,0,c.dark,1,0).bar(.05,.16,.05,-w/2+.06,.36,0,p.main,[0,0,.4]);}]
  }),
  ...family('daybed','낮잠 침대','stand',{
    simple:['기본',{m:[2.2,.95,.85],l:[2.8,.95,.85]},(p,w,h,d)=>{p.legs(w,d,.25,p.wood,'square',.08).bar(w,.12,d,0,.22,0,p.wood).soft(w-.08,.18,d-.04,0,.34,0,c.white).soft(w*.62,.06,d-.01,w*.17,.5,.0,p.main,.025).soft(.42,.12,d*.7,-w/2+.32,.51,0,c.cream).bar(.07,h-.2,d,-w/2+.035,.2,0,p.wood);}],
    bunk:['이층',{m:[2.3,2.2,.85]},(p,w,h,d)=>{p.legs(w,d,h,p.wood,'square',.08);for(const y of [.35,1.45])p.bar(w,.1,d-.02,0,y,0,p.wood).soft(w-.18,.14,d-.12,0,y+.1,0,c.white,.04).bar(w*.55,.03,d-.1,w*.18,y+.24,0,y<1?p.main:p.second).soft(.4,.1,d*.6,-w/2+.35,y+.24,0,c.cream,.03);p.bar(w*.6,.07,.04,-w*.16,h-.35,d/2-.03,p.wood);for(let i=0;i<5;i++)p.bar(.34,.045,.05,w/2-.32,.25+i*.32,d/2-.03,p.wood);p.bar(.05,1.8,.05,w/2-.5,0,d/2-.03,p.wood);}],
    capsule:['캡슐',{m:[2.3,1.3,.85],t:[2.3,2.5,.85]},(p,w,h,d)=>{const n=h>2?2:1,g=h/n;for(let i=0;i<n;i++){const y=i*g;p.soft(w,.2,d,0,y,0,c.white).bar(w,.08,d,0,y+g-.09,0,c.white).bar(.12,g-.24,d,-w/2+.06,y+.18,0,c.white).bar(.12,g-.24,d,w/2-.06,y+.18,0,c.white).bar(w-.2,g-.25,.05,0,y+.18,-d/2+.03,c.hullDark).soft(w-.28,.12,d-.12,0,y+.2,.02,p.main,.03).soft(.36,.1,d*.6,-w/2+.36,y+.32,.02,c.cream,.03).lit(w-.4,.03,.03,0,y+g-.14,-d/2+.08).screen(.4,.26,w*.3,y+g*.62,-d/2+.07,'line');}}],
    canopy:['캐노피',{m:[2.3,2.1,.85]},(p,w,h,d)=>{p.legs(w,d,h,p.wood,'square',.06).bar(w,.05,.05,0,h-.05,d/2-.03,p.wood).bar(w,.05,.05,0,h-.05,-d/2+.03,p.wood).bar(w,.14,d-.04,0,.25,0,p.wood).soft(w-.12,.17,d-.08,0,.39,0,c.white).bar(w*.58,.03,d-.07,w*.17,.56,0,p.main);for(const s of [-1,1])p.row(3,.12,(x,i)=>p.tube(.05,.07,h-.45,s*(w/2-.2)+x,.4,-d/2+.09+(i%2)*.03,c.cream,6));p.bar(w-.06,.02,d*.5,0,h-.03,-d*.2,c.cream).soft(.4,.13,d*.6,-w/2+.4,.56,0,p.second,.03);}],
    futon:['=이불 더미',{m:[1.3,.8,.8]},(p,w,h,d)=>{for(let i=0;i<4;i++)p.soft(w*(1-i*.04),h*.2,d-.02*i,0,i*h*.2,0,[c.white,p.main,c.cream,p.second][i],.05);p.soft(w*.4,h*.18,d*.55,-w*.2,h*.8,0,c.white,.04).soft(w*.4,h*.16,d*.5,w*.2,h*.8,0,p.main,.04);}]
  }),
  ...family('hammock','해먹','floor',{
    stand:['거치대',{m:[2.9,1.1,.95]},(p,w,h,d)=>{for(const s of [-1,1])p.stick([s*w*.32,.05,0],[s*(w/2-.05),h-.03,0],.07,p.wood).bar(.08,.06,d,s*w*.3,0,0,p.wood).stick([s*(w/2-.08),h-.1,0],[s*w*.34,.62,0],.02,c.cream);p.bar(w*.66,.07,.08,0,.03,0,p.wood);const n=9;p.row(n,w*.7/n,(x,i)=>{const t=x/(w*.35);p.bar(w*.7/n+.02,.04,d*(.85-t*t*.35),x,.36+t*t*.26,0,i%2?p.main:c.cream,[0,0,t*.65]);});}],
    egg:['매달린 달걀',{m:[1.1,2.1,1.1]},(p,w,h,d)=>{p.tube(.35,.5,.06,0,0,0,c.dark,12).stick([0,.05,-d/2+.12],[0,h-.12,-d/2+.12],.05,c.dark).stick([0,h-.12,-d/2+.12],[0,h-.05,0],.05,c.dark).bar(.02,.25,.02,0,h-.3,0,c.steel);p.at(0,0,.02,0,()=>{p.tube(.38,.2,.18,0,.36,0,hue.sand,12).tube(.32,.34,.1,0,.52,.0,p.main,12);for(let i=0;i<7;i++){const a=Math.PI*(.5+i/6);p.stick([Math.sin(a)*.4,.5,Math.cos(a)*.38],[Math.sin(a)*.36,1.3,Math.cos(a)*.34],.045,hue.sand).stick([Math.sin(a)*.36,1.3,Math.cos(a)*.34],[0,h-.3,0],.045,hue.sand);}});void w;}],
    swing:['=실내 그네',{m:[1.7,2,1]},(p,w,h,d)=>{for(const s of [-1,1])for(const z of [-1,1])p.stick([s*(w/2-.05),.02,z*(d/2-.05)],[s*(w/2-.12),h-.05,0],.06,p.wood);p.bar(w-.12,.08,.08,0,h-.09,0,p.wood).bar(w*.66,.05,.42,0,.48,0,p.main).bar(w*.66,.3,.04,0,.62,-.22,p.main,[-.15,0,0]);for(const s of [-1,1])p.bar(.02,h-.56,.02,s*w*.31,.5,.0,c.steel);}]
  }),
  ...family('massage','안마의자','floor',{
    full:['전신',{m:[1,1.35,1.4]},(p,w,h,d)=>{p.soft(w,.4,d*.62,0,.03,-.05,c.dark).bar(w*.56,.12,.6,0,.42,.02,p.main).bar(w*.56,.85,.16,0,.46,-.42,p.main,[-.35,0,0]).soft(w*.7,.34,.16,0,h-.36,-.56,c.dark,.04);for(const s of [-1,1])p.soft(.2,.34,.85,s*(w/2-.1),.4,-.05,c.dark,.05).lit(.02,.03,.7,s*(w/2-.0-.004),.55,-.05);p.bar(w*.6,.5,.2,0,.0+.02,d/2-.24,c.dark,[.35,0,0]);for(const s of [-1,1])p.bar(.2,.4,.06,s*.14,.1,d/2-.12,p.main,[.35,0,0]);p.at(w*.38,.74,.2,-.4,()=>p.bar(.2,.14,.02,0,0,0,c.steel).screen(.16,.1,0,.07,.014,'line'));}],
    pod:['캡슐',{m:[1.1,1.4,1.4]},(p,w,h,d)=>{p.tube(.42,.5,.14,0,0,0,c.steelDark,14).soft(w*.8,.3,d*.9,0,.14,0,c.white,.05).bar(w*.6,.08,d*.55,0,.42,.16,p.main).bar(w*.6,.6,.1,0,.44,-.36,p.main,[-.4,0,0]);for(let i=0;i<5;i++){const a=Math.PI*(.7+i*.15);p.bar(.4,h-.55-Math.abs(i-2)*.15,.06,Math.sin(a)*(w/2-.06),.42,-.1+Math.cos(a)*(d/2-.18),c.white,[0,a,0]);}p.lit(w*.5,.04,.03,0,h-.32,-d/2+.16);}]
  })
];
function base(p:Pen,w:number,hex:number,h=.42){
  p.tube(.04,.05,h,0,.06,0,c.steel,8);
  for(let i=0;i<5;i++){const a=i*Math.PI*2/5;p.stick([0,.12,0],[Math.sin(a)*w*.42,.06,Math.cos(a)*w*.42],.045,hex).bar(.06,.06,.06,Math.sin(a)*w*.42,0,Math.cos(a)*w*.42,c.dark);}
}
