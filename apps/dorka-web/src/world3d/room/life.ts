import * as THREE from 'three';
import {CELL,cellToWorld,gridToWorld,officeMap,roomRects,seats,type Ground,type RoomId} from './map.ts';
import {Kit,type Materials} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';
import {DESK_EDGE,DESK_TOP} from './furniture.ts';

/** Small things that move on their own: a cleaning robot, passing shuttles, and doors and desks that light up. */
export type Life={group:THREE.Group;step(at:Ground):void;work(at:Ground):void;update(dt:number,time:number):void;dispose():void};

const DOOR_FADE=1.1,DESK_FADE=1.6;

/** Tiles that flash and fade. An instance colour is the light level, so a dark tile adds nothing. */
class Lights{
  readonly mesh:THREE.InstancedMesh;
  private readonly spots:{x:number;z:number;tint:THREE.Color}[];
  private readonly levels:number[];
  private readonly reach:number;
  private readonly fade:number;
  private readonly tint=new THREE.Color();
  constructor(name:string,tile:THREE.BufferGeometry,spots:{x:number;z:number;glow:number;at:THREE.Matrix4}[],reach:number,fade:number){
    const shine=new THREE.MeshBasicMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,vertexColors:tile.hasAttribute('color')});
    this.mesh=new THREE.InstancedMesh(tile,shine,spots.length);
    this.mesh.name=name;this.mesh.renderOrder=2;
    this.spots=spots.map(({x,z,glow})=>({x,z,tint:new THREE.Color(glow)}));
    this.levels=spots.map(()=>0);this.reach=reach;this.fade=fade;
    spots.forEach(({at},i)=>{this.mesh.setMatrixAt(i,at);this.mesh.setColorAt(i,this.tint.setRGB(0,0,0));});
  }
  touch(at:Ground){this.spots.forEach((s,i)=>{if(Math.hypot(s.x-at.x,s.z-at.z)<this.reach)this.levels[i]=1;});}
  update(dt:number){
    let changed=false;
    this.levels.forEach((level,i)=>{
      if(level<=0)return;
      this.mesh.setColorAt(i,this.tint.copy(this.spots[i].tint).multiplyScalar(level*level*.75));
      this.levels[i]=Math.max(0,level-dt/this.fade);
      if(this.levels[i]===0)this.mesh.setColorAt(i,this.tint.setRGB(0,0,0));
      changed=true;
    });
    if(changed)this.mesh.instanceColor!.needsUpdate=true;
  }
  dispose(){this.mesh.geometry.dispose();(this.mesh.material as THREE.Material).dispose();this.mesh.dispose();}
}

export function createLife(materials:Materials):Life{
  const group=new THREE.Group();
  group.name='life';

  const bot=new Kit();
  bot.inked=true;
  bot.tube(.42,.46,.2,[0,.06,0],c.white,{sides:28}).tube(.3,.36,.09,[0,.26,0],c.steelDark,{sides:28}).tube(.12,.12,.05,[0,.35,0],c.cyan,{surface:'glow'})
    .box([.34,.08,.06],[0,.14,.42],c.dark,{round:.02});
  for(const x of [-.08,.08])bot.box([.06,.05,.02],[x,.155,.455],c.cyan,{surface:'glow',round:0});
  for(const x of [-.38,.38])bot.tube(.13,.13,.03,[x,.02,.26],c.amber,{sides:10});
  // Headlights on the floor ahead of it.
  bot.pool('light',1.5,2.6,0,1.3,c.white).pool('light',.9,1.8,0,1.1,c.cyan);
  const robot=bot.build(materials,'robot');
  // The robot stays on the outer edge, which no worker route uses.
  const corner=gridToWorld(30.75,20.75),start=gridToWorld(1,20.75),end=gridToWorld(30.75,1.1);
  // It drives to a stop, turns on the spot and goes on: along the front, round the corner, to the end and back.
  const SPEED=1.3,TURN=1.4,{PI}=Math;
  const stops=[{...start,face:PI/2},{...corner,face:PI},{...end,x:corner.x,face:2*PI},{...corner,face:1.5*PI}].map((from,i,all)=>{
    const to=all[(i+1)%4];
    return {from,to,drive:Math.hypot(to.x-from.x,to.z-from.z)/SPEED};
  });
  const turns=[PI/2,PI,-PI/2,PI],lap=stops.reduce((sum,{drive})=>sum+drive+TURN,0),ease=(t:number)=>t*t*(3-2*t);
  const place=(time:number)=>{
    let t=(time+20)%lap,leg=0;
    while(t>=stops[leg].drive+TURN)t-=stops[leg++].drive+TURN;
    const {from,to,drive}=stops[leg],along=Math.min(1,t/drive),turned=ease(Math.max(0,t-drive)/TURN);
    robot.position.set(from.x+(to.x-from.x)*along,0,from.z+(to.z-from.z)*along);
    robot.rotation.y=from.face+turns[leg]*turned+Math.sin(time*2)*.06;
  };

  const ship=(hull:number,stripe:number)=>{
    const k=new Kit();
    k.inked=true;
    k.box([1.5,.9,3.4],[0,-.45,0],hull,{round:.35}).box([1.1,.5,1],[0,.25,.75],c.hullDark,{round:.2}).box([1.54,.16,2.6],[0,-.1,-.2],stripe,{round:.05});
    for(const x of [-1,1])k.box([1.1,.12,1.3],[x*1.1,-.2,-.8],stripe,{round:.05}).tube(.26,.3,1.2,[x*1.5,-.65,-1],c.steel,{rotate:[Math.PI/2,0,0]}).ball(.27,[x*1.5,-.05,-1.65],c.cyan,{surface:'glow',detail:1});
    k.box([.7,.4,.06],[0,.05,-1.7],c.cyan,{surface:'glow',round:.02});
    return k.build(materials,'shuttle');
  };
  // Flight paths are given on the default view: metres right, metres up, behind the deck.
  const sky=(right:number,up:number)=>new THREE.Vector3(1,0,-1).multiplyScalar(right/Math.SQRT2)
    .addScaledVector(new THREE.Vector3(-1,2,-1),up/Math.sqrt(6)).addScaledVector(new THREE.Vector3(1,1,1),-18);
  const flights=[
    {node:ship(c.cream,c.coral),from:sky(-58,-11),to:sky(58,-16),period:34,offset:6},
    {node:ship(c.steel,c.amber),from:sky(58,9),to:sky(-58,22),period:47,offset:29}
  ];
  for(const {node,from,to} of flights){node.position.copy(from);node.lookAt(to);node.traverse(n=>{n.castShadow=n.receiveShadow=false;});}
  group.add(robot,...flights.map(f=>f.node));

  const doors=new Lights('doors',new THREE.PlaneGeometry(CELL-.05,CELL-.05).rotateX(-Math.PI/2),officeMap.doors.map(cell=>{
    const column=cell%officeMap.columns,row=Math.floor(cell/officeMap.columns),at=gridToWorld(column,row);
    const {id}=roomRects.find(({rect:[l,t,r,b]})=>column>=l&&column<=r&&row>=t&&row<=b)!;
    return {...at,glow:roomTheme[id].glow,at:new THREE.Matrix4().makeTranslation(at.x,.04,at.z)};
  }),CELL*1.25,DOOR_FADE);
  // Laptop light on the desk while someone works there: bright in the middle, gone at the rim.
  const spot=new THREE.CircleGeometry(1,28).rotateX(-Math.PI/2);
  spot.setAttribute('color',new THREE.Float32BufferAttribute(Array.from({length:spot.getAttribute('position').count*3},(_,i)=>i<3?.65:0),3));
  const desks=new Lights('desks',spot,seats.filter(s=>s.room!=='lounge'&&s.use===undefined).map(({room,cell,heading})=>{
    const {x,z}=cellToWorld(cell);
    return {x,z,glow:roomTheme[room as RoomId].glow,at:new THREE.Matrix4().makeRotationY(heading).setPosition(x,0,z)
      .multiply(new THREE.Matrix4().makeTranslation(0,DESK_TOP+.05,DESK_EDGE+.42)).scale(new THREE.Vector3(.95,1,.4))};
  }),.3,DESK_FADE);
  group.add(doors.mesh,desks.mesh);

  const life:Life={
    group,
    step(at){doors.touch(at);},
    work(at){desks.touch(at);},
    update(dt,time){
      place(time);
      for(const {node,from,to,period,offset} of flights){
        const t=((time+period-offset)%period)/16;
        node.visible=t<1;
        node.position.lerpVectors(from,to,t);
        node.position.y+=Math.sin(time*1.1)*.4;
      }
      doors.update(dt);desks.update(dt);
    },
    dispose(){doors.dispose();desks.dispose();}
  };
  life.update(0,0);
  return life;
}
