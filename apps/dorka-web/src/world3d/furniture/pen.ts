import type {Kit,ScreenKind,Surface,Vec3} from '../room/kit.ts';
import type {RoomId} from '../room/map.ts';
import {color as c} from '../room/palette.ts';
import type {Look,Mount,Piece} from './piece.ts';

/** Colours beyond the room palette. */
export const hue={oak:0xddb27c,pine:0xeccb95,walnut:0x7a4e33,ebony:0x3d3036,ash:0xb9aa98,birch:0xf0dfc2,
  rose:0xe88fa8,sky:0x78b7e0,navy:0x34508a,mint:0x9adcc0,water:0x3f8fc4,slate:0x52607d,sand:0xe0cfae,grey:0x99a5b5,brass:0xd6a84e,copper:0xc77b52,paper:0xfaf3e2,brick:0xb3573f} as const;
const woods=[hue.oak,c.wood,hue.walnut,hue.birch,c.woodDark,hue.pine,hue.ash];
const mains=[c.teal,c.coral,c.amber,c.lilac,hue.sky,hue.rose,c.leaf,hue.navy,c.cream,c.orange,hue.mint,c.violet];
const seconds=[c.cream,hue.navy,c.coralDark,c.amber,c.white,c.teal,hue.sand,c.coral,c.leafDark,c.dark,c.violet,hue.mint];
const spines=[c.coral,c.cream,c.teal,c.amber,c.lilac,c.white,hue.navy,c.leaf];

type Turn=Vec3;
/** Draws one piece. The origin is the middle of its footprint, y = 0 is its base and +Z its front. */
export class Pen{
  readonly k:Kit;
  readonly accent:number;
  readonly glow:number;
  /** Differs between the pieces of a kind, so that sizes of one design also differ in colour. */
  readonly seed:number;
  constructor(k:Kit,look:Look,seed:number){this.k=k;this.accent=look.accent;this.glow=look.glow;this.seed=seed;}
  get wood(){return woods[this.seed%woods.length];}
  get main(){return mains[this.seed*5%mains.length];}
  get second(){return seconds[this.seed*5%seconds.length];}
  /** Housing of a machine. Plain dark turns into a black block in a dim room, so it is kept for small parts. */
  get casing(){return this.pick([hue.slate,hue.grey,hue.navy,c.steel]);}
  pick(list:readonly number[],at=0){return list[(this.seed+at)%list.length];}
  spine(i:number){return spines[(i*3+this.seed)%spines.length];}

  /** Sharp-edged box resting on y: the cheapest solid. */
  bar(w:number,h:number,d:number,x:number,y:number,z:number,hex:number,rotate?:Turn,surface?:Surface|'metal'){
    this.k.box([w,h,d],[x,y,z],hex,{round:0,rotate,surface});return this;
  }
  /** Box with bevelled edges, for the few large parts of a piece. */
  soft(w:number,h:number,d:number,x:number,y:number,z:number,hex:number,round=.04,rotate?:Turn){
    this.k.box([w,h,d],[x,y,z],hex,{round,rotate});return this;
  }
  /** Small flat part such as a book or a drawer front, without an outline. */
  chip(w:number,h:number,d:number,x:number,y:number,z:number,hex:number,rotate?:Turn){
    this.k.box([w,h,d],[x,y,z],hex,{round:0,rotate,outline:false});return this;
  }
  lit(w:number,h:number,d:number,x:number,y:number,z:number,hex=this.glow,rotate?:Turn){return this.bar(w,h,d,x,y,z,hex,rotate,'glow');}
  tube(top:number,bottom:number,h:number,x:number,y:number,z:number,hex:number,sides=12,surface?:Surface|'metal',rotate?:Turn){
    this.k.tube(top,bottom,h,[x,y,z],hex,{sides,surface,rotate,outline:Math.max(top,bottom)>.09});return this;
  }
  /** Round plate facing the front; `y` is its centre and `z` its back. */
  dial(radius:number,thick:number,x:number,y:number,z:number,hex:number,sides=20,surface?:Surface|'metal'){
    this.k.tube(radius,radius,thick,[x,y-thick/2,z+thick/2],hex,{sides,surface,rotate:[Math.PI/2,0,0],outline:radius>.15});return this;
  }
  /** Triangular plate facing the front with its tip up; `y` is the middle of its circle. */
  peak(radius:number,thick:number,x:number,y:number,z:number,hex:number){
    this.k.tube(radius,radius,thick,[x,y-thick/2,z+thick/2],hex,{sides:3,rotate:[-Math.PI/2,0,0],outline:false});return this;
  }
  /** Rod along X; `y` is its centre. */
  rail(radius:number,length:number,x:number,y:number,z:number,hex:number,sides=6,surface?:Surface|'metal'){
    this.k.tube(radius,radius,length,[x,y-length/2,z],hex,{sides,surface,rotate:[0,0,Math.PI/2],outline:radius>.09});return this;
  }
  /** Rod along Z; `y` is its centre. */
  spar(radius:number,length:number,x:number,y:number,z:number,hex:number,sides=6,surface?:Surface|'metal'){
    this.k.tube(radius,radius,length,[x,y-length/2,z],hex,{sides,surface,rotate:[Math.PI/2,0,0],outline:radius>.09});return this;
  }
  ball(radius:number,x:number,y:number,z:number,hex:number,squash=1,detail=1,surface?:Surface){
    this.k.ball(radius,[x,y,z],hex,{squash,detail,surface,outline:radius>.24});return this;
  }
  gem(radius:number,x:number,y:number,z:number,hex:number,surface?:Surface){this.k.gem(radius,[x,y,z],hex,{surface,outline:false});return this;}
  /** Glass case or water: the two far sides are solid, because glass alone hardly shows in a dim room. */
  tank(w:number,h:number,d:number,x:number,y:number,z:number,hex:number,far:number){
    this.chip(w,h,.012,x,y,z-d/2+.006,far).chip(.012,h,d-.014,x-w/2+.006,y,z+.007,far);
    this.k.box([w,h,d],[x,y,z],hex,{surface:'glass',round:0});return this;
  }
  /** Open frame around the top of a case, so that a camera looking down sees what is inside. */
  rim(w:number,d:number,x:number,y:number,z:number,hex:number,thick=.05){
    for(const s of [-1,1])this.bar(w,thick,thick,x,y,z+s*(d-thick)/2,hex).bar(thick,thick,d-thick*2,x+s*(w-thick)/2,y,z,hex);return this;
  }
  screen(w:number,h:number,x:number,y:number,z:number,kind:ScreenKind,rotate?:Turn){this.k.screen(w,h,[x,y,z],this.glow,kind,rotate);return this;}
  at(x:number,y:number,z:number,turn:number,build:()=>void){this.k.at(x,y,z,turn,build);return this;}
  /** The same thing at several distances along X. */
  row(count:number,step:number,build:(x:number,i:number)=>void){for(let i=0;i<count;i++)build((i-(count-1)/2)*step,i);return this;}

  /** Straight stick between two points. */
  stick(from:Vec3,to:Vec3,thick:number,hex:number,surface?:Surface|'metal'){
    const [x,y,z]=[to[0]-from[0],to[1]-from[1],to[2]-from[2]],flat=Math.hypot(x,z),length=Math.hypot(flat,y);
    return this.at((from[0]+to[0])/2,(from[1]+to[1])/2,(from[2]+to[2])/2,Math.atan2(x,z),()=>
      this.bar(thick,length,thick,0,-length/2,0,hex,[Math.atan2(flat,y),0,0],surface));
  }
  /** Upright arc of short bars in the plane that faces the front, from angle `from` to `to` (0 is +X). */
  arc(radius:number,thick:number,x:number,y:number,z:number,hex:number,from=0,to=Math.PI,parts=6,surface?:Surface|'metal',depth=thick){
    const step=(to-from)/parts,length=2*radius*Math.tan(Math.abs(step)/2)+thick*.3;
    for(let i=0;i<parts;i++){
      const a=from+(i+.5)*step;
      this.bar(length,thick,depth,x+Math.cos(a)*radius,y+Math.sin(a)*radius-thick/2,z,hex,[0,0,a+Math.PI/2],surface);
    }
    return this;
  }
  /** Level ring of short bars. */
  hoop(radius:number,thick:number,x:number,y:number,z:number,hex:number,parts=8,surface?:Surface|'metal'){
    const length=2*radius*Math.tan(Math.PI/parts);
    for(let i=0;i<parts;i++){const a=(i+.5)*Math.PI*2/parts;this.bar(length,thick,thick,x+Math.sin(a)*radius,y,z+Math.cos(a)*radius,hex,[0,a,0],surface);}
    return this;
  }
  /** Four legs under a footprint of w x d. */
  legs(w:number,d:number,h:number,hex:number,kind:'square'|'round'|'splay'|'sled'|'hairpin'|'trestle'='square',thick=.07){
    const x=w/2-thick/2,z=d/2-thick/2,sides=[-1,1];
    for(const sx of sides){
      if(kind==='sled'){this.bar(thick,thick,d,sx*x,0,0,hex).bar(thick,h,thick,sx*x,0,-z,hex).bar(thick,h,thick,sx*x,0,z,hex);continue;}
      if(kind==='trestle'){
        const at=sx*(x-w*.1);
        this.stick([at,0,-z],[at,h,-d*.08],thick,hex).stick([at,0,z],[at,h,d*.08],thick,hex).bar(thick,thick,d*.6,at,h*.3,0,hex);continue;
      }
      for(const sz of sides){
        if(kind==='square')this.bar(thick,h,thick,sx*x,0,sz*z,hex);
        if(kind==='round')this.tube(thick*.5,thick*.32,h,sx*x,0,sz*z,hex,8);
        if(kind==='splay')this.stick([sx*x*.97,thick*.2,sz*z*.97],[sx*x*.72,h,sz*z*.72],thick*.8,hex);
        if(kind==='hairpin'){this.stick([sx*x*.96,.02,sz*z*.96],[sx*x,h,sz*z*.6],.028,hex);this.stick([sx*x*.96,.02,sz*z*.96],[sx*x*.72,h,sz*z*.96],.028,hex);}
      }
    }
    if(kind==='trestle')this.bar(w*.78,thick,thick,0,h*.3,0,hex);
    return this;
  }
  /** Books from x = `left` to `right` on a board at y. `gaps` of eight places stay empty. */
  books(left:number,right:number,y:number,z:number,depth:number,tall:number,shift=0,gaps=2){
    for(let i=0,x=left;;i++){
      const wide=.085+(i*7+shift*3+this.seed)%4*.025;
      if(x+wide>right)return this;
      if((i+shift*3)%8<8-gaps)this.chip(wide,tall*(.72+(i*5+shift)%4*.09),depth,x+wide/2,y,z,this.spine(i+shift));
      x+=wide+.015;
    }
  }
  /** Odds and ends for a shelf: a box, a jar, a ball, a small plant or a stack, by number. */
  knick(kind:number,x:number,y:number,z:number,size:number){
    const hex=this.spine(kind+2);
    switch(kind%6){
      case 0:this.chip(size,size*.7,size*.8,x,y,z,hex);break;
      case 1:this.tube(size*.3,size*.38,size*.8,x,y,z,hex,8).tube(size*.18,size*.18,size*.15,x,y+size*.8,z,c.cream,6);break;
      case 2:this.ball(size*.36,x,y+size*.36,z,hex,1,0);break;
      case 3:this.tube(size*.26,size*.2,size*.35,x,y,z,c.cream,8);for(let i=0;i<5;i++)this.k.leaf(size*.6,size*.25,[x,y+size*.35,z],i*1.3,1.1,i%2?c.leaf:c.leafLight);break;
      case 4:for(let i=0;i<3;i++)this.chip(size*(1-i*.12),size*.18,size*.7,x,y+i*size*.18,z,this.spine(kind+i));break;
      case 5:this.chip(size*.7,size*.85,size*.12,x,y,z,c.woodDark).chip(size*.52,size*.65,size*.02,x,y+size*.1,z+size*.07,hex);
    }
    return this;
  }
  /** Lays thin parts on a panel that leans back by `lean`: its middle is at (y,z), its face `out` in front; `up` runs along the panel. */
  leaning(y:number,z:number,lean:number,out:number){
    const at=(up:number,more:number):[number,number]=>[y+up*Math.cos(lean)+(out+more)*Math.sin(lean),z-up*Math.sin(lean)+(out+more)*Math.cos(lean)];
    return {
      chip:(w:number,h:number,x:number,up:number,hex:number)=>{const [cy,cz]=at(up,.008);this.chip(w,h,.012,x,cy-h/2,cz,hex,[-lean,0,0]);},
      screen:(w:number,h:number,x:number,up:number,kind:ScreenKind)=>{const [cy,cz]=at(up,.01);this.screen(w,h,x,cy,cz,kind,[-lean,0,0]);}
    };
  }
  /** Leaves around a stem point. */
  leaves(count:number,length:number,width:number,x:number,y:number,z:number,lift:number,spread=.5,tones:readonly number[]=[c.leaf,c.leafLight,c.leafDark]){
    for(let i=0;i<count;i++)this.k.leaf(length*(1-(i%3)*.12),width,[x,y,z],i*2.4+this.seed,lift-(i/count)*spread,tones[i%tones.length]);
    return this;
  }
}

export type Size=readonly [number,number,number];
const words={s:'작은',m:'',l:'큰',xl:'아주 큰',n:'좁은',w:'넓은',t:'높은',b:'낮은',g:'긴',o:'1인용',d:'2인용',r:'3인용',two:'두 칸',three:'세 칸'} as const;
type SizeKey=keyof typeof words;
type Draw=(p:Pen,w:number,h:number,d:number)=>void;
/** Name, sizes, drawing. A name that starts with = is used without the name of the kind. `flat` marks a free top at the full height. */
export type Design=readonly [name:string,sizes:Partial<Record<SizeKey,Size>>,draw:Draw,flat?:boolean];

/** All pieces of one kind. `only` names designs that suit fewer rooms than the rest of the kind. A design is a construction of its own; its sizes are drawn anew for their measures, not scaled. */
export function family(kind:string,kindName:string,mount:Mount,designs:Record<string,Design>,rooms?:readonly RoomId[],only:Readonly<Record<string,readonly RoomId[]>>={}):Piece[]{
  let seed=kind.length;
  return Object.entries(designs).flatMap(([design,[label,sizes,draw,flat]])=>Object.entries(sizes).map(([key,size]):Piece=>{
    const [w,h,d]=size,own=seed++,suited=only[design]??rooms,word=words[key as SizeKey],against=mount==='stand'||mount==='hang';
    return {id:`${kind}-${design}-${key}`,name:(label.startsWith('=')?[word,label.slice(1)]:[word,label,kindName]).filter(Boolean).join(' '),kind,kindName,design,mount,size,
      ...suited&&{rooms:suited},...flat&&{top:[h,w,d] as const},
      build(k,look){
        k.at(0,0,against?d/2:0,0,()=>{
          if(mount==='stand'||mount==='floor')k.pool('shadow',w*1.3+.3,d*1.4+.4,0,0);
          // One centimetre of slack on each side for trims and slanted parts.
          draw(new Pen(k,look,own),w-.02,h-.01,d-.02);
        });
      }};
  }));
}
/** Every pairing of two lists of parts, as one set of designs. */
export function pairs<A,B>(first:Record<string,readonly [string,A]>,second:Record<string,readonly [string,B]>,make:(a:A,b:B,name:string)=>Design):Record<string,Design>{
  return Object.fromEntries(Object.entries(first).flatMap(([i,[an,a]])=>Object.entries(second).map(([j,[bn,b]])=>[`${i}-${j}`,make(a,b,`${bn} ${an}`.trim())])));
}
export {c};
