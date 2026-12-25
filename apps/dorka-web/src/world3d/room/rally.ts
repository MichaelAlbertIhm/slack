import * as THREE from 'three';
import {Kit} from './kit.ts';
import {cellToWorld,places} from './map.ts';
import {color as c} from './palette.ts';

/** The table for two. Sizes follow the `pingpong` clip, times the actor scale of 1.75. */
export const TABLE={length:3,width:1.5,top:.735,net:.14};
/** Where the bat meets the ball, from the feet of a player: height, metres ahead, metres to their right. */
const HIT={up:1.015,ahead:.735,right:.385};
/** The ball bounces on the other half after this part of its way. */
const BOUNCE=.66,RADIUS=.1,FLIGHT=.55;

export function pingpong(k:Kit){
  const {length,width,top,net}=TABLE;
  k.pool('shadow',4.2,2.7,0,0);
  for(const x of [-1,1])k.box([.1,top-.1,.1],[x*1.05,0,-.5],c.steelDark,{surface:'metal',round:0}).box([.1,top-.1,.1],[x*1.05,0,.5],c.steelDark,{surface:'metal',round:0}).box([.08,.08,1],[x*1.05,.2,0],c.steelDark,{surface:'metal',round:0,outline:false});
  k.box([length,.1,width],[0,top-.1,0],c.teal,{round:.02});
  const line=(w:number,d:number,x:number,z:number)=>k.box([w,.008,d],[x,top,z],c.white,{round:0,outline:false});
  for(const s of [-1,1])line(length-.04,.045,0,s*(width/2-.045)),line(.045,width-.04,s*(length/2-.045),0);
  line(length-.1,.02,0,0);
  k.box([.03,net,width+.16],[0,top,0],c.steelDark,{round:0,outline:false}).box([.045,.035,width+.18],[0,top+net-.02,0],c.white,{round:0,outline:false});
  for(const s of [-1,1])k.box([.07,net+.12,.07],[0,top-.08,s*(width/2+.08)],c.dark,{round:0});
}

/** The ball of a rally. It waits beside the net while nobody plays. */
export function createRally(materials:Parameters<Kit['build']>[0]){
  const group=new THREE.Group(),kit=new Kit(-1),shade=new Kit(-1);
  group.name='rally';
  kit.inked=true;
  kit.ball(RADIUS,[0,0,0],c.warm,{detail:1});
  shade.pool('shadow',.34,.34,0,0);
  const ball=kit.build(materials,'ball'),under=shade.build(materials,'ball-shadow');
  group.add(ball,under);
  const two=places.filter(p=>p.use==='pingpong').sort((a,b)=>a.cell-b.cell);
  const hits=two.map(({cell,heading})=>{
    const at=cellToWorld(cell),sin=Math.sin(heading),cos=Math.cos(heading);
    return new THREE.Vector3(at.x+sin*HIT.ahead-cos*HIT.right,HIT.up,at.z+cos*HIT.ahead+sin*HIT.right);
  });
  const middle=two.length?cellToWorld(two[0].cell).x+(cellToWorld(two[1].cell).x-cellToWorld(two[0].cell).x)/2:0;
  const floor=TABLE.top+RADIUS;
  /** Share of one loop: at 0 the player on the lower cell hits, at .5 the other one. Null lets the ball rest. */
  const set=(share:number|null)=>{
    if(!two.length){group.visible=false;return;}
    if(share===null)ball.position.set(middle+.3,floor,hits[0].z-.75);
    else{
      const turn=((share%1)+1)%1*2,from=hits[Math.floor(turn)],to=hits[1-Math.floor(turn)],go=turn%1;
      ball.position.lerpVectors(from,to,go);
      // Over the net and down, then up again to the other bat.
      const first=go<BOUNCE,part=first?go/BOUNCE:(go-BOUNCE)/(1-BOUNCE),rise=first?FLIGHT:.06;
      ball.position.y=(first?from.y+(floor-from.y)*part:floor+(to.y-floor)*part)+rise*4*part*(1-part);
    }
    under.position.set(ball.position.x,TABLE.top-.01,ball.position.z);
    under.visible=Math.abs(ball.position.x-middle)<TABLE.length/2-.1;
  };
  set(null);
  return {group,set,ball};
}
