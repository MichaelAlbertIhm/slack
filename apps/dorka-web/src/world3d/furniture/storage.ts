import {c,family,hue,type Pen} from './pen.ts';

/** Sides, back, bottom and top of an open case. */
function carcass(p:Pen,w:number,h:number,d:number,hex:number,back=hex,base=0){
  p.bar(.06,h-base,d,-w/2+.03,base,0,hex).bar(.06,h-base,d,w/2-.03,base,0,hex).bar(w-.12,.06,d,0,h-.06,0,hex).bar(w-.12,.06,d,0,base,0,hex)
    .bar(w-.12,h-base-.12,.03,0,base+.06,-d/2+.015,back);
}
const levels=(h:number,step=.5)=>Math.max(2,Math.round(h/step));
const shelfFill=(p:Pen,left:number,right:number,y:number,z:number,d:number,room:number,i:number)=>{
  const wide=right-left;
  if(i%3===2)p.knick(i,left+wide*.28,y,z,Math.min(room*.75,.3)).knick(i+3,right-wide*.25,y,z,Math.min(room*.7,.28));
  else{const end=i%2?right:left+wide*.68;p.books(left,end,y,z,d*.6,room*.85,i);if(!(i%2))p.knick(i+1,right-wide*.16,y,z,Math.min(room*.7,wide*.24));}
};

export const storage=[
  ...family('bookcase','책장','stand',{
    plain:['일자',{s:[.8,1.2,.4],n:[.6,2.2,.4],m:[1.2,2,.4],w:[2.2,1.6,.42],l:[2.4,2.6,.45]},(p,w,h,d)=>{
      carcass(p,w,h,d,p.wood);const n=levels(h),gap=(h-.12)/n;
      for(let i=0;i<n;i++){if(i)p.bar(w-.12,.045,d-.06,0,.06+i*gap-.045,0,p.wood);shelfFill(p,-w/2+.09,w/2-.09,.06+i*gap,.02,d,gap,i);}
    },true],
    ladder:['사다리',{n:[.7,1.9,.5],m:[1.1,2.2,.55],w:[1.7,2.2,.55]},(p,w,h,d)=>{
      for(const s of [-1,1])p.stick([s*(w/2-.04),0,d/2-.04],[s*(w/2-.04),h-.02,-d/2+.05],.06,p.wood);
      for(let i=0;i<4;i++){const y=.2+i*(h-.45)/3.2,deep=d*(.86-i*.17),z=-d/2+deep/2+.01;p.bar(w-.1,.05,deep,0,y,z,p.wood);if(i%2)p.knick(i,-w*.25,y+.05,z,.28).knick(i+2,w*.2,y+.05,z,.26);else p.books(-w/2+.1,w*.2,y+.05,z,deep*.7,.34,i);}
    }],
    cube:['격자',{s:[1.1,1.1,.4],m:[1.6,1.6,.42],w:[2.2,1.1,.42],t:[1.1,2.2,.42],l:[2.2,2.2,.42]},(p,w,h,d)=>{
      const nx=Math.round((w-.04)/.53),ny=Math.round((h-.04)/.53);carcass(p,w,h,d,c.white,hue.sand);
      const gx=(w-.06)/nx,gy=(h-.06)/ny;
      for(let i=1;i<nx;i++)p.bar(.045,h-.12,d-.04,-w/2+.03+i*gx,.06,0,c.white);
      for(let i=1;i<ny;i++)p.bar(w-.12,.045,d-.04,0,.03+i*gy-.02,0,c.white);
      for(let i=0;i<nx*ny;i++){const x=-w/2+.03+(i%nx+.5)*gx,y=.06+Math.floor(i/nx)*gy,k=(i*5+p.seed)%4;
        if(k===0)p.chip(gx-.09,gy-.1,.03,x,y,d/2-.03,p.spine(i)).chip(.12,.03,.02,x,y+gy*.6,d/2-.01,c.steelDark);
        else if(k===1)p.books(x-gx/2+.04,x+gx/2-.03,y,0,d*.6,gy*.75,i,1);else p.knick(i,x,y,0,.28);}
    },true],
    steps:['계단식',{m:[1.6,1.8,.42],l:[2.4,2.3,.42]},(p,w,h,d)=>{
      const n=Math.round(w/.55),g=w/n;
      for(let i=0;i<n;i++){const tall=h*(i+1)/n,x=-w/2+(i+.5)*g;p.bar(g-.01,.05,d,x,tall-.05,0,p.wood).bar(.05,tall,d,x+g/2-.03,0,0,p.wood).bar(g-.02,tall-.05,.03,x,0,-d/2+.02,p.main);
        for(let j=0;j<=i;j++){const y=.04+j*h/n;p.bar(g-.04,.04,d-.05,x-.01,y-.04,0,p.wood);if((i+j)%2)p.books(x-g/2+.03,x+g/2-.07,y,.02,d*.6,h/n*.72,i+j,1);else p.knick(i+j*2,x-.02,y,.02,.27);}}
      p.bar(.05,h/n,d,-w/2+.025,0,0,p.wood);
    }],
    zigzag:['지그재그',{n:[.8,2.2,.4],m:[1.2,2.2,.42]},(p,w,h,d)=>{
      const n=5,g=(h-.05)/n;p.bar(w,.05,d,0,0,0,p.main);
      for(let i=0;i<n;i++){const s=i%2?1:-1,y=.05+i*g;p.bar(.05,g-.05,d,s*(w/2-.05),y,0,p.main).bar(w-(i%2?0:.02),.05,d,0,y+g-.05,0,p.main);if(i%3===1)p.knick(i,-s*w*.1,y,0,.28);else p.books(s>0?-w*.38:-w*.42+.12,s>0?w*.3:w*.4,y,0,d*.6,g*.72,i);}
    }],
    steel:['철제',{m:[1.2,2,.42],w:[2,2,.45],b:[1.6,1,.42]},(p,w,h,d)=>{
      p.legs(w,d,h,c.dark,'square',.05);const n=levels(h,.52);
      for(let i=0;i<n;i++){const y=.12+i*(h-.17)/(n-1);p.bar(w-.1,.05,d-.02,0,y,0,hue.oak);if(i<n-1){shelfFill(p,-w/2+.1,w/2-.1,y+.05,0,d,h/n*.8,i+1);}}
      p.stick([-w/2+.05,.15,-d/2+.03],[w/2-.05,h-.1,-d/2+.03],.03,c.dark);
    },true],
    arched:['아치형',{m:[1.1,2.2,.42],l:[1.6,2.5,.45]},(p,w,h,d)=>{
      const r=w/2-.04,y0=h-r-.04;p.bar(.07,y0,d,-w/2+.035,0,0,p.main).bar(.07,y0,d,w/2-.035,0,0,p.main).bar(w-.14,y0+r*.6,.03,0,0,-d/2+.015,p.second).arc(r,.07,0,y0,0,p.main,0,Math.PI,8,undefined,d).bar(w-.1,.06,d,0,0,0,p.main);
      const n=levels(y0,.5),g=y0/n;for(let i=0;i<=n;i++){const y=i*g;if(i)p.bar(w-.14,.045,d-.04,0,y-.045,0,p.main);if(i<n)shelfFill(p,-w/2+.1,w/2-.1,y+(i?0:.06),0,d,g*.9,i);else p.knick(3,0,y,0,.36);}
    }],
    tree:['나무 모양',{m:[1.4,2.2,.4],l:[2,2.6,.42]},(p,w,h,d)=>{
      p.bar(.16,h-.1,.14,0,.05,-d/2+.1,p.wood).bar(w*.5,.06,d,0,0,0,p.wood);
      for(let i=0;i<6;i++){const s=i%2?1:-1,y=.38+i*(h-.75)/5.4,l=w/2*(1-(i%3)*.16);p.bar(l,.05,d-.05,s*l/2,y,0,p.wood).stick([0,y-.25,-d/2+.1],[s*l*.7,y,-d/2+.1],.05,p.wood);if(i%3===2)p.knick(i+1,s*l*.55,y+.05,0,.26);else p.books(s>0?.12:-l+.05,s>0?l-.05:-.12,y+.05,0,d*.55,.3,i);}
    }],
    glassdoor:['유리문',{m:[1.3,2.2,.45],w:[2,2.2,.45]},(p,w,h,d)=>{
      carcass(p,w,h,d,p.wood,hue.ebony);const n=4,g=(h-.12)/n;for(let i=0;i<n;i++){if(i)p.bar(w-.12,.04,d-.1,0,.04+i*g,-.03,p.wood);p.books(-w/2+.1,w/2-.1,.08+i*g,-.05,d*.5,g*.75,i,1);}
      for(const s of [-1,1]){const x=s*(w/4-.01),l=w/2-.05;p.k.box([l,h-.1,.015],[x,.05,d/2-.03],hue.sky,{surface:'glass',round:0});for(const e of [-1,1])p.bar(.05,h-.1,.03,x+e*(l/2-.025),.05,d/2-.02,p.wood);p.bar(l,.05,.03,x,h*.5,d/2-.02,p.wood).ball(.025,s*.07,h*.48,d/2-.03,hue.brass,1,0);}
    },true],
    corner:['모서리',{n:[.7,1.9,.7],m:[.85,2.3,.85]},(p,w,h,d)=>{
      p.bar(.06,h,.06,-w/2+.03,0,-d/2+.03,p.wood).bar(.05,h,.05,w/2-.05,0,-d/2+.03,p.wood).bar(.05,h,.05,-w/2+.03,0,d/2-.05,p.wood);
      for(let i=0;i<5;i++){const y=.1+i*(h-.2)/4;p.bar(w,.05,d*.4,0,y,-d*.3,p.wood).bar(w*.7,.05,d*.32,-w*.15,y,d*.06,p.wood).bar(w*.4,.05,d*.28,-w*.3,y,d*.36,p.wood);if(i<4)p.knick(i*2+1,-w*.1,y+.05,-d*.1,.3);}
    }]
  }),
  ...family('cabinet','수납장','stand',{
    doors:['여닫이',{s:[.8,.9,.5],m:[1.6,.95,.55],l:[2.4,1,.6],t:[1.2,1.7,.5]},(p,w,h,d)=>{
      p.soft(w,h-.17,d-.05,0,.1,-.02,p.main).bar(w,.07,d,0,h-.07,0,p.wood);p.bar(w-.12,.1,d-.12,0,0,-.03,c.dark);const n=Math.max(2,Math.round(w/.6)),g=(w-.08)/n;
      p.row(n,g,(x,i)=>p.chip(g-.04,h-.27,.03,x,.14,d/2-.035,c.cream).chip(.035,.16,.03,x+(i%2?-1:1)*(g/2-.09),h*.5,d/2-.03,hue.brass));
    },true],
    drawers:['서랍',{s:[.6,.75,.5],m:[1.1,1,.52],w:[1.9,.9,.55],t:[.8,1.6,.5]},(p,w,h,d)=>{
      p.soft(w,h-.15,d-.04,0,.12,-.02,p.wood).legs(w-.06,d-.08,.14,c.dark);const rows=Math.round(h/.26),cols=w>1.5?2:1,g=(h-.22)/rows,q=(w-.08)/cols;
      for(let i=0;i<rows;i++)p.row(cols,q,x=>p.chip(q-.03,g-.04,.03,x,.16+i*g,d/2-.035,i%2?p.main:c.cream).chip(.22,.03,.03,x,.16+i*g+g*.45,d/2-.03,c.steelDark));
    },true],
    sliding:['미닫이',{m:[1.7,.85,.5],l:[2.6,.9,.55]},(p,w,h,d)=>{
      p.bar(w,.06,d,0,h-.06,0,p.wood).bar(w,.06,d,0,.14,0,p.wood).bar(.06,h-.2,d,-w/2+.03,.14,0,p.wood).bar(.06,h-.2,d,w/2-.03,.14,0,p.wood).legs(w-.2,d-.05,.15,p.wood,'splay').bar(w-.12,h-.26,.03,0,.2,-d/2+.05,hue.ebony);
      p.bar(w*.36,h-.26,.04,-w*.3,.2,d/2-.06,p.main).bar(w*.36,h-.26,.04,w*.3,.2,d/2-.06,p.main).books(-w*.11,w*.11,.2,0,d*.5,h*.45,1,0);
      for(const s of [-1,1])p.dial(.05,.02,s*w*.17,h*.52,d/2-.04,c.dark,8);
    },true],
    slats:['루버',{m:[1.4,.95,.5],w:[2.1,.95,.5],t:[.9,1.8,.45]},(p,w,h,d)=>{
      p.soft(w,h-.1,d-.05,0,.05,-.02,p.wood).bar(w,.05,d,0,h-.05,0,c.white).bar(w-.1,.05,d-.1,0,0,0,c.dark);const n=Math.round(h/.11);
      for(let i=0;i<n;i++)p.row(2,w/2-.02,x=>p.chip(w/2-.12,.05,.03,x,.12+i*(h-.24)/n,d/2-.035,i%2?p.wood:hue.birch,[-.35,0,0]));
      p.bar(.03,.25,.03,-.05,h*.45,d/2-.02,c.dark).bar(.03,.25,.03,.05,h*.45,d/2-.02,c.dark);
    },true],
    legsy:['북유럽풍',{s:[.9,.9,.45],m:[1.5,.95,.48],w:[2.2,.95,.48]},(p,w,h,d)=>{
      p.soft(w,h-.36,d,0,.36,0,hue.birch,.045).legs(w-.16,d-.06,.37,p.wood,'splay');const g=(w-.1)/3;
      p.row(3,g,(x,i)=>{if(i===1)for(let j=0;j<2;j++)p.chip(g-.04,(h-.48)/2-.02,.02,x,.42+j*(h-.48)/2,d/2-.003,p.main);else p.chip(g-.04,h-.5,.02,x,.42,d/2-.003,c.white);p.ball(.028,x+(i-1)*-.12*g,.36+(h-.36)*.55,d/2-.03,hue.brass,1,0);});
    },true],
    rounded:['둥근',{s:[.7,.95,.5],m:[1.3,.95,.55]},(p,w,h,d)=>{
      const r=d/2-.01;for(const s of [-1,1])p.tube(r,r,h-.15,s*(w/2-r-.01),.1,0,p.main,16);p.bar(w-r*2,h-.15,d-.02,0,.1,0,p.main).bar(w-.2,.1,d-.2,0,0,0,c.dark);
      for(const s of [-1,1])p.tube(r+.01,r+.01,.05,s*(w/2-r-.01),h-.05,0,c.cream,16);p.bar(w-r*2,.05,d,0,h-.05,0,c.cream).chip(.02,h-.25,.02,0,.14,d/2-.003,c.dark).chip(.03,.2,.03,-.06,h*.45,d/2-.02,hue.brass).chip(.03,.2,.03,.06,h*.45,d/2-.02,hue.brass);
    },true],
    apothecary:['약재',{m:[1.4,1.4,.42],w:[2,1.4,.42],t:[1.2,1.9,.42]},(p,w,h,d)=>{
      p.soft(w,h-.1,d-.04,0,.08,-.02,hue.walnut).bar(w-.1,.08,d-.1,0,0,0,c.dark).bar(w,.04,d,0,h-.04,0,c.woodDark);const nx=Math.round(w/.32),ny=Math.round((h-.2)/.27),gx=(w-.1)/nx,gy=(h-.2)/ny;
      for(let i=0;i<nx*ny;i++){const x=-w/2+.05+(i%nx+.5)*gx,y=.13+Math.floor(i/nx)*gy;p.chip(gx-.025,gy-.025,.02,x,y,d/2-.03,(i*7+p.seed)%5?c.wood:hue.oak).chip(.05,.05,.02,x,y+gy*.4,d/2-.02,hue.brass);}
    },true],
    hutch:['장식장 달린',{m:[1.3,2.1,.5],w:[1.9,2.1,.5]},(p,w,h,d)=>{
      p.soft(w,.85,d,0,.06,0,p.main).bar(w,.06,d,0,.91,0,p.wood).bar(w-.1,.06,d-.1,0,0,0,c.dark);
      for(const s of [-1,1])p.bar(.06,h-1.03,d*.6,s*(w/2-.04),.97,-d*.2,p.main).chip(w/2-.1,.68,.02,s*w/4,.14,d/2-.01,c.cream).ball(.03,s*.08,.55,d/2-.03,hue.brass,1,0);
      p.bar(w,.06,d*.65,0,h-.06,-d*.17,p.main).bar(w-.1,h-1.03,.03,0,.97,-d/2+.02,c.cream);
      for(let i=0;i<2;i++){const y=1.36+i*.36;p.bar(w-.1,.04,d*.5,0,y,-d*.22,p.wood);p.row(Math.round(w/.3),.26,(x,j)=>(i+j)%3?p.dial(.1,.02,x,y+.14,-d*.36,[c.white,hue.sky,c.cream][j%3],10):p.knick(1,x,y+.04,-d*.2,.2));}
      p.knick(1,-w*.3,.97,0,.24).knick(4,w*.25,.97,0,.26);
    }],
    open:['칸막이',{m:[1.8,.9,.45],l:[2.8,.95,.48]},(p,w,h,d)=>{
      carcass(p,w,h,d,p.wood,p.main,.08);p.bar(w-.2,.08,d-.1,0,0,0,c.dark);const n=Math.round(w/.6),g=w/n;
      p.row(n,g,(x,i)=>{if(i)p.bar(.05,h-.2,d-.05,x-g/2,.14,0,p.wood);if(i%2)p.bar(g-.14,.3,d*.7,x,.14,.02,hue.sand).chip(.14,.04,.02,x,.33,d*.37+.02,c.woodDark);else p.books(x-g/2+.06,x+g/2-.06,.14,0,d*.6,h*.55,i,1);});
    },true]
  }),
  ...family('wardrobe','옷장','stand',{
    double:['두 짝',{m:[1.2,2.3,.65],w:[1.8,2.3,.65],b:[1.1,1.7,.6]},(p,w,h,d)=>{
      p.soft(w,h-.2,d-.06,0,.1,-.02,p.wood).bar(w,.1,d,0,h-.1,0,p.wood).bar(w-.08,.1,d-.1,0,0,0,c.dark);const n=w>1.5?3:2,g=(w-.08)/n;
      p.row(n,g,(x,i)=>p.chip(g-.03,h-.32,.03,x,.16,d/2-.045,c.cream).chip(g-.16,(h-.55)*.42,.015,x,.26,d/2-.025,hue.birch).chip(g-.16,(h-.55)*.42,.015,x,.26+(h-.5)*.5,d/2-.025,hue.birch).chip(.03,.22,.03,x+(i%2?-1:1)*(g/2-.05),h*.45,d/2-.02,hue.brass));
    }],
    mirror:['거울 달린',{n:[.8,2.2,.6],m:[1.4,2.3,.65]},(p,w,h,d)=>{
      p.soft(w,h-.08,d-.05,0,.08,-.02,c.white).bar(w-.1,.08,d-.1,0,0,0,c.steelDark);const n=w>1?2:1,g=w/n;
      p.row(n,g,x=>p.bar(g-.12,h-.62,.03,x,.5,d/2-.035,p.main).chip(g-.22,h-.72,.015,x,.55,d/2-.015,0xcfe6f2).chip(g*.25,h*.5,.005,x-g*.12,.7,d/2-.007,c.white).chip(g-.12,.3,.03,x,.14,d/2-.035,p.main).chip(.2,.03,.03,x,.27,d/2-.02,c.steelDark));
    }],
    open:['오픈',{s:[1,1.8,.55],m:[1.5,2,.6],l:[2.4,2.1,.6]},(p,w,h,d)=>{
      for(const s of [-1,1])p.bar(.06,h,.06,s*(w/2-.03),0,-.1,p.wood).bar(.06,.06,d,s*(w/2-.03),0,0,p.wood);p.bar(w,.06,.06,0,h-.06,-.1,p.wood).bar(w-.1,.05,d-.05,0,.24,0,p.wood).rail(.02,w-.1,0,h-.2,-.1,c.steel);
      p.row(Math.round((w-.2)/.17),.17,(x,i)=>{const l=h*(.38+(i*3+p.seed)%4*.045);p.chip(.11,l,.34,x,h-.27-l,-.08,p.spine(i)).chip(.02,.08,.02,x,h-.28,-.1,c.steelDark);});
      p.bar(.4,.2,.34,-w*.24,.29,0,hue.sand).bar(.32,.14,.32,w*.24,.29,0,p.main).chip(.32,.05,.32,w*.24,.43,0,c.cream);
    }],
    curtain:['커튼',{m:[1.2,2.1,.6],w:[2,2.1,.6]},(p,w,h,d)=>{
      p.bar(.07,h,d,-w/2+.035,0,0,p.wood).bar(.07,h,d,w/2-.035,0,0,p.wood).bar(w,.08,d,0,h-.08,0,p.wood).bar(w-.1,.08,d,0,0,0,p.wood).bar(w-.14,h-.16,.03,0,.08,-d/2+.02,hue.ebony);
      const n=Math.round(w/.13);p.row(n,(w-.16)/n,(x,i)=>{if(i<n*.62)p.tube(.07,.085,h-.2,x,.09,d/2-.1,i%2?p.main:p.second,6);else if(i%2)p.chip(.1,h*.5,.3,x,h*.38,-.05,p.spine(i));});
    }],
    capsule:['캡슐형',{m:[1.1,2.1,.7],n:[.7,2,.62]},(p,w,h,d)=>{
      p.soft(w,h,d,0,0,0,c.white,.14).chip(w-.3,h-.45,.02,0,.25,d/2-.003,p.main).chip(.02,h-.45,.01,0,.25,d/2+.004,c.dark).lit(.24,.05,.012,0,h-.16,d/2-.002).chip(.04,.3,.02,-.09,h*.45,d/2-.002,c.steel).chip(.04,.3,.02,.09,h*.45,d/2-.002,c.steel);
    }],
    folding:['접이문',{m:[1.5,2.3,.62],l:[2.6,2.4,.65]},(p,w,h,d)=>{
      p.bar(w,h-.1,d-.12,0,.1,-.05,c.steelDark).bar(w,.1,d,0,0,0,p.wood).bar(w,.08,d,0,h-.08,0,p.wood);const n=Math.round(w/.36),g=(w-.06)/n;
      p.row(n,g,(x,i)=>p.bar(g*1.02,h-.22,.03,x,.12,d/2-.09,i%2?p.wood:hue.birch,[0,i%2?.22:-.22,0]));
    }]
  }),
  ...family('locker','사물함','stand',{
    tall:['세로 칸',{n:[.5,2.1,.5],m:[1.35,2.1,.5],w:[2.25,2.1,.5]},(p,w,h,d)=>{
      const n=Math.round(w/.45),g=w/n;p.soft(w,h-.08,d-.04,0,.08,-.02,p.main).bar(w-.06,.08,d-.08,0,0,0,c.dark);
      p.row(n,g,(x,i)=>{p.chip(g-.04,h-.18,.02,x,.12,d/2-.035,i%2?p.main:c.steel);for(let j=0;j<3;j++)p.chip(g*.45,.025,.01,x,h-.3-j*.07,d/2-.02,c.dark);p.chip(.04,.12,.03,x+g*.3,h*.5,d/2-.02,c.white);});
    }],
    grid:['여러 칸',{s:[.9,.95,.45],m:[1.35,1.8,.48],w:[2.2,1.35,.48]},(p,w,h,d)=>{
      const nx=Math.round(w/.44),ny=Math.round((h-.1)/.43),gx=w/nx,gy=(h-.1)/ny;p.soft(w,h-.06,d-.04,0,.06,-.02,c.steelDark).bar(w-.06,.06,d-.08,0,0,0,c.dark);
      for(let i=0;i<nx*ny;i++){const x=-w/2+(i%nx+.5)*gx,y=.08+Math.floor(i/nx)*gy;p.chip(gx-.04,gy-.04,.02,x,y,d/2-.035,[p.main,c.white,p.second][(i*2+p.seed)%3]).chip(.06,.06,.02,x+gx*.28,y+gy*.42,d/2-.02,c.dark);}
    },true],
    smart:['스마트',{m:[1.6,2,.55],w:[2.6,2,.55]},(p,w,h,d)=>{
      p.soft(w,h,d-.03,0,0,-.015,c.white,.05).bar(.42,h-.2,.02,0,.1,d/2-.02,c.dark).screen(.32,.4,0,h*.66,d/2-.004,'line').lit(.2,.04,.01,0,h*.42,d/2-.007);
      for(const s of [-1,1]){const l=(w-.5)/2,x0=s*(.25+l/2),n=Math.max(1,Math.round(l/.5)),g=l/n;p.row(n,g,(x,i)=>{let y=.1;for(let j=0;y<h-.2;j++){const t=[.28,.42,.6][(i+j+(s>0?1:0))%3],k=Math.min(t,h-.1-y);p.chip(g-.04,k-.03,.02,x0+x,y,d/2-.025,j%2?p.main:hue.sky).lit(.05,.02,.01,x0+x+g*.3,y+k*.5,d/2-.008,(i+j)%3?c.leafLight:c.coral);y+=k;}});}
    }],
    school:['교실',{m:[1.8,1,.45],l:[2.8,1.4,.45]},(p,w,h,d)=>{
      const nx=Math.round(w/.46),ny=Math.round(h/.48),gx=(w-.04)/nx,gy=(h-.08)/ny;p.bar(w,h,.04,0,0,-d/2+.02,c.woodDark).bar(w,.05,d,0,h-.05,0,p.wood).bar(w,.05,d,0,0,0,p.wood);
      for(let i=0;i<=nx;i++)p.bar(.04,h-.1,d-.02,-w/2+.02+i*gx,.05,0,p.wood);for(let j=1;j<ny;j++)p.bar(w-.05,.04,d-.03,0,.03+j*gy,0,p.wood);
      for(let i=0;i<nx*ny;i++){const x=-w/2+.02+(i%nx+.5)*gx,y=.06+Math.floor(i/nx)*gy;if((i*5+p.seed)%3===0)p.tube(.13,.15,.26,x,y,0,p.spine(i),8).chip(.12,.1,.05,x,y+.05,.14,c.cream);else p.books(x-gx/2+.04,x+gx/2-.06,y,0,d*.55,gy*.6,i);}
    },true]
  }),
  ...family('filing','서류함','stand',{
    upright:['세로형',{b:[.5,.8,.6],m:[.5,1.4,.62],w:[1.05,1.4,.62]},(p,w,h,d)=>{
      const n=Math.round(h/.37),g=(h-.08)/n,cols=w>.8?2:1,q=w/cols;p.soft(w,h,d-.03,0,0,-.015,c.steel);
      for(let i=0;i<n;i++)p.row(cols,q,x=>p.chip(q-.06,g-.04,.025,x,.05+i*g,d/2-.03,hue.grey).chip(.16,.07,.01,x,.05+i*g+g*.62,d/2-.003,c.cream).chip(.18,.03,.02,x,.05+i*g+g*.35,d/2-.003,c.dark));
    },true],
    lateral:['가로형',{b:[1.2,.7,.5],m:[1.2,1.1,.5],l:[1.2,1.75,.5]},(p,w,h,d)=>{
      const n=Math.round(h/.37),g=(h-.1)/n;p.soft(w,h,d-.03,0,0,-.015,p.main);for(let i=0;i<n;i++)p.chip(w-.08,g-.04,.02,0,.07+i*g,d/2-.028,c.white).chip(w*.5,.03,.015,0,.07+i*g+g*.7,d/2-.003,c.steelDark);
    },true],
    folders:['=서류 파일꽂이',{s:[.7,.9,.4],m:[1.1,1.3,.42]},(p,w,h,d)=>{
      carcass(p,w,h,d,c.white,hue.sand);const n=Math.round(h/.42),g=(h-.06)/n;
      for(let i=0;i<n;i++){if(i)p.bar(w-.1,.04,d-.04,0,.02+i*g,0,c.white);const m=Math.floor((w-.2)/.13);p.row(m,(w-.16)/m,(x,j)=>{const hex=[p.main,p.second,c.cream][(j>>1)%3];p.chip(.1,g-.12,d*.75,x,.06+i*g,.02,hex).chip(.05,.12,.008,x,.06+i*g+g*.35,d*.4+.02,c.white);});}
    },true],
    rolling:['이동식',{s:[.5,.7,.55],w:[.9,.7,.55]},(p,w,h,d)=>{
      p.soft(w,h-.18,d-.04,0,.1,-.02,p.main,.06).soft(w,.08,d,0,h-.08,0,p.second,.03);for(const x of [-1,1])for(const z of [-1,1])p.tube(.05,.05,.09,x*(w/2-.08),0,z*(d/2-.1),c.dark,8);
      for(let i=0;i<3;i++)p.chip(w-.07,i?.15:.18,.02,0,.12+i*.16+(i?.03:0),d/2-.035,c.white).chip(w-.2,.02,.02,0,.26+i*.16,d/2-.02,c.steelDark);
    }]
  }),
  ...family('shoerack','신발장','stand',{
    open:['오픈',{s:[.8,.6,.36],m:[1.2,.9,.38],l:[1.8,1.3,.38]},(p,w,h,d)=>{
      const n=Math.round(h/.3),g=(h-.05)/n;for(const s of [-1,1])p.bar(.05,h,d,s*(w/2-.025),0,0,p.wood);
      for(let i=0;i<=n;i++){p.bar(w-.1,.04,d-.02,0,i===n?h-.04:.04+i*g,0,p.wood);if(i<n)p.row(Math.floor(w/.42),.42,(x,j)=>{for(const s of [-1,1])p.chip(.11,.09,.26,x+s*.07,.08+i*g,.01,p.spine(i*3+j)).chip(.1,.07,.12,x+s*.07,.17+i*g,-.05,p.spine(i*3+j));});}
    },true],
    tilting:['틸트형',{m:[.8,1.2,.3],t:[.8,1.75,.3],w:[1.6,1.2,.3]},(p,w,h,d)=>{
      p.bar(w,h-.04,d-.07,0,0,-.03,c.white).bar(w,.04,d,0,h-.04,0,p.wood);const n=Math.round(h/.4),g=(h-.08)/n,m=w>1?2:1,q=w/m;for(let i=0;i<n;i++)p.row(m,q,x=>p.bar(q-.05,g-.04,.03,x,.04+i*g,d/2-.055,p.main,[.08,0,0]).chip(.18,.03,.025,x,.04+i*g+g*.75,d/2-.03,c.dark));
    },true],
    bench:['벤치형',{m:[1.1,.55,.42],w:[1.7,.55,.42]},(p,w,h,d)=>{
      p.soft(w,.12,d,0,h-.12,0,p.main,.05).legs(w-.02,d-.02,h-.12,p.wood).bar(w-.1,.04,d-.06,0,.1,0,p.wood);p.row(Math.floor(w/.45),.44,(x,j)=>{for(const s of [-1,1])p.chip(.11,.1,.28,x+s*.075,.14,0,p.spine(j)).chip(.1,.08,.12,x+s*.075,.24,-.07,p.spine(j));});
    }]
  }),
  ...family('showcase','진열장','stand',{
    tower:['유리 타워',{n:[.55,1.9,.5],m:[.8,2.2,.55]},(p,w,h,d)=>{
      p.soft(w,.32,d,0,0,0,c.dark).bar(w,.1,d,0,h-.1,0,c.dark).k.box([w-.06,h-.42,d-.06],[0,.32,0],hue.sky,{surface:'glass',round:0});
      p.legs(w-.03,d-.03,h-.1,c.steelDark,'square',.03).lit(w-.2,.02,.05,0,h-.12,0,c.warm);const g=(h-.42)/3;for(let i=0;i<3;i++){const y=.33+i*g;if(i)p.bar(w-.08,.025,d-.08,0,y-.02,0,hue.sky);if((i+p.seed)%3===0)p.tube(.03,.1,.12,0,y,0,c.woodDark,8).gem(.14,0,y+.26,0,p.main);else p.knick(i*2+1,0,y,0,.32);}
    }],
    counter:['카운터형',{m:[1.4,1,.6],l:[2.4,1,.6]},(p,w,h,d)=>{
      p.soft(w,.45,d,0,0,0,p.wood).k.box([w-.04,h-.5,d-.04],[0,.45,0],hue.sky,{surface:'glass',round:0});p.bar(w,.05,d,0,h-.05,0,c.white).lit(w-.1,.02,.04,0,h-.07,-d*.3,c.warm).bar(w-.1,.03,d*.55,0,.7,-d*.12,c.white);
      p.row(Math.round(w/.34),.33,(x,i)=>p.knick(i,x,.46,.1,.2).gem(.07,x,.81,-.05,p.spine(i)));
    },true],
    domes:['유리돔',{s:[.7,1.3,.5],m:[1.5,1.35,.5]},(p,w,h,d)=>{
      p.soft(w,.8,d,0,0,0,p.main).bar(w+0,.05,d,0,.8,0,hue.brass);const n=Math.round(w/.6);p.row(n,w/n*.96,(x,i)=>{p.tube(.2,.2,.05,x,.85,0,c.woodDark,12).k.tube(.17,.17,h-1.02,[x,.9,0],hue.sky,{surface:'glass',sides:8}).tube(.02,.17,.1,[x,h-.12,0],hue.sky,{surface:'glass',sides:8});p.tube(.012,.012,.2,x,.9,0,c.leafDark,4).ball(.08,x,1.13,0,[c.coral,c.amber,c.lilac][i%3],1,0);});
    }],
    wall:['벽면',{m:[1.8,2.2,.35],l:[2.8,2.4,.38]},(p,w,h,d)=>{
      carcass(p,w,h,d,c.dark,p.main);const n=Math.round(w/.6),g=w/n,rows=4,q=(h-.12)/rows;for(let i=1;i<n;i++)p.bar(.04,h-.12,d-.06,-w/2+i*g,.06,0,c.dark);
      for(let j=0;j<rows;j++){if(j)p.bar(w-.12,.04,d-.06,0,.04+j*q,0,c.dark);p.lit(w-.2,.015,.03,0,.03+(j+1)*q-.02,-d*.35,c.warm);p.row(n,g,(x,i)=>p.knick(i*2+j,x,.08+j*q,0,.27));}
    }]
  }),
  ...family('dresser','화장대','stand',{
    oval:['타원 거울',{m:[1.1,1.7,.5],w:[1.5,1.8,.5]},(p,w,h,d)=>{
      p.soft(w,.2,d,0,.72,0,p.main).legs(w-.05,d-.05,.73,p.wood,'splay');p.dial(.36,.05,0,h-.37,-d/2+.01,hue.brass,20).dial(.31,.02,0,h-.37,-d/2+.06,0xcfe6f2,20).bar(.08,.4,.05,0,.9,-d/2+.04,p.wood);
      p.chip(w/2-.08,.13,.02,-w/4,.755,d/2-.003,c.cream).chip(w/2-.08,.13,.02,w/4,.755,d/2-.003,c.cream);p.knick(1,-w*.32,.92,.05,.2).tube(.04,.05,.13,w*.3,.92,.05,hue.rose,8).tube(.03,.03,.18,w*.38,.92,-.05,c.lilac,6);
    }],
    bulbs:['전구 거울',{m:[1.3,1.9,.52],w:[1.9,1.9,.55]},(p,w,h,d)=>{
      for(const s of [-1,1]){p.soft(.36,.82,d,s*(w/2-.18),0,0,c.white);for(let i=0;i<3;i++)p.chip(.3,.22,.02,s*(w/2-.18),.05+i*.25,d/2-.003,p.main).chip(.1,.025,.02,s*(w/2-.18),.17+i*.25,d/2-.01,hue.brass);}
      p.bar(w,.07,d,0,.82,0,c.white).bar(w*.8,h-.92,.06,0,.92,-d/2+.04,c.white).chip(w*.8-.24,h-1.16,.01,0,1.04,-d/2+.075,0xcfe6f2);
      for(let i=0;i<4;i++)for(const s of [-1,1])p.ball(.045,s*(w*.4-.06),1.02+i*(h-1.15)/3,-d/2+.09,c.warm,1,0,'glow');p.tube(.05,.06,.12,-w*.2,.89,.08,p.main,8).tube(.03,.03,.16,-w*.1,.89,.1,hue.rose,6).chip(.24,.1,.16,w*.22,.89,.05,c.lilac);
    }],
    triple:['삼면 거울',{m:[1.4,1.7,.5]},(p,w,h,d)=>{
      p.soft(w,.3,d,0,.6,0,p.wood).legs(w-.06,d-.06,.6,p.wood,'round',.08);p.row(3,w/3,x=>p.chip(w/3-.05,.2,.02,x,.65,d/2-.003,hue.birch).ball(.028,x,.75,d/2-.03,hue.brass,1,0));
      p.bar(w*.4,h-.95,.05,0,.93,-d/2+.05,p.wood).chip(w*.4-.08,h-1.05,.01,0,.98,-d/2+.08,0xcfe6f2);for(const s of [-1,1])p.at(s*w*.32,0,-d/2+.11,-s*.45,()=>p.bar(w*.24,h-1.05,.05,0,.93,0,p.wood).chip(w*.24-.07,h-1.14,.01,0,.98,.03,0xcfe6f2));
      p.tube(.05,.06,.12,-.25,.9,.1,hue.rose,8).tube(.03,.04,.16,.3,.9,.08,hue.sky,6);
    }]
  }),
  ...family('hatstand','옷걸이','floor',{
    pole:['기둥형',{m:[.6,2,.6],b:[.55,1.6,.55]},(p,w,h,d)=>{
      p.tube(.22,w/2-.02,.06,0,0,0,p.wood,12).tube(.035,.04,h-.1,0,.05,0,p.wood,8).ball(.05,0,h-.05,0,p.wood,1,0);for(let i=0;i<6;i++){const a=i*Math.PI/3,y=h-.2-(i%2)*.2;p.stick([0,y-.08,0],[Math.sin(a)*(w/2-.06),y+.05,Math.cos(a)*(d/2-.06)],.03,p.wood);}
      p.tube(.05,.16,.3,.0,h-.68,.12,p.main,8).tube(.14,.16,.04,-.12,h-.12,0,hue.sand,10).tube(.08,.09,.1,-.12,h-.09,0,hue.sand,10);
    }],
    tripod:['삼각',{m:[.8,1.9,.8]},(p,_w,h)=>{
      for(let i=0;i<3;i++){const a=i*2.094+.5;p.stick([Math.sin(a)*.36,.02,Math.cos(a)*.36],[-Math.sin(a)*.22,h-.05,-Math.cos(a)*.22],.045,p.pick([p.wood,c.white,p.main],i));}
      p.at(.05,h-.75,.12,.4,()=>p.bar(.3,.5,.1,0,0,0,p.main).bar(.08,.36,.08,-.18,.1,0,p.main,[0,0,-.2]).bar(.08,.36,.08,.18,.1,0,p.main,[0,0,.2]));
    }],
    rail:['행거형',{s:[.9,1.5,.5],m:[1.3,1.6,.5]},(p,w,h,d)=>{
      for(const s of [-1,1])p.bar(.045,h-.06,.045,s*(w/2-.05),.06,0,c.steelDark).bar(.05,.05,d,s*(w/2-.05),.04,0,c.steelDark).ball(.04,s*(w/2-.05),.04,d/2-.05,c.dark,1,0);p.rail(.022,w-.06,0,h-.04,0,c.steelDark).bar(w-.12,.03,d*.7,0,.12,0,p.wood);
      p.row(Math.floor((w-.25)/.16),.16,(x,i)=>{const l=.55+(i*5+p.seed)%4*.09;p.chip(.09,l,.36,x,h-.13-l,0,p.spine(i)).stick([x,h-.13,0],[x,h-.05,0],.015,c.steel);});p.bar(.3,.16,.24,-w*.2,.15,0,hue.sand);
    }],
    cactus:['선인장 모양',{m:[.7,1.8,.5]},(p,w,h,d)=>{
      p.tube(.2,d/2-.02,.08,0,0,0,p.wood,12).tube(.07,.08,h-.16,0,.07,0,c.leaf,10).ball(.075,0,h-.09,0,c.leaf,1,0);for(const [s,y] of [[-1,.8],[1,1.1]])p.bar(.24,.09,.09,s*.16,y,0,c.leaf).tube(.045,.045,.35,s*(w/2-.07),y,0,c.leaf,8).ball(.045,s*(w/2-.07),y+.36,0,c.leaf,1,0);p.ball(.06,.04,h-.04-.05,.05,c.coral,1,0);
    }]
  }),
  ...family('crate','상자','floor',{
    single:['=나무 상자',{s:[.5,.4,.4],m:[.8,.6,.6],l:[1.1,.9,.8]},(p,w,h,d)=>{
      p.bar(w-.04,h-.02,d-.04,0,0,0,c.woodDark);for(let i=0;i<4;i++){const y=.02+i*(h-.02)/4,t=(h-.02)/4-.03;p.bar(w,t,.03,0,y,d/2-.015,p.wood).bar(.03,t,d,w/2-.015,y,0,p.wood);}
      p.bar(w,.03,d,0,h-.03,0,p.wood);for(const s of [-1,1])p.chip(.07,h,.02,s*(w/2-.05),0,d/2-.004-.006,hue.oak);
    },true],
    stack:['쌓은 종이',{m:[1,1.1,.8],l:[1.3,1.5,.8]},(p,w,h,d)=>{
      const box=(a:number,b:number,e:number,x:number,y:number,z:number,turn:number,hex=0xd9a873)=>p.at(x,y,z,turn,()=>p.bar(a,b,e,0,0,0,hex).chip(.09,b*.35,.01,0,b*.65,e/2+.004,c.cream).chip(.09,.008,e,0,b,0,c.cream));
      box(w*.5,h*.38,d*.62,-w*.2,0,-.06,.1);box(w*.38,h*.3,d*.5,w*.24,0,.06,-.15,0xc98f5c);box(w*.42,h*.32,d*.5,-w*.14,h*.38,-.05,-.12);box(w*.26,h*.22,d*.36,-w*.12,h*.7,-.04,.3,0xe5bd8c);
    }],
    milk:['=우유 상자',{m:[.9,.75,.45]},(p,w,h,d)=>{
      for(const [x,y,hex] of [[-w/4,0,p.main],[w/4,0,p.second],[-.02,h/2,c.amber]] as const){p.bar(w/2-.04,h/2-.02,d-.02,x,y,0,hex);for(let i=0;i<3;i++)p.chip(w/2-.14,.05,.01,x,y+.07+i*.09,d/2-.005,c.dark);}
      p.tube(.05,.05,.0+.01,-.02,h-.02,0,c.dark,6);
    }],
    treasure:['=보물상자',{s:[.8,.6,.5],m:[1.2,.85,.7]},(p,w,h,d)=>{
      p.soft(w,h*.55,d,0,0,0,c.wood,.03).k.tube(d*.48,d*.48,w-.02,[0,h*.55-(w-.02)/2,0],c.woodDark,{rotate:[0,0,Math.PI/2],sides:12});for(const x of [-.35,.35])p.bar(.08,h*.57,d+0,x*w,0,.0,hue.brass).k.tube(d*.495,d*.495,.08,[x*w,h*.55-.04,0],hue.brass,{rotate:[0,0,Math.PI/2],sides:12,outline:false});
      p.bar(.14,.18,.03,0,h*.42,d/2-.015,c.amber);
    }],
    basket:['=라탄 바구니',{s:[.45,.45,.45],m:[.7,.7,.7]},(p,w,h)=>{
      const r=w/2-.02;p.tube(r,r*.78,h-.04,0,0,0,hue.sand,14).tube(r-.04,r-.04,.02,0,h-.035,0,c.woodDark,12);for(let i=1;i<4;i++)p.tube(r*(.8+i*.055)+.012,r*(.78+i*.055)+.012,.03,0,h*i/4.4,0,hue.oak,14);p.ball(r*.45,-.06,h-.06,.02,p.main,.4,1).ball(r*.35,.12,h-.06,-.06,c.cream,.4,1);
    }],
    trunk:['=쌓아 둔 여행가방',{m:[.9,1.1,.55],l:[1.1,1.5,.6]},(p,w,h,d)=>{
      let y=0;for(let i=0;i<3;i++){const a=w*(1-i*.16),b=h/3-.01,e=d*(1-i*.12);p.soft(a,b,e,(i%2?.04:-.02)*(i?1:0),y,0,[p.main,c.wood,p.second][i],.05);for(const s of [-1,1])p.chip(.05,b,.012,s*a*.28,y,e/2-.004-.002,c.woodDark);p.chip(.16,.04,.012,0,y+b*.6,e/2-.006,hue.brass);y+=h/3;}
    }]
  }),
  ...family('barrel','통','floor',{
    wood:['=오크통',{s:[.6,.75,.6],m:[.8,1,.8]},(p,w,h)=>{
      const r=w/2-.02;p.tube(r,r*.84,h/2,0,0,0,p.wood,14).tube(r*.84,r,h/2,0,h/2,0,p.wood,14);for(const y of [.12,.4,.6,.85])p.tube(r*(1.02-Math.abs(y-.5)*.33),r*(1.02-Math.abs(y-.5)*.33),.05,0,h*y-.02,0,c.steelDark,14);p.tube(r*.7,r*.7,.012,0,h-.008,0,c.woodDark,12);
    }],
    drum:['=드럼통',{m:[.7,.95,.7],two:[1.4,.95,.75]},(p,w,h)=>{
      const one=(x:number,hex:number)=>{const r=.33;p.tube(r,r,h-.02,x,0,0,hex,16,'metal');for(const y of [.3,.62])p.tube(r+.015,r+.015,.04,x,h*y,0,c.steelDark,16);p.tube(r-.05,r-.05,.012,x,h-.012,0,p.glow,12,'glow');};
      if(w>1){one(-.35,p.main);one(.34,p.second);}else one(0,p.main);
    }],
    bin:['=분리수거함',{two:[.9,.95,.5],three:[1.35,.95,.5]},(p,w,h,d)=>{
      const n=Math.round(w/.45);p.row(n,.45,(x,i)=>{const hex=[hue.sky,c.leaf,c.amber,c.coral][(i+p.seed)%4];p.bar(.4,h-.16,d-.04,x,0,0,c.white).soft(.42,.16,d,x,h-.16,0,hex,.04).chip(.24,.06,.01,x,h-.12,d/2-.003-.002,c.dark).chip(.16,.16,.01,x,h*.4,d/2-.014,hex);});
    }],
    pedal:['=페달 휴지통',{s:[.42,.6,.45],m:[.5,.85,.52]},(p,w,h)=>{
      const r=w/2-.015;p.tube(r,r*.92,h*.78,0,.02,0,p.main,14).tube(r*.6,r,h*.14,0,h*.8,0,c.steel,14).tube(r*.94,r*.94,.03,0,0,0,c.dark,14).bar(.14,.03,.1,0,.03,r-.02,c.steelDark);
    }],
    umbrella:['=우산꽂이',{m:[.45,1.1,.45]},(p,w,h)=>{
      p.tube(w/2-.02,w/2-.05,.55,0,0,0,p.main,12).tube(w/2-.05,w/2-.05,.02,0,.54,0,c.dark,10);for(const [x,z,hex] of [[-.07,.03,c.coral],[.07,-.03,c.amber],[.0,.08,hue.navy]])p.tube(.012,.07,.4,x,.45,z,hex,6).tube(.014,.014,.2,x,.84,z,c.woodDark,5).bar(.08,.03,.03,x+.02,h-.08,z,c.woodDark);
    }]
  }),
  ...family('magazine','잡지꽂이','stand',{
    sloped:['경사진',{s:[.7,1.3,.4],m:[1.1,1.7,.45],w:[1.9,1.4,.45]},(p,w,h,d)=>{
      for(const s of [-1,1])p.bar(.05,h,d*.45,s*(w/2-.025),0,-d*.27,p.wood).bar(.05,.12,d,s*(w/2-.025),0,0,p.wood);const n=Math.round(h/.42);
      for(let i=0;i<n;i++){const y=.12+i*(h-.2)/n,z=d*.24-i*d*.5/n;p.bar(w-.1,.34,.03,0,y,z,p.wood,[-.3,0,0]).bar(w-.1,.05,.06,0,y,z+.08,p.wood);p.row(Math.floor((w-.1)/.3),.3,(x,j)=>p.chip(.24,.32,.015,x,y+.04,z+.035,p.spine(i*3+j),[-.3,0,0]).chip(.18,.05,.01,x,y+.27,z+.01,c.white,[-.3,0,0]));}
    }],
    spinner:['회전',{m:[.7,1.7,.7]},(p,w,h)=>{
      p.tube(.14,w/2-.06,.08,0,0,0,c.steelDark,12).tube(.03,.03,h-.1,0,.06,0,c.steel,6);for(let i=0;i<3;i++)for(let j=0;j<4;j++)p.at(0,.25+i*.48,0,j*Math.PI/2+.785*0,()=>p.bar(.34,.03,.12,0,0,.24,c.steelDark).bar(.24,.36,.03,0,.03,.24,p.spine(i*4+j),[-.12,0,0]));p.tube(.12,.12,.05,0,h-.05,0,p.main,10);
    }],
    wire:['철망',{m:[.9,1.5,.35]},(p,w,h,d)=>{
      for(const s of [-1,1])p.bar(.03,h,.03,s*(w/2-.02),0,-d/2+.03,c.dark).bar(.03,.03,d,s*(w/2-.02),0,0,c.dark);for(let i=0;i<4;i++){const y=.15+i*.34;p.bar(w,.025,.025,0,y,.05,c.dark).bar(w,.025,.025,0,y+.12,.08,c.dark).bar(w,.02,d*.5,0,y-.02,-.06,c.dark);p.row(3,.28,(x,j)=>p.chip(.23,.3,.03,x,y,-.02,p.spine(i*3+j),[-.15,0,0]));}
    }]
  })
];
