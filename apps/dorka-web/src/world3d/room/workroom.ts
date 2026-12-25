import * as THREE from 'three';
import {gridToWorld,officeMap,roomIndex,roomRects,seats,places,cellToWorld,type RoomId} from './map.ts';
import {Kit,type Materials} from './kit.ts';
import {backdropMaterial,glossMaterial,glowMaterial,noiseTexture,poolMaterial,roomUniforms,screenMaterial,solidMaterials} from './materials.ts';
import {furniture,workplace,type Moving} from './furniture.ts';
import {createRally} from './rally.ts';
import {stations,type Station} from './stations.ts';
import {details} from './details.ts';
import {deck,deckSpots,roomShell} from './shell.ts';
import {arrange,seedOfDay} from './arrange.ts';
import {rugSpots,taken} from './decor.ts';
import {pieces} from '../furniture/index.ts';
import {color as c,roomTheme} from './palette.ts';
import {Effects} from './effects.ts';
import {createLife} from './life.ts';
import {CameraRig} from './camera.ts';

export type WorkroomOptions={quality?:'high'|'low';reducedMotion?:boolean;
  /** Hour of the day, 0 to 24, for the world below. Left out, it follows the viewer's clock. */
  hour?:number;
  /** Seed for the furnishing. Left out, it changes with the viewer's calendar day. */
  furnishing?:number};
export type Workroom={
  group:THREE.Group;rig:CameraRig;camera:THREE.OrthographicCamera;effects:Effects;
  /** 0 is a quiet room, 1 is a room with people working in it. */
  setRoomActivity(roomId:string,level:number):void;
  /** The cells of all stations where somebody is busy right now. What stands there responds until the next call. */
  setUsed(cells:ReadonlySet<number>):void;
  /** Where the ball of the table tennis is, as a share of the `pingpong` loop of the player on the lower cell. The other one plays 1/16 of the loop later. Null while nobody plays. */
  setRally(share:number|null):void;
  setReducedMotion(reduced:boolean):void;
  update(dt:number):void;dispose():void;
};

/** Seconds that a room celebrates a finished task. */
/** A station and how much it is in use. */
type Busy={cell:number;level:number;due:number;station:Station;at:{x:number;z:number};heading:number};
const CHEER=1.8;
const roomAt=(column:number,row:number)=>roomRects.find(({rect:[l,t,r,b]})=>column>=l&&column<=r&&row>=t&&row<=b)?.id;

const roomUnder=(at:{x:number;z:number})=>roomRects.findIndex(({rect:[l,t,r,b]})=>{const a=gridToWorld(l,t),z=gridToWorld(r,b);return at.x>=a.x&&at.x<=z.x&&at.z>=a.z&&at.z<=z.z;});

/** The whole environment: deck, six rooms, lights, backdrop, camera and effects. No files are fetched. */
export function createWorkroom({quality='high',reducedMotion=false,hour,furnishing=seedOfDay()}:WorkroomOptions={}):Workroom{
  const rooms=roomRects.length,uniforms=roomUniforms(rooms);
  const materials:Materials={...solidMaterials(uniforms,rooms),glow:glowMaterial(uniforms,rooms),screen:screenMaterial(uniforms,rooms),
    light:poolMaterial(uniforms,rooms,'light'),gloss:glossMaterial(uniforms,rooms),shadow:poolMaterial(uniforms,rooms,'shadow')};
  const group=new THREE.Group();
  group.name='workroom';

  const noise=noiseTexture(),backdrop=new THREE.Mesh(new THREE.PlaneGeometry(2,2),backdropMaterial(uniforms,noise));
  backdrop.name='backdrop';backdrop.frustumCulled=false;backdrop.renderOrder=-10;
  group.add(backdrop);
  const placed=arrange(pieces,taken,deckSpots,furnishing,rugSpots),plate=deck(placed.filter(p=>!p.room));

  // Moving parts sit in their own group, as 'life' does, so a still render can hide both by name.
  const machines=new THREE.Group();
  machines.name='machines';
  group.add(machines);
  const moving:{node:THREE.Group;part:Moving;room:number;busy?:Busy}[]=[],busies:Busy[]=[];
  /** Moving parts of one piece, each in a pivot of its own; poses are given in the frame of the piece. */
  const add=(parts:Moving[],room:number,name:string,at:{x:number;z:number},heading=0,busy?:Busy)=>{
    const frame=new THREE.Group(),nodes:THREE.Group[]=[];
    frame.position.set(at.x,0,at.z);frame.rotation.y=heading;machines.add(frame);
    for(const part of parts){
      const kit=new Kit(room);
      kit.inked=true;
      part.build(kit);
      const node=kit.build(materials,`${name}-${nodes.length}`);
      node.position.set(...part.at);
      (part.parent===undefined?frame:nodes[part.parent]).add(node);
      nodes.push(node);moving.push({node,part,room,busy});
    }
  };
  const shells=new Map(roomRects.map(({id,rect})=>[id,roomShell(id,rect,placed.filter(p=>p.room===id))] as const));
  officeMap.furniture.forEach(({asset,cell:[column,row]},index)=>{
    const piece=furniture[asset],at=gridToWorld(column,row);
    if(!piece)throw new Error('No 3D model for '+asset);
    const id=roomAt(column,row);
    if(!id){plate.at(at.x,0,at.z,0,()=>piece.build(plate,c.cyan));return;}
    const {glow}=roomTheme[id];
    const shell=shells.get(id)!;
    shell.inked=true;
    shell.at(at.x,0,at.z,0,()=>piece.build(shell,glow));
    if(piece.moving)add(piece.moving(glow),roomIndex(id),`${asset}-${index}`,at);
  });
  for(const {room,part} of details()){
    const index=room?roomIndex(room):-1,kit=new Kit(index);
    part.build(kit);
    const node=kit.build(materials,`detail-${moving.length}`);
    node.position.set(...part.at);machines.add(node);
    moving.push({node,part,room:index});
  }
  for(const {room,cell,heading,use} of [...seats,...places]){
    const station=use===undefined?undefined:stations[use];
    if(!station&&(use!==undefined||room==='lounge'))continue; // the sofa is a map piece
    const shell=shells.get(room as RoomId)!,at=cellToWorld(cell),{accent,glow}=roomTheme[room as RoomId];
    shell.inked=true;
    shell.at(at.x,0,at.z,heading,()=>station?station.build(shell,accent,glow):workplace(shell,accent,glow));
    if(!station)continue;
    const busy:Busy={cell,level:0,due:0,station,at,heading};
    busies.push(busy);
    if(station.moving)add(station.moving(glow),roomIndex(room),use!,at,heading,busy);
  }
  const still=Kit.assemble([['deck',plate],...shells],materials);
  still.name='still';
  group.add(still);

  // One clear key light for the toon ramp, a cool sky fill. The soft lamp of each room is baked: see lamps.ts.
  const key=new THREE.DirectionalLight(0xfff1dc,2.5);
  key.position.set(-16,38,20);
  key.castShadow=true;
  key.shadow.mapSize.setScalar(quality==='high'?2048:1024);
  Object.assign(key.shadow.camera,{left:-34,right:34,top:30,bottom:-30,near:1,far:90});
  key.shadow.bias=-.0006;key.shadow.normalBias=.04;
  const sky=new THREE.HemisphereLight(0xbcd4ff,0x3a3550,1.35);
  group.add(key,key.target,sky);
  const morning=new THREE.Color(0xfff1dc),evening=new THREE.Color(0xc9d4ff),sunset=new THREE.Color(0xffc48c);

  const effects=new Effects(reducedMotion),rig=new CameraRig(reducedMotion);
  const life=createLife(materials);
  effects.onStep=at=>life.step(at);
  effects.onWork=at=>life.work(at);
  // A finished task makes the lamps, signs and screens of its room swell for a moment.
  effects.onSuccess=at=>{
    const index=roomUnder(at);
    if(index>=0)cheer[index]=1;
  };
  const rally=createRally(materials);
  group.add(effects.group,life.group,rally.group);
  const wanted=new Array<number>(rooms).fill(0),level=uniforms.uActivity.value,calmLevel=new Array<number>(rooms).fill(0),cheer=new Array<number>(rooms).fill(0);
  const alarm=uniforms.uAlarm.value,stuck=new Array<number>(rooms).fill(0);
  let calm=reducedMotion,steam=0,used:ReadonlySet<number>=new Set();
  const galley=gridToWorld(15.5,13.5);
  const clock=()=>{
    const now=new Date(),h=hour??now.getHours()+now.getMinutes()/60,{smoothstep}=THREE.MathUtils;
    uniforms.uNight.value=1-smoothstep(h,5.5,7.5)*(1-smoothstep(h,17,19.5));
    const dusk=uniforms.uDusk.value=Math.max(0,1-Math.abs(h-6.5)/1.5,1-Math.abs(h-18.2)/1.7),night=uniforms.uNight.value;
    // The deck dims a little at night, and the lamps of the rooms take over (see materials.ts).
    key.intensity=2.5-.85*night;sky.intensity=1.35-.3*night;
    key.color.copy(morning).lerp(evening,night).lerp(sunset,dusk*.55);
  };
  clock();
  let minute=0;
  const pose=()=>{
    for(const {node,part,room,busy} of moving)part.pose(node,uniforms.uTime.value,calm?0:busy?busy.level:level[room]??0);
  };
  pose();

  return {
    group,rig,camera:rig.camera,effects,
    setRoomActivity(roomId:string,value:number){
      const index=roomIndex(roomId as RoomId);
      if(index>=0)wanted[index]=THREE.MathUtils.clamp(value,0,1);
    },
    setUsed(cells:ReadonlySet<number>){used=cells;},
    setRally(share:number|null){rally.set(calm?null:share);},
    setReducedMotion(reduced:boolean){calm=effects.reducedMotion=rig.reducedMotion=reduced;},
    update(dt:number){
      const step=Math.min(Math.max(dt,0),.1);
      if((minute+=step)>30){minute=0;clock();}
      // Someone who is stuck turns the lights of the room red, slowly pulsing, so the room is found from the overview.
      const calls=new Set(effects.alerts().map(roomUnder)),beat=calm?.8:.55+.4*Math.sin(uniforms.uTime.value*2.6);
      wanted.forEach((value,i)=>{
        stuck[i]=calm?Number(calls.has(i)):stuck[i]+(Number(calls.has(i))-stuck[i])*(1-Math.exp(-step*3));
        alarm[i]=stuck[i]*beat;
        calmLevel[i]=calm?value:calmLevel[i]+(value-calmLevel[i])*(1-Math.exp(-step*3));
        cheer[i]=calm?0:Math.max(0,cheer[i]-step/CHEER);
        level[i]=calmLevel[i]+Math.sin(cheer[i]*Math.PI)*.9;
      });
      if(!calm){
        uniforms.uTime.value+=step;
        for(const busy of busies){
          const {station:{gives},at,heading}=busy,on=used.has(busy.cell);
          busy.level+=(Number(on)-busy.level)*(1-Math.exp(-step*5));
          if(!on||!gives||(busy.due-=step)>0)continue;
          const [x,y,z]=gives.at,sin=Math.sin(heading),cos=Math.cos(heading);
          busy.due=gives.every;effects.play({x:at.x+x*cos+z*sin,y,z:at.z-x*sin+z*cos},gives.kind);
        }
        if((steam+=step)>.35){steam=0;effects.steam({x:galley.x+.18,y:1.5,z:galley.z-.4});}
      }
      life.update(step,uniforms.uTime.value);effects.update(step);rig.update(step);pose();
    },
    dispose(){
      effects.dispose();life.dispose();
      group.traverse(node=>{if(node instanceof THREE.Mesh)node.geometry.dispose();});
      for(const material of [...Object.values(materials),backdrop.material])material.dispose();
      noise.dispose();key.shadow.dispose();
      group.removeFromParent();
    }
  };
}
