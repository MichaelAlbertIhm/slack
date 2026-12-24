import {CELL,gridToWorld,officeMap,roomIndex,roomRects,type RoomId} from './map.ts';
import {Kit} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';
import {plant} from './furniture.ts';

const {columns,rows}=officeMap;
const LOW=.93,TALL=3.3,THICK=.2;
const doors=new Set(officeMap.doors);
const corridor=(x:number,y:number)=>y>=1&&y<rows-1&&x>=1&&x<columns-1&&((y>=9&&y<=13)||[10,11,20,21].includes(x));
const width=columns*CELL,depth=rows*CELL;

/** Deck plate, floor tiles, outer hull and cargo: everything that belongs to no single room. */
export function deck(){
  const k=new Kit();
  k.box([width+.9,.5,depth+.9],[0,-.58,0],c.hull,{round:.12}).box([width,.04,depth],[0,-.082,0],c.groove,{round:0});
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    if(roomRects.some(({rect:[l,t,r,b]})=>x>=l&&x<=r&&y>=t&&y<=b))continue;
    const at=gridToWorld(x,y),path=corridor(x,y);
    k.box([CELL-.05,.06,CELL-.05],[at.x,-.06,at.z],path?((x+y)%2?c.corridor:0x567090):((x*5+y*3)%4?c.floor:c.floorAlt),{round:0});
  }
  // Guide lights along the main corridor.
  for(const row of [8.5,13.5])for(let x=1;x<columns-1;x++){
    if(doors.has((row<10?8:14)*columns+x)||[10,11,20,21].includes(x))continue;
    const at=gridToWorld(x,row);
    k.box([.9,.03,.07],[at.x,0,at.z+(row<10?.12:-.12)],c.cyan,{surface:'glow',round:0});
  }
  k.pool('light',width*1.05,11,0,gridToWorld(0,11).z,0x5f86c8);

  // Rear hull on the two far sides, with windows to space. It stands behind every walkable cell.
  const north=-depth/2-.1,west=-width/2-.1,height=4.6;
  const hullWall=(length:number)=>{
    k.box([length,height,.4],[0,-.1,0],c.hull,{round:.06}).box([length+.2,.24,.62],[0,height-.1,0],c.trim,{round:.08}).box([length,.5,.5],[0,0,.03],c.hullDark);
    const bays=Math.round(length/4.8),bay=length/bays;
    for(let i=0;i<bays;i++){
      const x=-length/2+bay*(i+.5);
      k.box([bay-.9,2.5,.1],[x,1.25,.19],c.hullDark,{round:.05}).screen(bay-1.2,2.2,[x,2.5,.25],c.cyan,'space')
        .box([bay-1.6,.06,.08],[x,4.02,.23],c.cyan,{surface:'glow',round:0}).box([.36,height-.2,.62],[x-bay/2,-.05,.06],c.hullLight,{round:.08});
      k.box([.07,2.2,.05],[x,1.4,.27],c.hullLight,{round:0});
    }
    k.box([.36,height-.2,.62],[length/2,-.05,.06],c.hullLight,{round:.08});
  };
  k.at(0,0,north,0,()=>hullWall(width)).at(west,0,0,Math.PI/2,()=>hullWall(depth));

  // The two near sides show the ship's edge.
  const rim=(length:number)=>{
    k.box([length+.6,.22,.34],[0,-.02,0],c.trim,{round:.08}).box([length,1.5,.5],[0,-2,-.2],c.hullDark,{round:.1}).box([length-1,.05,.05],[0,-.4,.13],c.cyan,{surface:'glow',round:0});
    for(let i=0;i<length/3.2-1;i++){
      const x=-length/2+3.2*(i+.75);
      k.box([2.5,.9,.12],[x,-1.72,.06],i%3?c.hull:c.hullLight,{round:.05});
      if(i%3===0)for(const dx of [-.6,0,.6])k.box([.34,.1,.05],[x+dx,-1.32,.13],c.amber,{surface:'glow',round:0});
    }
  };
  k.at(0,0,depth/2+.2,0,()=>rim(width)).at(width/2+.2,0,0,Math.PI/2,()=>rim(depth));

  cargo(k);
  return k;
}

/** Crates and planters stand only on cells outside the rooms and corridors. */
function cargo(k:Kit){
  const crate=(x:number,y:number,hex:number,size=1)=>{
    const at=gridToWorld(x,y);
    k.pool('shadow',size*1.9,size*1.9,at.x,at.z).box([size,size*.8,size],[at.x,0,at.z],hex,{round:.07})
      .box([size*1.03,.09,size*1.03],[at.x,size*.52,at.z],c.dark,{round:.02}).box([size*.3,size*.16,.03],[at.x,size*.22,at.z+size*.5],c.cream,{round:0});
  };
  const planter=(x:number,y:number)=>{
    const at=gridToWorld(x,y);
    k.pool('shadow',1.8,1.8,at.x,at.z).tube(.46,.36,.55,[at.x,0,at.z],c.cream);
    plant(k,at.x,.5,at.z,.85);
  };
  for(const [x,y] of [[2.2,.7],[8.8,.7],[13,.7],[18.7,.7],[23,.7],[29.6,.7],[.7,3],[.7,7.4],[.7,15],[.7,20.6]])planter(x,y);
  crate(4.4,.75,c.orange);crate(5.2,.7,c.teal,.8);crate(15,.75,c.violet);crate(15.9,.7,c.amber,.8);crate(26,.75,c.teal);crate(27,.7,c.coral,.85);
  crate(.75,17,c.amber);crate(.7,17.9,c.steel,.8);crate(.75,5,c.lilac,.9);
  crate(30.4,4,c.orange,.9);crate(30.4,5,c.steel,.8);planter(30.4,7.6);planter(30.4,2.4);crate(30.4,17,c.teal,.9);planter(30.4,20.5);planter(30.4,15);
  for(const x of [3,8.4,13,18.4,23,28.4])planter(x,22.4);
  crate(5,22.45,c.steel,.8);crate(5.8,22.4,c.orange,.9);crate(16,22.4,c.lilac,.9);crate(25.4,22.4,c.amber,.9);crate(26.3,22.45,c.teal,.8);
}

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
  const middle=gridToWorld((left+right)/2,(top+bottom)/2);
  k.pool('light',(right-left)*CELL*1.15,(bottom-top)*CELL*1.15,middle.x,middle.z,theme.light);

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

/** Wall panels on the tall walls. They stay within 0.25 m of the wall. */
function dressing(k:Kit,length:number,accent:number,glow:number){
  const bays=Math.max(2,Math.round(length/2.8)),bay=length/bays;
  k.box([length-.3,.5,.05],[0,.14,.11],accent,{round:.02}).box([length-.5,.06,.08],[0,2.98,.13],glow,{surface:'glow',round:0});
  for(let i=0;i<bays;i++){
    const x=-length/2+bay*(i+.5);
    if(i%2===0)k.box([bay*.66,1.25,.08],[x,1.35,.12],c.dark,{round:.03}).screen(bay*.66-.14,1.11,[x,1.975,.168],glow,i%4?'blueprint':'code');
    else{
      k.box([bay*.6,.07,.26],[x,1.5,.2],c.wood,{round:.02}).box([bay*.6,.07,.26],[x,2.2,.2],c.wood,{round:.02});
      [c.coral,c.cream,c.teal,c.amber,c.lilac].forEach((hex,n)=>k.box([.1,.36+n%2*.08,.16],[x-.45+n*.13,1.57,.2],hex,{round:.01}));
      k.tube(.1,.08,.16,[x+.45,1.57,.21],c.cream,{sides:12}).ball(.15,[x+.45,1.84,.21],c.leaf).box([.4,.3,.05],[x-.2,2.27,.2],accent,{round:.02}).ball(.12,[x+.4,2.39,.2],c.amber);
    }
  }
}
