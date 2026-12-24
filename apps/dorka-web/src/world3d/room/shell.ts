import {CELL,deckEdge,gridToWorld,officeMap,roomIndex,roomRects,type RoomId} from './map.ts';
import {Kit} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';
import {greenery} from './furniture.ts';
import {decorate} from './decor.ts';

const {columns,rows}=officeMap;
const LOW=.93,TALL=3.3,THICK=.2;
const doors=new Set(officeMap.doors);
const corridor=(x:number,y:number)=>y>=1&&y<rows-1&&x>=1&&x<columns-1&&((y>=9&&y<=11)||[10,11,20,21].includes(x));
const width=(deckEdge.right-deckEdge.left)*CELL,depth=(deckEdge.bottom-deckEdge.top)*CELL,middle=gridToWorld((deckEdge.left+deckEdge.right)/2,(deckEdge.top+deckEdge.bottom)/2);

/** Deck plate, floor tiles, outer hull and cargo: everything that belongs to no single room. */
export function deck(){
  const k=new Kit();
  k.box([width+.9,.5,depth+.9],[middle.x,-.58,middle.z],c.hull,{round:.12}).box([width,.04,depth],[middle.x,-.082,middle.z],c.groove,{round:0});
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    if(roomRects.some(({rect:[l,t,r,b]})=>x>=l&&x<=r&&y>=t&&y<=b))continue;
    const path=corridor(x,y);
    // Plates along the rim are cut to the edge.
    const cut=(low:number,high:number,at:number)=>[Math.max(at-.5,low),Math.min(at+.5,high)] as const;
    const [l,r]=cut(deckEdge.left,deckEdge.right,x);
    let [t,b]=cut(deckEdge.top,deckEdge.bottom,y);
    // The lane of the main corridor has plates of its own, and seams under them would shine through as specks.
    if(x>1&&x<columns-2){
      if(y===10)continue;
      if(y===9)b=10-.94;
      if(y===11)t=10+.94;
    }
    if(r-l<.05||b-t<.05)continue;
    const plate=gridToWorld((l+r)/2,(t+b)/2);
    k.box([(r-l)*CELL-.05,.06,(b-t)*CELL-.05],[plate.x,-.06,plate.z],path?((x+y)%2?c.corridor:0x5e7698):((x*5+y*3)%4?c.floor:c.floorAlt),{round:0});
  }
  // Flush grilles, hatches and landing marks break up the plain plates between the rooms.
  for(const [x,y] of [[10.5,3],[20.5,6],[10.5,17],[20.5,15],[9,10],[22,10]] as const){
    const at=gridToWorld(x,y);
    // One level above the lane, which two of them lie on.
    k.decal(1.9,1.1,at.x,at.z,c.hullDark,2);
    for(let i=0;i<6;i++)k.decal(1.66,.07,at.x,at.z-.42+i*.168,c.trim,3);
  }
  for(const [x,y] of [[10.5,6.5],[20.5,3],[10.5,14],[20.5,18]] as const){
    const at=gridToWorld(x,y);
    k.disc(0,.72,at.x,at.z,c.groove,1).disc(.58,.64,at.x,at.z,c.trim,2);
    for(let i=0;i<4;i++)k.at(at.x,0,at.z,i*Math.PI/2+.785,()=>k.decal(.34,.12,.3,0,c.amber,2));
  }
  // Guide lights along the main corridor.
  for(const row of [8.5,11.5])for(let x=1;x<columns-1;x++){
    if(doors.has((row<10?8:12)*columns+x)||[10,11,20,21].includes(x))continue;
    const at=gridToWorld(x,row);
    k.box([.9,.03,.07],[at.x,0,at.z+(row<10?.12:-.12)],c.cyan,{surface:'glow',round:0});
  }
  k.pool('light',width*1.05,10,middle.x,gridToWorld(0,10).z,0x6a8cc4);
  // Side aisles and the open edge get their own soft light.
  for(const x of [10.5,20.5])for(const y of [4.5,15.5])k.pool('light',6.5,17,gridToWorld(x,0).x,gridToWorld(0,y).z,0x5f7cae);
  k.pool('light',width,5,middle.x,gridToWorld(0,20.2).z,0x5673a6).pool('light',5,depth,gridToWorld(30.2,0).x,middle.z,0x5673a6);

  // Painted lanes lead from the main corridor to each door in that room's colour.
  const lane=gridToWorld(0,10).z;
  k.decal(width-1,3.1,middle.x,lane,c.groove);
  // Long plates, two abreast, with chevrons for the two directions. The pulses of the guide lights run through them.
  const plates=Math.round((width-1)/4.8),plate=(width-1)/plates;
  for(let i=0;i<plates;i++)for(const side of [-1,1])k.decal(plate-.05,1.5,middle.x-(width-1)/2+plate*(i+.5),lane+side*.775,(i+(side>0?1:0))%2?0x7590b5:0x6f8aaf,1);
  for(const side of [-1,1])for(let x=-22.4;x<22.5;x+=1.6){
    // Not under the emblem, the planters and the grilles.
    if(Math.abs(x)<3||Math.abs(Math.abs(x)-16)<3||Math.abs(Math.abs(x)-10.4)<1.5)continue;
    for(const arm of [-1,1])k.at(x,0,lane+side*.75,arm*side*-.785,()=>k.decal(.5,.1,-side*.18,0,0x9dbbe6,2,'glow'));
  }
  k.decal(width-1,.1,middle.x,lane-1.45,c.cream,2).decal(width-1,.1,middle.x,lane+1.45,c.cream,2);
  roomRects.forEach(({id,rect:[l,t,r]})=>{
    const door=gridToWorld((l+r)/2,t<10?8.6:11.4),side=t<10?-1:1,{accent}=roomTheme[id],from=lane+side*1.45,edge=lane+side*1.55;
    k.decal(1.5,Math.abs(door.z-edge),door.x,(door.z+edge)/2,accent,1);
  });
  k.disc(0,2.3,0,lane,c.hullDark,3).disc(2.05,2.17,0,lane,c.cyan,4,'glow').disc(1.45,1.5,0,lane,c.trim,4);
  for(let i=0;i<4;i++)k.at(0,0,lane,i*Math.PI/2,()=>k.blade(1.9,.7,i%2?c.amber:c.cream,5));

  // Rear hull on the two far sides, with windows to space. It stands behind every walkable cell.
  const north=middle.z-depth/2-.1,west=middle.x-width/2-.1,height=deckEdge.hull;
  const flags=roomRects.map(r=>roomTheme[r.id].accent);
  /** A pressure door as wide as the main corridor's lane, with warning stripes and a porthole in each leaf. */
  const airlock=(x:number)=>k.at(x,0,.2,0,()=>{
    k.box([3.5,3.15,.3],[0,0,0],c.hullLight,{round:.12}).box([2.9,2.8,.1],[0,0,.13],c.dark,{round:.04});
    for(const s of [-1,1]){
      k.box([1.36,2.66,.12],[s*.71,.04,.18],c.trim,{round:.05}).box([1.2,.5,.04],[s*.71,.35,.25],c.dark,{round:0});
      for(let i=0;i<3;i++)k.box([.16,.48,.03],[s*.71+(i-1)*.4,.36,.265],c.amber,{round:0,rotate:[0,0,s*.45]});
      k.tube(.33,.33,.06,[s*.71,1.86,.22],c.hullDark,{rotate:[Math.PI/2,0,0],sides:24}).tube(.24,.24,.06,[s*.71,1.86,.245],c.cyan,{surface:'glow',rotate:[Math.PI/2,0,0],sides:24});
      k.box([.1,2.4,.06],[s*1.6,.3,.17],c.amber,{surface:'glow',round:0});
    }
    k.box([1.9,.62,.12],[0,3.22,.1],c.hullDark,{round:.04}).sign('DOCK',[0,3.3,.18],.09,c.amber);
  });
  /** `length` metres of hull in `bays` parts. `special` replaces the window of a bay. */
  const hullWall=(length:number,bays:number,special:Record<number,(x:number)=>void>)=>{
    k.box([length,height,.4],[0,-.1,0],c.hull,{round:.06}).box([length+.2,.24,.62],[0,height-.1,0],c.trim,{round:.08}).box([length,.5,.5],[0,0,.03],c.hullDark);
    k.gloss(length,2.3,.25,0x7a5cc0);
    const bay=length/bays;
    for(let i=0;i<bays;i++){
      const x=-length/2+bay*(i+.5);
      k.box([.36,height-.2,.62],[x-bay/2,-.05,.06],c.hullLight,{round:.08});
      // A pennant in each room's colour hangs from the pillars.
      if(i)k.box([.62,.07,.07],[x-bay/2,3.32,.44],c.steel,{round:0}).box([.52,1.5,.03],[x-bay/2,1.8,.44],flags[i%flags.length],{round:0})
        .box([.52,.12,.032],[x-bay/2,1.96,.445],c.cream,{round:0}).gem(.13,[x-bay/2,2.74,.46],c.cream);
      if(special[i]){special[i](x);continue;}
      k.box([bay-.9,2.5,.1],[x,.82,.19],c.hullDark,{round:.05}).screen(bay-1.2,2.2,[x,2.07,.25],c.cyan,'space')
        .box([bay-1.6,.06,.08],[x,3.6,.23],c.cyan,{surface:'glow',round:0});
      k.box([.07,2.2,.05],[x,.97,.27],c.hullLight,{round:0});
    }
    k.box([.36,height-.2,.62],[length/2,-.05,.06],c.hullLight,{round:.08});
  };
  const chart=(x:number,kind:'blueprint'|'radar')=>k.box([3.7,2.7,.12],[x,.82,.2],c.hullLight,{round:.06}).screen(3.4,2.4,[x,2.17,.28],c.amber,kind)
    .box([3,.06,.08],[x,3.64,.23],c.amber,{surface:'glow',round:0}).box([1.7,.5,.4],[x,.7,.4],c.hullDark,{round:.05}).box([1.5,.03,.24],[x,1.2,.44],c.amber,{surface:'glow',round:0});
  k.at(middle.x,0,north,0,()=>hullWall(width,11,{
    // Ship charts face the two side aisles.
    3:x=>chart(x,'blueprint'),7:x=>chart(x,'radar')
  })).at(west,0,middle.z,Math.PI/2,()=>hullWall(depth,7,{3:()=>airlock(middle.z-lane)}));

  // The two near sides show the ship's edge.
  const rim=(length:number)=>{
    k.box([length+.6,.22,.34],[0,-.02,0],c.trim,{round:.08}).box([length,1.5,.5],[0,-2,-.2],c.hullDark,{round:.1}).box([length-1,.05,.05],[0,-.4,.13],c.cyan,{surface:'glow',round:0});
    for(let i=0;i<length/3.2-1;i++){
      const x=-length/2+3.2*(i+.75);
      k.box([2.5,.9,.12],[x,-1.72,.06],i%3?c.hull:c.hullLight,{round:.05});
      if(i%3===0)for(const dx of [-.6,0,.6])k.box([.34,.1,.05],[x+dx,-1.32,.13],c.amber,{surface:'glow',round:0});
    }
  };
  k.at(middle.x,0,middle.z+depth/2+.2,0,()=>{rim(width);k.box([5.2,1.25,.1],[-17,-1.88,.14],c.hullDark,{round:.03}).sign('DORKA',[-17,-1.7,.2],.18,c.cyan);}).at(middle.x+width/2+.2,0,middle.z,Math.PI/2,()=>rim(depth));

  k.inked=true;
  cargo(k);
  return k;
}

/** Cargo, plants and equipment stand only on cells outside the rooms and corridors. */
function cargo(k:Kit){
  const put=(x:number,y:number,turn:number,build:()=>void)=>{const at=gridToWorld(x,y);k.at(at.x,0,at.z,turn,build);};
  const crate=(x:number,y:number,hex:number,size=1)=>put(x,y,0,()=>{
    k.pool('shadow',size*1.9,size*1.9,0,0).box([size,size*.8,size],[0,0,0],hex,{round:.07})
      .box([size*1.03,.09,size*1.03],[0,size*.52,0],c.dark,{round:.02}).box([size*.3,size*.16,.03],[0,size*.22,size*.5],c.cream,{round:0});
  });
  const planter=(x:number,y:number)=>put(x,y,0,()=>{
    k.pool('shadow',1.8,1.8,0,0).tube(.46,.36,.55,[0,0,0],c.cream).tube(.4,.4,.03,[0,.53,0],c.soil);greenery(k,0,.52,0,1.05,Math.round(x*3+y));
  });
  /** A clipped tree: three balls on a trunk. */
  const topiary=(x:number,y:number)=>put(x,y,0,()=>{
    k.pool('shadow',1.8,1.8,0,0).box([.8,.55,.8],[0,0,0],c.wood,{round:.05}).box([.66,.04,.66],[0,.54,0],c.soil,{round:0}).tube(.06,.07,1.5,[0,.55,0],c.woodDark,{sides:8});
    ([[.46,.95,c.leafDark],[.36,1.55,c.leaf],[.25,2.02,c.leafLight]] as const).forEach(([r,up,hex])=>k.ball(r,[0,up,0],hex,{detail:1}));
  });
  const flowers=(x:number,y:number,turn=0)=>put(x,y,turn,()=>{
    k.pool('shadow',3,1.5,0,0).box([2.2,.46,.7],[0,0,0],c.white,{round:.06}).box([2.02,.04,.54],[0,.45,0],c.soil,{round:0});
    for(let i=0;i<9;i++){const at=-.88+i*.22,z=i%2?.13:-.12;k.ball(.17,[at,.52,z],i%3?c.leaf:c.leafDark,{detail:1}).ball(.085,[at+.03,.7+i%3*.04,z+.05],[c.coral,c.warm,c.lilac,c.white][i%4],{detail:1,outline:false});}
  });
  const barrel=(x:number,y:number,hex:number)=>put(x,y,0,()=>{
    k.pool('shadow',1.3,1.3,0,0).tube(.36,.36,1,[0,0,0],hex,{surface:'metal'}).ring(.365,.03,[0,.34,0],c.steelDark).ring(.365,.03,[0,.68,0],c.steelDark).tube(.28,.28,.02,[0,1,0],c.dark);
  });
  const trolley=(x:number,y:number)=>put(x,y,0,()=>{
    k.pool('shadow',2.4,1.6,0,0).box([1.5,.72,.74],[0,.16,0],c.coral,{round:.05}).box([1.56,.06,.8],[0,.88,0],c.steelDark,{round:.02}).box([.06,.5,.7],[-.78,.8,0],c.steel,{round:.02});
    for(let i=0;i<3;i++)k.box([1.36,.18,.03],[0,.2+i*.22,.375],c.coralDark,{round:.01}).box([.5,.04,.04],[0,.3+i*.22,.4],c.cream,{round:0});
    for(const dx of [-.55,.55])k.tube(.09,.09,.6,[dx,.08,-.3],c.dark,{rotate:[Math.PI/2,0,0],sides:12});
    k.box([.4,.2,.3],[.35,.94,0],c.teal,{round:.03}).tube(.09,.09,.3,[-.3,.94,.1],c.amber,{sides:12});
  });
  const bins=(x:number,y:number)=>put(x,y,0,()=>{
    k.pool('shadow',2.7,1.5,0,0);
    [c.teal,c.amber,c.violet].forEach((hex,i)=>k.box([.62,.86,.6],[-.7+i*.7,.03,0],c.steelDark,{round:.05}).box([.66,.13,.64],[-.7+i*.7,.89,0],hex,{round:.04}).box([.3,.05,.04],[-.7+i*.7,.74,.3],c.cream,{round:0}));
  });
  /** A cable drum on its side. */
  const drum=(x:number,y:number)=>put(x,y,.35,()=>{
    k.pool('shadow',1.9,1.7,0,0);
    for(const z of [-.4,.3])k.tube(.58,.58,.1,[0,.58,z],c.wood,{rotate:[Math.PI/2,0,0],sides:28});
    k.tube(.42,.42,.6,[0,.58,-.3],c.orange,{rotate:[Math.PI/2,0,0],sides:28}).tube(.12,.12,.03,[0,.58,.4],c.dark,{rotate:[Math.PI/2,0,0],sides:14});
  });
  const pallet=(x:number,y:number)=>put(x,y,0,()=>{
    k.pool('shadow',2.1,2.6,0,0);
    for(let i=0;i<4;i++)k.box([1.2,.07,.34],[0,.12,-.63+i*.42],c.wood,{round:.01});
    for(const dx of [-.5,.5])k.box([.12,.12,1.6],[dx,0,0],c.woodDark,{round:.01});
    k.box([.95,.62,.7],[0,.19,-.38],0xd9a873,{round:.02}).box([.97,.05,.12],[0,.79,-.38],c.cream,{round:0}).box([.8,.5,.62],[-.05,.19,.4],c.steel,{round:.04}).box([.6,.42,.5],[.02,.82,-.36],0xd9a873,{round:.02,rotate:[0,.3,0]});
  });
  // Behind the far walls only what stands tall or beside a passage shows.
  for(const [x,y] of [[8.8,.98],[18.7,.98],[.98,7.4],[.98,18.4]])planter(x,y);
  crate(12.9,.98,c.violet,.9);crate(23,.98,c.orange,.9);
  // The two open sides, seen from the front.
  planter(30.05,2.3);pallet(30.05,4.3);topiary(30.05,6.6);planter(30.05,13.4);barrel(29.95,15,c.teal);barrel(30.2,15.6,c.amber);flowers(30.05,17.9,Math.PI/2);
  topiary(2,20);flowers(4,20.02);trolley(6.2,20);planter(8.5,20);planter(14,20);topiary(18.4,20);planter(22.9,20);bins(24.9,20);drum(26.7,20);flowers(28.6,20.02);
  // A place to sit and a round table with a chart of the world below, on the open edge below the lounge.
  const bench=gridToWorld(16.2,20),table=gridToWorld(12.3,20);
  k.pool('shadow',3.2,1.7,bench.x,bench.z);
  for(const x of [-.95,.95])k.box([.16,.42,.6],[bench.x+x,0,bench.z],c.steelDark,{round:.03});
  for(let i=0;i<3;i++)k.box([2.5,.08,.2],[bench.x,.42,bench.z-.23+i*.23],c.wood,{round:.02});
  k.pool('shadow',2.4,2.4,table.x,table.z).tube(.5,.66,.12,[table.x,0,table.z],c.hullDark,{sides:28}).tube(.2,.34,.62,[table.x,.12,table.z],c.steel).tube(.62,.5,.14,[table.x,.74,table.z],c.hullLight,{sides:28})
    .tube(.5,.5,.02,[table.x,.89,table.z],c.cyan,{surface:'glow',sides:28}).pool('light',3.4,3.4,table.x,table.z,0x7ff0e6);
}

/** Floor signs, drawn like the letters on the walls. */
const icons:Record<RoomId,string[]>={
  development:['..#...#..','.#...#.#.','#....#..#','.#..#..#.','..#.#.#..'],
  research:['.#####.','..#.#..','..#.#..','.#...#.','.#####.','#######','#######'],
  review:['......##','.....##.','##..##..','.####...','..##....'],
  meeting:['.#######.','#########','##.#.#.##','#########','.#######.','..##.....','..#......'],
  lounge:['.#..#...','..#..#..','######..','######.#','########','######..','.####...'],
  operations:['...#...','.#####.','.##.##.','##...##','.##.##.','.#####.','...#...']
};

type Side={cells:[number,number][];turn:number;far:boolean;tall:boolean};

/** Floor and partitions of one room. Far walls carry glass; near walls stay low so workers show. */
export function roomShell(id:RoomId,[left,top,right,bottom]:[number,number,number,number]){
  const theme=roomTheme[id],k=new Kit(roomIndex(id));
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const at=gridToWorld(x,y);
    const tile=(x0:number,x1:number,z0:number,z1:number,hex:number,gap=.05)=>
      k.box([x1-x0-gap,.06,z1-z0-gap],[at.x+(x0+x1)/2,-.06,at.z+(z0+z1)/2],hex,{round:0});
    const h=CELL/2;
    if(doors.has(y*columns+x)){tile(-h,h,-h,h,theme.accent);continue;}
    // Walls run through the middle of boundary cells: room floor inside, deck plate outside.
    const x0=x===left?0:-h,x1=x===right?0:h,z0=y===top?0:-h,z1=y===bottom?0:h;
    if(x===left)tile(-h,0,-h,h,c.floor);
    if(x===right)tile(0,h,-h,h,c.floor);
    if(y===top)tile(x0,x1,-h,0,c.floor);
    if(y===bottom)tile(x0,x1,0,h,c.floor);
    if(id==='lounge')for(let i=0;i<3;i++){
      const a=Math.max(z0,-h+i*CELL/3),b=Math.min(z1,-h+(i+1)*CELL/3);
      if(b-a>.1)tile(x0,x1,a,b,(x*3+y*5+i)%4?theme.floor:theme.floorAlt,.025);
    }else tile(x0,x1,z0,z1,(x+y)%2?theme.floor:theme.floorAlt);
  }
  // A sign on the floor of every doorway shows what the room is for.
  const openings=officeMap.doors.map(cell=>[cell%columns,Math.floor(cell/columns)]).filter(([x,y])=>x>=left&&x<=right&&y>=top&&y<=bottom);
  for(const [x,y] of openings){
    // Doorways are two cells wide; the sign sits on their middle, drawn once.
    const next=openings.find(([a,b])=>(a===x+1&&b===y)||(a===x&&b===y+1));
    if(next){const at=gridToWorld((x+next[0])/2,(y+next[1])/2);k.icon(icons[id],at.x,at.z,1.5,c.cream);}
  }
  const middle=gridToWorld((left+right)/2,(top+bottom)/2);
  k.pool('light',(right-left)*CELL*1.15,(bottom-top)*CELL*1.15,middle.x,middle.z,theme.light);

  k.inked=true;
  const line=(from:number,to:number)=>Array.from({length:to-from+1},(_,i)=>from+i);
  const sides:Side[]=[
    {cells:line(left,right).map(x=>[x,top]),turn:0,far:true,tall:top===2},
    {cells:line(top,bottom).map(y=>[left,y]),turn:Math.PI/2,far:true,tall:left===2},
    {cells:line(left,right).map(x=>[x,bottom]),turn:0,far:false,tall:false},
    {cells:line(top,bottom).map(y=>[right,y]),turn:Math.PI/2,far:false,tall:false}
  ];
  for(const side of sides){
    let run:[number,number][]=[];
    for(const cell of [...side.cells,null]){
      if(cell&&!doors.has(cell[1]*columns+cell[0])){run.push(cell);continue;}
      if(run.length)wall(k,run,side,theme.accent,theme.glow);
      run=[];
    }
  }
  decorate(k,id,[left,top,right,bottom]);
  return k;
}

function wall(k:Kit,run:[number,number][],side:Side,accent:number,glow:number){
  const first=run[0],last=run[run.length-1],center=gridToWorld((first[0]+last[0])/2,(first[1]+last[1])/2);
  const vertical=side.turn!==0,ends=side.cells;
  const corner=(cell:[number,number])=>cell===ends[0]||cell===ends[ends.length-1];
  // Corner cells stop at the wall axis, door ends reach the edge of their cell.
  const start=corner(first)?-THICK/2:-CELL/2,stop=corner(last)?THICK/2:CELL/2;
  const length=(run.length-1)*CELL+stop-start,shift=(start+stop)/2;
  const height=side.tall?TALL:LOW;
  // Turning +90° about Y maps local +X to world -Z, so a vertical run is offset the other way.
  k.at(center.x+(vertical?0:shift),0,center.z+(vertical?shift:0),side.turn,()=>{
    k.pool('shadow',length+1,1.9,0,0);
    if(side.tall)k.gloss(length-.5,3.4,THICK/2,glow,2.98);else k.gloss(length,1.2,THICK/2,accent,height-.04);
    k.box([length+.06,.12,THICK+.08],[0,0,0],c.steelDark,{round:.02}).box([length,height-.18,THICK],[0,.1,0],side.tall?c.wall:c.wallShade,{round:.02})
      .box([length+.05,.12,THICK+.07],[0,height-.1,0],accent,{round:.03});
    if(side.tall)dressing(k,length,accent,glow);
    else if(side.far){
      k.box([length-.1,.95,.05],[0,LOW,0],0xbfe8ff,{surface:'glass',round:0}).box([length,.05,.09],[0,LOW+.95,0],accent,{round:0});
      for(let i=0;i<=Math.round(length/3.2);i++)k.box([.06,.97,.08],[-length/2+.05+i*(length-.1)/Math.max(1,Math.round(length/3.2)),LOW,0],c.steel,{round:0});
    }
  });
  // Door posts sit in the wall cell and mark the opening.
  for(const [cell,sign] of [[first,-1],[last,1]] as const){
    if(corner(cell))continue;
    const at=gridToWorld(...cell),d=sign*(CELL/2-.1);
    const x=at.x+(vertical?0:d),z=at.z+(vertical?d:0);
    k.box([.32,1.3,.32],[x,0,z],c.cream,{round:.05}).box([.36,.12,.36],[x,1.28,z],accent,{round:.04}).box([.2,.1,.2],[x,1.4,z],glow,{surface:'glow',round:.03});
  }
}

/** Skirting and a light strip that washes down the wall. Each room hangs its own pieces in decor.ts. */
function dressing(k:Kit,length:number,accent:number,glow:number){
  k.box([length-.3,.5,.05],[0,.14,.11],accent,{round:.02}).box([length-.5,.06,.08],[0,2.98,.13],glow,{surface:'glow',round:0});
  k.wash(length*1.1,2.6,[0,2.85,.105],glow);
}
