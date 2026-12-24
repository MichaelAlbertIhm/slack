import * as THREE from 'three';
import {CELL,gridToWorld,officeMap,roomRects,type Ground} from './map.ts';
import {Kit,type Materials} from './kit.ts';
import {color as c,roomTheme} from './palette.ts';

/** Small things that move on their own: a cleaning robot, passing shuttles, and doors that light up. */
export type Life={group:THREE.Group;step(at:Ground):void;update(dt:number,time:number):void;dispose():void};

const DOOR_FADE=1.1;

export function createLife(materials:Materials):Life{
  const group=new THREE.Group();
  group.name='life';

  const bot=new Kit();
  bot.inked=true;
  bot.tube(.42,.46,.2,[0,.06,0],c.white,{sides:28}).tube(.3,.36,.09,[0,.26,0],c.steelDark,{sides:28}).tube(.12,.12,.05,[0,.35,0],c.cyan,{surface:'glow'})
    .box([.34,.08,.06],[0,.14,.42],c.dark,{round:.02});
  for(const x of [-.08,.08])bot.box([.06,.05,.02],[x,.155,.455],c.cyan,{surface:'glow',round:0});
  for(const x of [-.38,.38])bot.tube(.13,.13,.03,[x,.02,.26],c.amber,{sides:10});
  const robot=bot.build(materials,'robot');
  // The robot stays on the outer edge, which no worker route uses.
  const corner=gridToWorld(31.1,23.1),start=gridToWorld(1,23.1),end=gridToWorld(31.1,1);
  const first=corner.x-start.x,second=corner.z-end.z,SPEED=1.3,lap=(first+second)*2/SPEED;
  const place=(time:number)=>{
    const phase=(time+20)%lap,back=phase>lap/2,along=(back?lap-phase:phase)*SPEED;
    const onFront=along<first;
    robot.position.set(onFront?start.x+along:corner.x,0,onFront?corner.z:corner.z-(along-first));
    robot.rotation.y=(onFront?Math.PI/2:Math.PI)+(back?Math.PI:0)+Math.sin(time*2)*.06;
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

  // One additive tile per door cell. Its instance colour is the light level.
  const tile=new THREE.PlaneGeometry(CELL-.05,CELL-.05).rotateX(-Math.PI/2);
  const shine=new THREE.MeshBasicMaterial({transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
  const doors=new THREE.InstancedMesh(tile,shine,officeMap.doors.length),levels=officeMap.doors.map(()=>0);
  const cells=officeMap.doors.map(cell=>{
    const column=cell%officeMap.columns,row=Math.floor(cell/officeMap.columns);
    const {id}=roomRects.find(({rect:[l,t,r,b]})=>column>=l&&column<=r&&row>=t&&row<=b)!;
    return {...gridToWorld(column,row),tint:new THREE.Color(roomTheme[id].glow)};
  });
  const tint=new THREE.Color();
  cells.forEach(({x,z},i)=>{doors.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x,.04,z));doors.setColorAt(i,tint.setRGB(0,0,0));});
  doors.name='doors';doors.renderOrder=2;
  group.add(doors);

  const life:Life={
    group,
    step(at){cells.forEach((cell,i)=>{if(Math.hypot(cell.x-at.x,cell.z-at.z)<CELL*1.25)levels[i]=1;});},
    update(dt,time){
      place(time);
      for(const {node,from,to,period,offset} of flights){
        const t=((time+period-offset)%period)/16;
        node.visible=t<1;
        node.position.lerpVectors(from,to,t);
        node.position.y+=Math.sin(time*1.1)*.4;
      }
      let changed=false;
      levels.forEach((level,i)=>{
        if(level<=0)return;
        doors.setColorAt(i,tint.copy(cells[i].tint).multiplyScalar(level*level*.75));
        levels[i]=Math.max(0,level-dt/DOOR_FADE);
        if(levels[i]===0)doors.setColorAt(i,tint.setRGB(0,0,0));
        changed=true;
      });
      if(changed)doors.instanceColor!.needsUpdate=true;
    },
    dispose(){tile.dispose();shine.dispose();doors.dispose();}
  };
  life.update(0,0);
  return life;
}
