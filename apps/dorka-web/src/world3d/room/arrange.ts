import {CELL,gridToWorld,officeMap,roomRects,type RoomId} from './map.ts';
import type {Piece,Mount} from '../furniture/piece.ts';

/** Where one piece goes: its origin on the deck, its height and its heading about Y. */
export type Placed={piece:Piece;x:number;y:number;z:number;turn:number;room:RoomId|null};
type Wall='north'|'west';
type Span=readonly [from:number,to:number];
/** Something of the room itself that hangs or stands on a far wall, so that pieces keep off it. */
export type Taken={wall:Wall;at:number;width:number;stands:boolean;hangs:boolean};

const FACE=.12,HUNG=[1.12,2.86] as const,OVER=1.05;
/** Numbers from 0 to 1 that depend on the seed alone. */
export function dice(seed:number){
  let state=seed>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=Math.imul(state^state>>>15,1|state);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
/** The furnishing changes with the viewer's calendar day. */
export const seedOfDay=(day=new Date())=>day.getFullYear()*10000+(day.getMonth()+1)*100+day.getDate();

/** What is left of `whole` between the taken spans. */
export function gaps(whole:Span,taken:readonly Span[]):Span[]{
  const free:Span[]=[];
  let from=whole[0];
  for(const [a,b] of [...taken].sort((p,q)=>p[0]-q[0])){
    if(a>from)free.push([from,a]);
    from=Math.max(from,b);
  }
  if(whole[1]>from)free.push([from,whole[1]]);
  return free;
}

/** Far walls of a room: length, doorways, and whether they are high enough to hang things on. */
function wallsOf(rect:readonly [number,number,number,number]){
  const [left,top,right,bottom]=rect,{columns,doors}=officeMap;
  const along=(count:number,cell:(i:number)=>number):Span[]=>Array.from({length:count+1},(_,i)=>i)
    .filter(i=>doors.includes(cell(i))).map(i=>[(i-.5)*CELL-.25,(i+.5)*CELL+.25]);
  return [
    {wall:'north' as const,length:(right-left)*CELL,tall:top===2,doorways:along(right-left,i=>top*columns+left+i)},
    {wall:'west' as const,length:(bottom-top)*CELL,tall:left===2,doorways:along(bottom-top,i=>(top+i)*columns+left)}
  ];
}

/** Places on the open deck: centre in cells, room for the piece in metres, and heading. */
export type Spot={x:number;y:number;width:number;depth:number;turn:number};
/** Free floor for a rug: centre in cells, largest size and least width in metres. */
export type RugSpot={room:RoomId|null;x:number;y:number;width:number;depth:number;least:number};

/** Kinds that would look out of place in some rooms, with the rooms they suit. The deck takes any kind. */
const suits:Readonly<Record<string,readonly RoomId[]>>={
  daybed:['lounge','development'],dresser:['lounge'],laundry:['lounge','operations'],stove:['lounge'],sink:['lounge','research'],
  counter:['lounge','meeting'],fridge:['lounge','meeting','research'],dispenser:['lounge','meeting','development'],
  wardrobe:['lounge','meeting','operations'],shoerack:['lounge','operations'],workbench:['operations','development','research'],
  wallgear:['operations','development','research']
};
const fitsRoom=(piece:Piece,room:RoomId)=>(piece.rooms??suits[piece.kind]??[room]).includes(room);

/** What belongs beside a kind, so that a group on the deck looks like a place to sit or play. */
const company:Readonly<Record<string,readonly string[]>>={
  table:['chair','stool'],coffeetable:['cushion','beanbag','armchair'],sidetable:['armchair','chair'],gametable:['stool'],
  instrument:['stool'],armchair:['sidetable','ottoman','floorlamp'],beanbag:['sidetable','floorlamp'],chair:['sidetable','plant'],
  foodcart:['stool'],garden:['bench','plant'],pet:['cushion','toy'],hammock:['sidetable','plant']
};

/** Chooses and places pieces for a seed. The same piece never appears twice. */
export function arrange(pieces:readonly Piece[],taken:Partial<Record<RoomId,readonly Taken[]>>,spots:readonly Spot[],seed:number,rugs:readonly RugSpot[]=[]):Placed[]{
  const random=dice(seed),used=new Set<string>(),kinds=new Map<string,number>(),placed:Placed[]=[];
  const pick=(mount:Mount,width:number,depth:number,height:number,room:RoomId|null,{narrowest=0,beside}:{narrowest?:number;beside?:string}={})=>{
    let fits=pieces.filter(p=>p.mount===mount&&p.size[0]>=narrowest&&p.size[0]<=width&&p.size[1]<=height&&p.size[2]<=depth&&!used.has(p.id)&&(room===null||fitsRoom(p,room)));
    if(!fits.length)return null;
    const friends=beside===undefined?[]:fits.filter(p=>company[beside]?.includes(p.kind));
    if(friends.length)fits=friends;
    // First a kind that is not here yet, then one of its pieces: large families do not crowd out small ones.
    const names=[...new Set(fits.map(p=>p.kind))],least=Math.min(...names.map(n=>kinds.get(`${room} ${n}`)??0)),fresh=names.filter(n=>(kinds.get(`${room} ${n}`)??0)===least);
    const kind=fresh[Math.floor(random()*fresh.length)],family=fits.filter(p=>p.kind===kind),piece=family[Math.floor(random()*family.length)];
    used.add(piece.id);kinds.set(`${room} ${kind}`,(kinds.get(`${room} ${kind}`)??0)+1);
    return piece;
  };
  /** Pieces side by side in a free span, spread evenly over it. */
  const row=(mount:Mount,[from,to]:Span,depth:number,height:number,room:RoomId|null,space:number)=>{
    const chosen:Piece[]=[];
    let left=to-from-space*.5;
    while(left>.5){
      const piece=pick(mount,left,depth,height,room,{beside:chosen.at(-1)?.kind});
      if(!piece)break;
      chosen.push(piece);left-=piece.size[0]+space;
    }
    const rest=to-from-chosen.reduce((sum,p)=>sum+p.size[0],0),between=rest/(chosen.length+1);
    let at=from;
    return chosen.map(piece=>{at+=between+piece.size[0]/2;const spot={piece,at};at+=piece.size[0]/2;return spot;});
  };
  for(const {id,rect} of roomRects){
    const origin=gridToWorld(rect[0],rect[1]),own=taken[id]??[];
    for(const {wall,length,tall,doorways} of wallsOf(rect)){
      const mine=own.filter(t=>t.wall===wall),span=(t:{at:number;width:number}):Span=>[t.at-t.width/2-.12,t.at+t.width/2+.12];
      const put=(piece:Piece,at:number,y:number,out=0)=>placed.push({piece,room:id,y,turn:wall==='north'?0:Math.PI/2,
        x:origin.x+(wall==='north'?at:FACE+out),z:origin.z+(wall==='north'?FACE+out:at)});
      // The corner belongs to the north wall.
      const whole:Span=[wall==='north'?.2:1.15,length-.2];
      const signs=mine.filter(t=>t.hangs).map(span),blocked=[...doorways,...mine.filter(t=>t.stands).map(span)];
      // Pictures come first, with bare wall between them where tall furniture can stand.
      if(tall)for(const [from,to] of gaps(whole,[...doorways,...signs])){
        // Some stretches have no pictures at all, so that wide and tall furniture gets its turn.
        if(random()<.4)continue;
        let at=from+(random()<.5?0:.8+random()*1.2);
        while(to-at>.6){
          const piece=pick('hang',to-at-.2,.25,HUNG[1]-HUNG[0],id);
          if(!piece)break;
          const middle=at+.1+piece.size[0]/2;
          put(piece,middle,Math.min(HUNG[1]-piece.size[1],Math.max(HUNG[0],2-piece.size[1]/2)));
          signs.push(span({at:middle,width:piece.size[0]}));
          at+=piece.size[0]+.3+(random()<.4?0:.9+random()*1.4);
        }
      }
      const open=gaps(whole,[...blocked,...signs]),below=gaps(whole,[...blocked,...gaps(whole,signs)]);
      // Only low things stand below a sign or a display.
      const standing=[...open.flatMap(free=>row('stand',free,.85,tall?2.8:2.3,id,.5)),...below.flatMap(free=>row('stand',free,.85,OVER,id,.5))];
      for(const {piece,at} of standing){
        put(piece,at,0);
        const board=piece.top&&!signs.some(([a,b])=>at+piece.size[0]/2>a&&at-piece.size[0]/2<b)&&pick('top',piece.top[1],piece.top[2],.75,id);
        if(board)put(board,at,piece.top![0],piece.size[2]/2);
      }
    }
  }
  for(const {x,y,width,depth,turn} of spots){
    // A small piece gets company until the place is full.
    const middle=gridToWorld(x,y);
    for(const {piece,at} of row('floor',[-width/2-.06,width/2+.06],depth,3,null,.12))
      placed.push({piece,room:null,x:middle.x+at*Math.cos(turn),y:0,z:middle.z-at*Math.sin(turn),turn});
  }
  for(const {room,x,y,width,depth,least} of rugs){
    const piece=pick('rug',width,depth,1,room,{narrowest:least});
    if(piece)placed.push({piece,room,y:0,...gridToWorld(x,y),turn:0});
  }
  return placed;
}
