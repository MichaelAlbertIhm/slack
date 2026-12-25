import {c,family,hue,pairs,type Design,type Pen} from './pen.ts';

// Low fronts for walls that carry a sign or a screen: at most 1.05 m high, with a free top for smaller things.
type Front=(p:Pen,w:number,h:number,y:number,z:number)=>void;
const cells=(w:number)=>Math.max(2,Math.round(w/.55));
const fronts:Record<string,readonly [string,Front]>={
  rattan:['라탄',(p,w,h,y,z)=>{const n=cells(w);for(let i=0;i<n;i++){const x=-w/2+w/n*(i+.5);p.chip(w/n-.05,h-.06,.014,x,y+.03,z,p.wood).chip(w/n-.13,h-.14,.014,x,y+.07,z+.008,hue.sand);for(let k=0;k<3;k++)p.chip(w/n-.13,.012,.012,x,y+.12+k*(h-.2)/3,z+.013,hue.oak);}}],
  drawers:['서랍',(p,w,h,y,z)=>{const n=cells(w);for(let i=0;i<n;i++)for(let j=0;j<2;j++)p.chip(w/n-.05,h/2-.04,.016,-w/2+w/n*(i+.5),y+.02+j*h/2,z,j?p.main:p.second).chip(.1,.02,.02,-w/2+w/n*(i+.5),y+h/4+j*h/2,z+.012,hue.brass);}],
  mosaic:['모자이크',(p,w,h,y,z)=>{const n=Math.round(w/.24),m=3;for(let i=0;i<n;i++)for(let j=0;j<m;j++)p.chip(w/n-.02,h/m-.03,.016,-w/2+w/n*(i+.5),y+.015+j*h/m,z,p.spine(i*2+j*3));}],
  arches:['아치문',(p,w,h,y,z)=>{const n=cells(w),r=Math.min(w/n/2-.05,h*.32);for(let i=0;i<n;i++){const x=-w/2+w/n*(i+.5);p.chip(r*2,h-.08-r,.014,x,y+.03,z,p.main).dial(r,.014,x,y+h-.05-r,z-.007,p.main,12).ball(.02,x+r*.6,y+h*.42,z+.01,hue.brass,1,0);}}],
  books:['책 칸',(p,w,h,y,z)=>{p.chip(w-.06,h-.05,.012,0,y+.025,z,c.dark);p.row(Math.round(w/.09),.085,(x,i)=>{if(i%7!==5)p.chip(.055,h*(.55+(i*5%4)*.08),.03,x,y+.03,z+.012,p.spine(i));});}],
  glow:['빛나는',(p,w,h,y,z)=>{const n=cells(w);for(let i=0;i<n;i++){const x=-w/2+w/n*(i+.5);p.chip(w/n-.05,h-.06,.014,x,y+.03,z,c.steelDark).lit(w/n-.17,.03,.01,x,y+h*.7,z+.009).lit(.03,h*.3,.01,x-w/n/2+.085+.015,y+h*.7-h*.3+.03,z+.009);}}]
};
const carriers:Record<string,readonly [string,(p:Pen,w:number,h:number,d:number)=>number]>={
  plinth:['받침대형',(p,w,_h,d)=>{p.bar(w-.12,.08,d-.1,0,0,-.02,c.dark);return .08;}],
  splay:['벌린 다리',(p,w,_h,d)=>{p.legs(w-.1,d-.04,.24,p.wood,'splay',.06);return .22;}],
  sled:['썰매 다리',(p,w,_h,d)=>{p.legs(w-.2,d-.04,.2,c.steelDark,'sled',.04);return .19;}],
  round:['둥근 모서리',(p,w,_h,d)=>{for(const s of [-1,1])p.tube(.1,.08,.12,s*(w/2-.2),0,0,p.wood,8);p.bar(w*.4,.05,d*.4,0,.05,0,p.wood);return .11;}]
};
const bodies=pairs(fronts,carriers,(front,carrier,name):Design=>[name,{m:[1.4,.9,.5],...(carrier===carriers.plinth[1]?{w:[2.2,.8,.5]}:{})},(p,w,h,d)=>{
  const y=carrier(p,w,h,d),t=h-y,shell=front===fronts.glow[1]?c.white:p.wood;
  if(carrier===carriers.round[1]){for(const s of [-1,1])p.tube(d*.44,d*.44,t,s*(w/2-d*.44),y,-.03,shell,14);p.bar(w-d*.9,t,d*.88,0,y,-.03,shell);front(p,w-d*1.1,t-.08,y+.04,d/2-.036);}
  else{p.bar(w,t,d-.03,0,y,-.015,shell);front(p,w-.06,t-.08,y+.04,d/2-.027);}
},true]);

export const sideboards=[
  ...family('sideboard','낮은 장','stand',bodies),
  ...family('windowbench','창가 벤치','stand',{
    shelf:['책장',{m:[1.5,.62,.55],w:[2.4,.62,.55]},(p,w,h,d)=>{p.bar(w,.05,d,0,0,0,p.wood).bar(w,.05,d,0,h-.16,0,p.wood);const n=Math.round(w/.7);for(let i=0;i<=n;i++)p.bar(.05,h-.2,d-.02,-w/2+.025+i*(w-.05)/n,.04,0,p.wood);p.bar(w-.06,h-.24,.02,0,.05,-d/2+.03,c.woodDark).books(-w/2+.1,w/2-.1,.05,.02,d*.6,h-.3).bar(w-.04,.11,d-.04,0,h-.11,0,p.main);}],
    drawer:['서랍',{m:[1.5,.96,.55]},(p,w,h,d)=>{const t=h-.34;p.bar(w,t-.12,d-.03,0,0,-.015,p.wood);for(const s of [-1,1])p.chip(w/2-.07,t-.24,.014,s*w/4,.07,d/2-.028,p.second).chip(.16,.025,.02,s*w/4,t*.45,d/2-.02,c.dark);p.bar(w-.04,.12,d-.04,0,t-.12,0,p.main).bar(.42,.34,.12,-w*.3,t,-d/2+.1,p.second).bar(.4,.32,.12,w*.3,t,-d/2+.1,p.main);}],
    cat:['고양이 굴',{m:[1.4,.62,.55]},(p,w,h,d)=>{p.bar(w,h-.12,d-.03,0,0,-.015,p.wood).bar(w-.04,.12,d-.04,0,h-.12,0,p.main);for(const s of [-1,1])p.dial(.17,.012,s*w*.26,h*.4,d/2-.034,c.dark,14);p.ball(.05,w*.26-.05,h*.32,d/2-.05,c.orange,1,0).ball(.045,w*.26+.06,h*.32,d/2-.05,c.orange,1,0);}],
    curved:['물결',{m:[1.6,.6,.7]},(p,w,h,d)=>{for(let i=0;i<4;i++){const x=-w/2+w/4*(i+.5),r=w/8;p.tube(r,r,h-.14,x,0,(i%2?.06:-.06),p.wood,12).tube(r+.0,r,.13,x,h-.14,(i%2?.06:-.06),p.main,12);}p.bar(w-.2,h-.16,d*.5,0,0,-.08,p.wood).bar(w-.2,.12,d*.5,0,h-.14,-.08,p.main);}]
  }),
  ...family('partition','칸막이','stand',{
    folding:['접이식',{m:[1.6,1.7,.4],b:[1.6,1.02,.4]},(p,w,h)=>{for(let i=0;i<4;i++)p.at(-w/2+w/4*(i+.5),0,0,i%2?.5:-.5,()=>p.bar(w/4+.02,h,.04,0,0,0,p.wood).chip(w/4-.08,h-.16,.05,0,.08,0,i%2?p.main:c.cream));}],
    paper:['종이 문살',{m:[1.6,1.7,.36]},(p,w,h)=>{for(const s of [-1,1])p.at(s*w/4,0,0,s*-.32,()=>{p.bar(w/2,h,.03,0,0,0,p.wood).lit(w/2-.1,h-.12,.034,0,.06,0,0xffeed0);for(let i=1;i<5;i++)p.chip(w/2-.08,.02,.045,0,i*h/5,0,p.wood);for(const x of [-.12,.12])p.chip(.02,h-.1,.045,x,.05,0,p.wood);});}],
    acoustic:['방음',{m:[1.5,1.5,.36],b:[1.5,1,.36]},(p,w,h,d)=>{for(const s of [-1,1])p.bar(.08,.05,d,s*w*.4,0,0,c.dark);p.bar(w,h-.06,.09,0,.05,0,p.main);for(let i=0;i<5;i++)p.chip(.2,.24,.02,-w*.36+i*w*.18,h*.3+(i%2)*h*.28,.05,i%2?p.second:c.cream);}],
    slats:['세로 살',{m:[1.4,1.7,.32],b:[1.4,1,.32]},(p,w,h,d)=>{p.bar(w,.08,d,0,0,0,p.wood).bar(w,.06,.1,0,h-.06,0,p.wood);p.row(9,(w-.1)/9,x=>p.bar(.05,h-.12,.08,x,.07,0,p.wood));}],
    glass:['색유리',{m:[1.4,1.6,.32]},(p,w,h,d)=>{for(const s of [-1,1])p.bar(.05,h,.06,s*(w/2-.025),0,0,c.dark).bar(.07,.05,d,s*(w/2-.035),0,0,c.dark);p.bar(w,.05,.06,0,h-.05,0,c.dark).bar(w,.05,.06,0,.1,0,c.dark);for(let i=0;i<6;i++)p.chip((w-.14)/3-.03,(h-.24)/2-.03,.02,(i%3-1)*(w-.1)/3,.17+Math.floor(i/3)*(h-.22)/2,0,p.spine(i));}],
    pegs:['초록',{m:[1.4,1.5,.4]},(p,w,h,d)=>{p.bar(w,.34,d,0,0,0,p.main).bar(.05,h-.32,.05,-w/2+.04,.32,-.05,p.wood).bar(.05,h-.32,.05,w/2-.04,.32,-.05,p.wood).bar(w,.05,.05,0,h-.05,-.05,p.wood);p.row(6,.21,(x,i)=>p.ball(.13,x,.42+(i%2)*.08,.02,i%2?c.leaf:c.leafDark,.9,0).stick([x,.4,-.05],[x,h-.04,-.05],.014,c.cream).ball(.08,x,.75+(i*3%4)*.15,-.04,c.leafLight,.9,0));}],
    board:['낙서',{m:[1.4,1.6,.4]},(p,w,h,d)=>{for(const s of [-1,1])p.bar(.05,h,.05,s*(w/2-.03),0,0,c.steel).bar(.05,.05,d,s*(w/2-.03),0,0,c.dark);p.bar(w-.08,h*.6,.04,0,h*.38,0,c.white).chip(.4,.05,.01,-.35,h*.84,.022,p.main).chip(.6,.03,.01,-.25,h*.72,.022,c.steel).chip(.5,.03,.01,-.3,h*.65,.022,c.steel).chip(.24,.24,.01,.38,h*.6,.022,p.second).chip(.16,.16,.01,.2,h*.48,.022,c.amber).bar(w-.3,.03,.09,0,h*.36,.05,c.steel);}]
  })
];
