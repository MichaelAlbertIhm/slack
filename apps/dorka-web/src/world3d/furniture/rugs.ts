import {c,family,hue,pairs,type Design,type Pen} from './pen.ts';

// Rugs lie flat, so everything here is a decal: no thickness and no outline. Discs get few sides, because a rug is mostly
// hidden by what stands on it, and a disc of four or six sides also gives diamonds and hexagons.
const lay=(p:Pen,w:number,d:number,x:number,z:number,hex:number,level:number)=>{p.k.decal(w,d,x,z,hex,level);};
const ring=(p:Pen,inner:number,outer:number,x:number,z:number,hex:number,level:number,sides=24)=>{p.k.disc(inner,outer,x,z,hex,level,'matte',sides);};
type Area=(p:Pen,w:number,d:number,tone:number,level:number,inset:number)=>void;
/** `inside` is the largest box that patterns may fill without leaving the rug. */
type Shape=readonly [string,{area:Area;inside:(w:number,d:number)=>readonly [number,number];sizes:Design[1]}];
const box:Area=(p,w,d,tone,level,inset)=>lay(p,w-inset*2,d-inset*2,0,0,tone,level);
const polygon=(sides:number):Area=>(p,w,_d,tone,level,inset)=>ring(p,0,w/2-inset,0,0,tone,level,sides);
const shapes:Record<string,Shape>={
  rect:['네모',{area:box,inside:(w,d)=>[w-.5,d-.5],sizes:{s:[2,.02,1.4],m:[3,.02,2],l:[4.2,.02,3]}}],
  runner:['긴',{area:box,inside:(w,d)=>[w-.36,d-.36],sizes:{m:[3,.02,1.2],l:[4.4,.02,1.3]}}],
  round:['둥근',{area:polygon(24),inside:w=>[w*.62,w*.62],sizes:{s:[1.6,.02,1.6],m:[2.4,.02,2.4],l:[3.4,.02,3.4]}}],
  hexagon:['육각',{area:polygon(6),inside:w=>[w*.6,w*.6],sizes:{m:[2.4,.02,2.4],l:[3.4,.02,3.4]}}]
};
/** Draws on a ground of colour `ground`. */
type Pattern=readonly [string,(p:Pen,w:number,d:number,ground:number)=>void];
const bright=(ground:number)=>ground===c.cream||ground===hue.sand?c.woodDark:c.cream;
const strong=(p:Pen,ground:number)=>p.second===ground||p.second===c.cream||p.second===c.white?bright(ground):p.second;
const patterns:Record<string,Pattern>={
  border:['테두리',()=>{}],
  stripes:['줄무늬',(p,w,d)=>{const n=Math.round(w/.36);for(let i=0;i<n;i++)lay(p,w/n*.52,d,-w/2+w/n*(i+.5),0,p.spine(i),3);}],
  checks:['체크',(p,w,d,ground)=>{const n=Math.round(w/.42),m=Math.max(2,Math.round(d/.42));for(let i=0;i<n;i++)for(let j=0;j<m;j++)if((i+j)%2)lay(p,w/n,d/m,-w/2+w/n*(i+.5),-d/2+d/m*(j+.5),strong(p,ground),3);}],
  dots:['물방울',(p,w,d)=>{const step=w*d>6?.72:.55,n=Math.round(w/step),m=Math.max(1,Math.round(d/step));for(let i=0;i<n;i++)for(let j=0;j<m;j++)ring(p,0,.13,-w/2+w/n*(i+.5),-d/2+d/m*(j+.5),p.spine(i+j*2),3,n*m>12?6:8);}],
  diamonds:['사각 무늬',(p,w,d,ground)=>{const n=Math.max(1,Math.round(w/d)),r=Math.min(d/2,w/n/2);for(let i=0;i<n;i++){const x=-w/2+w/n*(i+.5);ring(p,0,r,x,0,strong(p,ground),3,4);ring(p,r*.45,r*.68,x,0,ground,4,4);}}],
  target:['동심원',(p,w,d,ground)=>{const n=Math.max(1,Math.round(w/d)),r=Math.min(d/2,w/n/2);for(let i=0;i<n;i++){const x=-w/2+w/n*(i+.5);ring(p,r*.78,r,x,0,strong(p,ground),3,n>2?10:16);ring(p,r*.36,r*.58,x,0,bright(ground),3,n>2?8:12);ring(p,0,r*.18,x,0,strong(p,ground),3,6);}}]
};
const plain=pairs(patterns,shapes,(pattern,shape,name):Design=>[name,shape.sizes,(p,w,_h,d)=>{
  const tone=p.pick([c.cream,hue.sand,hue.navy,c.woodDark,c.steel],p.seed);
  shape.area(p,w,d,p.main,1,0);shape.area(p,w,d,pattern===patterns.border[1]?c.cream:tone,2,.1);
  if(pattern===patterns.border[1]){shape.area(p,w,d,p.second,3,.2);shape.area(p,w,d,p.main,4,.3);}
  else pattern(p,...shape.inside(w,d),tone);
}]);
const petals=(p:Pen,count:number,reach:number,r:number,hex:number,level:number)=>{for(let i=0;i<count;i++){const a=i*Math.PI*2/count;ring(p,0,r,Math.sin(a)*reach,Math.cos(a)*reach,hex,level,10);}};

export const rugs=family('rug','러그','rug',{...plain,
  flower:['=꽃 러그',{s:[1.7,.02,1.7],m:[2.6,.02,2.6]},(p,w)=>{petals(p,6,w*.29,w*.2,p.main,1);ring(p,0,w*.3,0,0,p.main,2,12);ring(p,0,w*.15,0,0,c.amber,3,12);}],
  cloud:['=구름 러그',{m:[2.6,.02,1.5],s:[1.8,.02,1.04]},(p,w)=>{for(const [x,z,r] of [[-.32,.06,.17],[-.1,-.07,.2],[.13,-.03,.21],[.33,.07,.16],[0,.1,.18]]){ring(p,0,r*w,x*w,z*w,hue.sky,1,14);ring(p,0,(r-.025)*w,x*w,z*w,0xdde7f0,2,14);}}],
  bear:['=곰 얼굴 러그',{m:[2.2,.02,2.2],s:[1.5,.02,1.5]},(p,w)=>{for(const s of [-1,1]){ring(p,0,w*.14,s*w*.32,-w*.32,c.wood,1,12);ring(p,0,w*.075,s*w*.32,-w*.32,c.cream,2,8);}ring(p,0,w*.42,0,w*.06,c.wood,2,20);ring(p,0,w*.17,0,w*.18,c.cream,3,14);ring(p,0,w*.055,0,w*.12,c.dark,4,8);for(const s of [-1,1])ring(p,0,w*.04,s*w*.17,-w*.04,c.dark,3,8);}],
  cat:['=고양이 발 러그',{m:[2.2,.02,2.2],s:[1.5,.02,1.5]},(p,w)=>{ring(p,0,w*.49,0,0,p.main,1,22);ring(p,0,w*.19,0,w*.14,c.cream,2,14);for(const [x,z] of [[-.28,-.02],[-.11,-.2],[.11,-.2],[.28,-.02]])ring(p,0,w*.085,x*w,z*w,c.cream,2,9);}],
  melon:['=수박 러그',{m:[2.4,.02,2.4],s:[1.6,.02,1.6]},(p,w)=>{ring(p,0,w*.49,0,0,c.leafDark,1);ring(p,0,w*.43,0,0,c.cream,2,20);ring(p,0,w*.39,0,0,c.coral,3,20);for(let i=0;i<7;i++){const a=i*.898;ring(p,0,w*.022,Math.sin(a)*w*.24,Math.cos(a)*w*.24,c.dark,4,4);}}],
  donut:['=도넛 러그',{m:[2.4,.02,2.4],s:[1.6,.02,1.6]},(p,w)=>{ring(p,w*.14,w*.49,0,0,c.wood,1);ring(p,w*.18,w*.43,0,0,hue.rose,2,18);for(let i=0;i<11;i++){const a=i*.571,r=w*(i%2?.36:.26);lay(p,w*(i%3?.05:.02),w*(i%3?.02:.05),Math.sin(a)*r,Math.cos(a)*r,p.spine(i),3);}}],
  planet:['=행성 러그',{m:[2.6,.02,2.6]},(p,w)=>{ring(p,0,w*.49,0,0,hue.navy,1);ring(p,0,w*.2,0,0,c.amber,3,16);for(const r of [.27,.36,.44])ring(p,w*(r-.004),w*(r+.004),0,0,c.steel,2,16);for(const [a,r,s,hex] of [[.6,.27,.035,c.coral],[2.6,.36,.055,hue.sky],[4.6,.44,.04,c.lilac]])ring(p,0,w*s,Math.sin(a)*r*w,Math.cos(a)*r*w,hex,3,8);}],
  compass:['=나침반 러그',{m:[2.6,.02,2.6],l:[3.5,.02,3.5]},(p,w)=>{ring(p,0,w*.49,0,0,p.main,1);ring(p,w*.4,w*.43,0,0,c.cream,2);for(let i=0;i<4;i++){const a=i*Math.PI/2;ring(p,0,w*.05,Math.sin(a)*w*.31,Math.cos(a)*w*.31,c.amber,3,4);}ring(p,0,w*.3,0,0,c.cream,2,4);ring(p,0,w*.13,0,0,p.second,3,8);}],
  hopscotch:['=땅따먹기 러그',{m:[3.4,.02,1.4]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.steel,1);[[0],[0],[-1,1],[0],[-1,1],[0]].forEach((row,i)=>row.forEach((z,j)=>{const x=-w/2+.35+i*.53;lay(p,.48,.5,x,z*.28,p.spine(i+j),2);lay(p,.36,.38,x,z*.28,c.cream,3);}));}],
  road:['=도로 놀이 러그',{m:[3,.02,2],l:[4.2,.02,2.8]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.leaf,1);lay(p,w-.2,.4,0,d*.22,c.steelDark,2);lay(p,.4,d-.2,-w*.2,0,c.steelDark,2);for(let i=0;i<6;i++)lay(p,.18,.04,-w*.4+i*w*.16,d*.22,c.white,3);for(let i=0;i<3;i++)lay(p,.04,.16,-w*.2,-d*.38+i*d*.2,c.white,3);lay(p,w*.18,d*.24,w*.2,-d*.22,c.coral,2);lay(p,w*.12,d*.14,w*.2,-d*.22,c.amber,3);ring(p,0,d*.13,w*.4,-d*.24,hue.sky,2,12);}],
  piano:['=건반 러그',{m:[3.4,.02,1.3]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.dark,1);for(let i=0;i<8;i++)lay(p,w/8-.05,d-.12,-w/2+w/8*(i+.5),0,c.white,2);for(const i of [1,2,4,5,6])lay(p,w/8*.5,d*.54,-w/2+w/8*i,-d*.2,c.dark,3);}],
  board:['=체스판 러그',{m:[2.4,.02,2.4]},(p,w)=>{lay(p,w,w,0,0,c.woodDark,1);lay(p,w-.16,w-.16,0,0,c.cream,2);const g=(w-.16)/8;for(let i=0;i<64;i++)if((i+Math.floor(i/8))%2)lay(p,g,g,(i%8-3.5)*g,(Math.floor(i/8)-3.5)*g,p.main,3);}],
  court:['=농구 코트 러그',{m:[3.4,.02,2]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.wood,1);for(const s of [-1,1]){lay(p,w-.2,.04,0,s*(d/2-.12),c.white,2);lay(p,.04,d-.2,s*(w/2-.12),0,c.white,2);lay(p,.55,.7,s*(w/2-.4),0,p.main,2);ring(p,.3,.34,s*(w/2-.68),0,c.white,3,14);}lay(p,.04,d-.2,0,0,c.white,2);ring(p,.32,.36,0,0,c.white,3,16);}],
  puzzle:['=퍼즐 매트',{m:[2.4,.02,1.8],l:[3.6,.02,2.4]},(p,w,_h,d)=>{const n=Math.round(w/.6),m=Math.round(d/.6),a=w/n,b=d/m;for(let i=0;i<n;i++)for(let j=0;j<m;j++){const x=-w/2+a*(i+.5),z=-d/2+b*(j+.5);lay(p,a-.015,b-.015,x,z,p.spine(i*2+j),1);if(i<n-1)ring(p,0,.07,x+a/2+.02,z,p.spine(i*2+j),2,m*n>12?4:6);}}],
  patchwork:['=조각보 러그',{m:[2.8,.02,2]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.cream,1);[[-.36,-.28,.22,.36],[-.09,-.33,.26,.26],[.27,-.24,.4,.42],[-.31,.21,.32,.46],[.02,.12,.28,.52],[.33,.27,.27,.36]].forEach(([x,z,a,b],i)=>{lay(p,a*w,b*d,x*w,z*d,p.spine(i),2);lay(p,a*w*.5,b*d*.5,x*w,z*d,p.spine(i+3),3);});}],
  hide:['=얼룩 가죽 러그',{m:[2.6,.02,1.9]},(p,w)=>{ring(p,0,w*.3,0,0,c.cream,1,9);for(const [x,z] of [[-.3,-.2],[.3,-.2],[-.3,.2],[.3,.2]])ring(p,0,w*.14,x*w,z*w,c.cream,1,7);for(const [x,z,r] of [[-.12,-.08,.1],[.12,.06,.12],[-.28,.18,.06],[.27,-.17,.07],[-.04,.17,.06]])ring(p,0,r*w,x*w,z*w,c.woodDark,2,7);}],
  welcome:['=현관 매트',{s:[1.4,.02,1]},(p,w,_h,d)=>{lay(p,w,d,0,0,c.woodDark,1);lay(p,w-.14,d-.14,0,0,hue.oak,2);for(let i=0;i<3;i++)lay(p,w*.6-(i===2?.3:0),.07,0,-.2+i*.18,c.dark,3);}],
  pond:['=연못 러그',{m:[2.8,.02,1.8]},(p,w)=>{for(const [x,z,r] of [[-.24,0,.25],[.05,-.03,.3],[.3,.04,.19]])ring(p,0,r*w,x*w,z*w,hue.sky,1,14);for(const [x,z,r] of [[-.3,.08,.07],[.1,-.16,.08],[.3,.08,.06]]){ring(p,0,r*w,x*w,z*w,c.leaf,2,10);ring(p,0,r*w*.3,x*w,z*w,hue.rose,3,6);}for(const [x,z] of [[-.12,-.05],[.12,.1]])lay(p,w*.08,w*.025,x*w,z*w,c.orange,2);}],
  star:['=겹친 별 러그',{m:[2.6,.02,2.6]},(p,w)=>{ring(p,0,w*.49,0,0,p.main,1,4);lay(p,w*.68,w*.68,0,0,p.main,1);ring(p,0,w*.38,0,0,c.cream,2,4);lay(p,w*.52,w*.52,0,0,c.cream,2);ring(p,0,w*.2,0,0,p.second,3,8);}]
});
