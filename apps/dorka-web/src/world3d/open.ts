// Entry of the separate 3D bundle. Import it dynamically, so that chat loads without three.js.
import bodies from '../../../cowork-desktop/assets/gal-world.png';
import {characterImage} from '../characters';
import {featured} from '../placement';
import {AssetLibrary,Flash,Stage} from './engine/index.ts';
import type {ActorSpec,Placement,Portrait} from './engine/index.ts';
import {FACE_CAMERA} from './engine/contract.ts';
import type {ClipManifest,ClipName} from './engine/contract.ts';
import {cellToWorld,createWorkroom,Navigation,floors,officeMap,places,seats,STEP_SECONDS} from './room/index.ts';
import type {NavActor,NavRequest} from './room/index.ts';
import {Social} from './social.ts';
import type {Zone} from './engine/status.ts';

export type CastMember=ActorSpec&{zone:Zone};
/** Metres from the middle of a sofa seat to the feet of who is about to sit down. */
const SOFA_STEP=0.75;
/** How far a room lights up for what goes on in it. */
const ACTIVITY:Record<string,number>={work:1,talk:0.6,deliver:0.6,inspect:0.6};
/** Seconds that the view stays where the last person of a room was. */
const LINGER=3;
/** The share of the loop between the hit of one player and the answer of the other. */
const ANSWER=1/16;
/** Metres between two people who play rock, paper, scissors. */
const DUEL=1.75;
/** Radians that both turn from each other to the viewer. */
const OPEN=0.6;
/** How much people move up to each other for a photo, as a share of the way to the middle. */
const CLOSE=0.22;
/** Metres from the middle of a ring, and the pace of the steps into it. */
const RING=0.91,RING_PACE=0.8;
const STEP_DUST=0.24,SPARKLE=0.45;

const sofas=seats.filter(s=>s.front!==undefined);

const models=import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/*.glb',{eager:true,query:'?url',import:'default'});
const manifests=import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/clips.json',{eager:true,import:'default'});
const byName=Object.fromEntries(Object.entries(models).map(([file,url])=>[file.split('/').at(-1)!.replace('.glb',''),url]));
const {clips,...characters}=byName;
type Files<T>=Record<string,T>;
const perCharacter=(files:Files<string>,entries:Files<ClipManifest>)=>Object.fromEntries(Object.entries(files).flatMap(([file,clips])=>{
  const manifest=entries[file.replace('.glb','.json')];
  return manifest?[[file.split('/').at(-1)!.replace('.glb',''),{clips,manifest}]]:[];
}));
// Clips made for one character's body, next to the models as clips/<id>.glb and clips/<id>.json. Those in pastimes/ can wait.
const own=perCharacter(import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/clips/*.glb',{eager:true,query:'?url',import:'default'}),
  import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/clips/*.json',{eager:true,import:'default'}));
const pastimes=perCharacter(import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/pastimes/*.glb',{eager:true,query:'?url',import:'default'}),
  import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/pastimes/*.json',{eager:true,import:'default'}));

function portrait(character:string):Portrait{
  // The four drawn faces have whole figures too: a column each, standing in the top row.
  const column=featured.findIndex(id=>id===character);
  return column===-1?{url:characterImage(character)}:{url:bodies,x:column/4,y:0.003,size:0.25};
}
/** Drag to pan, wheel or pinch to zoom. */
function controls(canvas:HTMLCanvasElement,rig:ReturnType<typeof createWorkroom>['rig'],signal:AbortSignal){
  const fingers=new Map<number,{x:number;y:number}>();
  const spread=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a.x-b.x,a.y-b.y);};
  canvas.addEventListener('pointerdown',e=>{
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture(e.pointerId);
  },{signal});
  canvas.addEventListener('pointermove',e=>{
    const last=fingers.get(e.pointerId);
    if(!last)return;
    const before=fingers.size===2?spread():0;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(before>0)rig.setZoom(rig.zoom*spread()/before);
    rig.dragBy((e.clientX-last.x)/fingers.size,(e.clientY-last.y)/fingers.size,canvas.clientHeight);
  },{signal});
  for(const end of ['pointerup','pointercancel'] as const)canvas.addEventListener(end,e=>{fingers.delete(e.pointerId);},{signal});
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    rig.setZoom(rig.zoom*Math.exp(-Math.max(-120,Math.min(120,e.deltaY))*0.0022));
  },{signal,passive:false});
}

export function openStage(canvas:HTMLCanvasElement,options:{onSelect:(id:string)=>void;reducedMotion:boolean;autoplay?:boolean}){
  let still=options.reducedMotion;
  const workroom=createWorkroom({reducedMotion:still}),{rig,effects}=workroom;
  const library=new AssetLibrary({characters,clips,own,pastimes,manifest:Object.values(manifests)[0]});
  const navigation=new Navigation(),input=new AbortController();
  let cast=new Map<string,CastMember>(),dust=0,sparkle=0,room='',time=0,seen=-LINGER;
  /** Where each worker was last sent, and those who must stand up first. */
  const sent=new Map<string,NavRequest>(),held=new Set<string>();
  const manifest=Object.values(manifests)[0];
  /** Those whose first frame of standing up has been shown. */
  const rose=new Set<string>();
  const flash=new Flash();
  workroom.group.add(flash.mesh);
  const cheered=new Set<string>(),social=new Social(Math.random,clip=>!!manifest?.clips[clip]);
  /** What there is to play for two. */
  const games=[...new Set(places.filter(p=>p.partner!==undefined).map(p=>p.use as ClipName))];
  const actor=(id:string)=>navigation.actors.find(a=>a.id===id);
  /** At the goal, with the last step done. */
  const rests=(a:NavActor)=>a.cell===a.goal&&!navigation.strayed(a.id)&&navigation.pose(a).state!=='walking';
  /** The point between several people. */
  const middle=(ids:readonly string[])=>{
    const at=ids.flatMap(id=>{const a=actor(id);return a?[navigation.pose(a)]:[];});
    return {x:at.reduce((sum,p)=>sum+p.x,0)/at.length,z:at.reduce((sum,p)=>sum+p.z,0)/at.length};
  };
  const place=(a:NavActor):Placement=>{
    let {x,z}=navigation.pose(a),seat:Placement['seat'];
    const {heading,state,speed}=navigation.pose(a),walking=!still&&state==='walking';
    // A sofa is sat on from the front. The walk ends there and does not go through the cushion.
    const sofa=sofas.find(s=>s.cell===a.cell||s.cell===a.next||s.cell===a.last);
    if(sofa){
      const middle=cellToWorld(sofa.cell),ahead={x:Math.sin(sofa.heading),z:Math.cos(sofa.heading)};
      const short=SOFA_STEP-((x-middle.x)*ahead.x+(z-middle.z)*ahead.z);
      if(short>0){x+=ahead.x*short;z+=ahead.z*short;}
      seat=middle;
    }
    const aside=still?undefined:social.aside(a.id);
    // Gets up from the chair before the walk.
    if(a.hold)return {x,z,heading,speed:0,at:'waiting',seat};
    // Stations are used standing.
    if(a.seated){
      // Two people at one game share a clock. The one on the higher cell answers a little later.
      const other=navigation.opposite(a.id),beat=other&&{seconds:social.beat,share:a.cell<other.cell?0:-ANSWER};
      return {x,z,heading,speed:0,aside,beat,...a.use?{}:{at:'seated',seat}};
    }
    // Workers turn to the viewer when they stop.
    const photo=social.photo(),group=photo?.ids.includes(a.id)?middle(photo.ids):undefined;
    if(photo&&group&&!still){x+=(group.x-x)*CLOSE*photo.near;z+=(group.z-z)*CLOSE*photo.near;}
    const ring=social.ring();
    if(ring?.ids.includes(a.id)&&!still){
      // The middle is between the two who are furthest apart.
      const at=ring.ids.flatMap(id=>{const one=actor(id);return one?[navigation.pose(one)]:[];}),pairs=at.flatMap(p=>at.map(q=>({x:(p.x+q.x)/2,z:(p.z+q.z)/2,far:Math.hypot(p.x-q.x,p.z-q.z)})));
      const centre=pairs.reduce((a,b)=>b.far>a.far?b:a),dx=centre.x-x,dz=centre.z-z,step=ring.near*Math.max(0,1-RING/Math.hypot(dx,dz)),seconds=social.together(a.id);
      return {x:x+dx*step,z:z+dz*step,heading:Math.atan2(dx,dz)+(ring.way<0?Math.PI:0),speed:ring.way?RING_PACE:0,aside,beat:seconds===undefined?undefined:{seconds,share:0}};
    }
    const since=social.together(a.id),foe=social.opponent(a.id),other=actor(foe?.id??'');
    // One of two who play a round throws half a loop later, so that each wins once.
    const beat=since===undefined?undefined:{seconds:since,share:foe&&!foe.first?-0.5:0};
    if(foe&&other&&!still){
      const to=navigation.pose(other),dx=to.x-x,dz=to.z-z,mine=foe.five&&stage.palm(a.id,'high_five'),theirs=mine&&stage.palm(other.id,'high_five');
      if(mine&&theirs){
        // They face opposite ways, each with the other's palm in reach.
        const left=mine.x+theirs.x,ahead=mine.z+theirs.z,step=foe.near*(1-Math.hypot(left,ahead)/Math.hypot(dx,dz))/2;
        return {x:x+dx*step,z:z+dz*step,heading:Math.atan2(dx,dz)-Math.atan2(left,ahead),speed:0,aside};
      }
      const step=foe.near*Math.max(0,1-DUEL/Math.hypot(dx,dz))/2;
      // Half turned to the viewer, so that the face shows.
      const towards=Math.atan2(dx,dz),side=Math.atan2(Math.sin(FACE_CAMERA-towards),Math.cos(FACE_CAMERA-towards));
      return {x:x+dx*step,z:z+dz*step,heading:towards+Math.max(-OPEN,Math.min(OPEN,side)),speed:walking?speed:0,beat,aside};
    }
    return {beat,x,z,heading:walking?heading:FACE_CAMERA,speed:walking?Math.max(0.2,speed):0,aside,at:rests(a)?undefined:'waiting'};
  };
  const mingle=(seconds:number)=>{
    const shown=stage.playing();
    social.update(seconds,navigation.actors.map(a=>{
      const {x,z,state}=navigation.pose(a);
      return {id:a.id,zone:a.zone,x,z,clip:cast.get(a.id)?.clip??'',shown:shown[a.id]??'',seated:a.seated,use:a.use,with:navigation.opposite(a.id)?.id,walking:state==='walking',resting:rests(a)};
    }));
  };
  /** Work is done at desks, meetings are held at the table, and breaks are spent on the sofa. */
  const sits=(clip:string,zone:string)=>clip==='work'||clip==='talk'&&zone==='meeting'||['idle','wait','offline'].includes(clip)&&zone==='lounge';
  /** Standing up, or celebrating next to the desk: the walk waits. */
  const engaged=(id:string)=>stage.leaving(id)||stage.playing()[id]==='success';
  /** Whoever is sent away from a chair stands up before the walk. */
  const rising=(send:()=>void)=>{
    const sat=navigation.actors.filter(a=>a.seated&&!a.use);
    send();
    if(!still)for(const a of sat)if(!a.seated)a.hold=true;
  };
  const route=()=>rising(()=>{
    held.clear();
    const members=[...cast.values()],talkers=members.filter(m=>m.clip==='talk'&&m.zone==='meeting').map(m=>m.id);
    social.appoint(talkers);
    // Whoever goes to the board comes last, so that the one before can leave it.
    const uses=new Map(members.map(({id,clip})=>[id,social.uses(id,clip)])),presents=(m:CastMember)=>Number(uses.get(m.id)![0]==='present');
    navigation.sync(room,members.sort((a,b)=>presents(a)-presents(b)).map(member=>{
      const {id,zone,clip}=member,before=sent.get(id),wanted={id,zone,seat:sits(clip,zone)&&!presents(member),uses:uses.get(id)};
      if(before&&(before.zone!==zone||before.seat!==wanted.seat)&&engaged(id)){held.add(id);return before;}
      sent.set(id,wanted);
      return wanted;
    }));
  });
  /** Reduced motion shows workers at their destination without the walk. */
  const settle=()=>{for(let i=0;i<400&&navigation.actors.some(a=>!rests(a));i++)navigation.tick(STEP_SECONDS/2);};
  const decorate=(seconds:number)=>{
    const step=(dust+=seconds)>STEP_DUST,spark=(sparkle+=seconds)>SPARKLE,life=new Map<string,number>(),shown=stage.playing();
    if(step)dust=0;
    if(spark)sparkle=0;
    for(const a of navigation.actors){
      const at=place(a),clip=cast.get(a.id)?.clip;
      if(at.speed>0&&step)effects.footstep(at);
      if(at.speed===0&&at.at!=='waiting')life.set(a.zone,Math.max(life.get(a.zone)??0,clip==='offline'?0:ACTIVITY[clip??'']??0.3));
      if(at.speed===0&&at.at!=='waiting'&&clip==='work'&&shown[a.id]!=='rest'&&!stage.leaving(a.id)&&spark)effects.work(at);
      // Confetti belongs to the top of the jump, which may come after a walk or a climb on the chair.
      if(stage.leapt(a.id)&&!cheered.has(a.id)){cheered.add(a.id);effects.success(at);}
      else if(shown[a.id]!=='success')cheered.delete(a.id);
      if(clip==='blocked')effects.ring(a.id,'alert',at);
      else if(clip==='work'&&at.speed===0&&!at.at)effects.ring(a.id,'work',at);
      else effects.clearRing(a.id);
    }
    workroom.setUsed(new Set(navigation.actors.filter(a=>a.use&&shown[a.id]===a.use).map(a=>a.cell)));
    const photo=still?undefined:social.photo();
    if(photo){const {x,z}=middle(photo.ids);flash.show(x,1,z,photo.flash);}else flash.hide();
    // The ball flies once both have started, and keeps the time of the player on the lower cell.
    const server=navigation.actors.find(a=>{const other=navigation.opposite(a.id);return other&&a.cell<other.cell&&[a,other].every(p=>shown[p.id]===p.use);});
    workroom.setRally(server?stage.progress(server.id):null);
    for(const {id} of officeMap.rooms)workroom.setRoomActivity(id,life.get(id)??0);
  };
  let stage:Stage;
  try{
    stage=new Stage({canvas,library,portrait,...options,room:workroom,rig,
      tick:seconds=>{
        time+=seconds;
        const talkers=still?[]:[...cast.values()].filter(m=>m.clip==='talk'&&m.zone==='meeting').map(m=>m.id);
        if([...held].some(id=>!engaged(id))||!still&&social.appoint(talkers))route();
        if(!still){
          for(const a of navigation.actors)if(a.hold&&rose.has(a.id)&&!stage.leaving(a.id))a.hold=false;
          rose.clear();
          for(const a of navigation.actors)if(a.hold)rose.add(a.id);
          navigation.tick(seconds);mingle(seconds);
          const id=social.restless();
          if(id!==undefined&&!engaged(id))rising(()=>{
            if(navigation.wander(id))return;
            // Everything is taken, so somebody who has had it for long makes room.
            const other=social.settled().find(other=>!engaged(other)&&navigation.trade(id,other));
            if(other!==undefined)social.leaves(other);
          });
          for(const player of social.finished())rising(()=>navigation.part(player));
          const two=games.length?social.challenge(id=>!engaged(id)&&games.every(clip=>stage.can(id,clip))):undefined;
          if(two)rising(()=>navigation.pair(...two));
          for(const id of social.parted())rising(()=>navigation.dismiss(id));
          const group=social.invite((id,clip)=>!engaged(id)&&stage.can(id,clip));
          if(group)rising(()=>{
            const ways=[...floors[group.clip]].sort(()=>Math.random()-0.5);
            let came:string[]=[];
            for(const floor of ways)if(!came.length)came=navigation.gather(group.ids,floor,group.least);
            social.gathered(came);
          });
        }
        decorate(seconds);
      },
      gaze:id=>{const other=actor(social.partner(id)??'');return other?place(other):null;},
      locate:id=>place(actor(id)!)});
  }catch(error){workroom.dispose();throw error;}
  controls(canvas,rig,input.signal);
  return {
    sync(roomId:string,members:readonly CastMember[]){
      const opening=roomId!==room;
      if(opening){sent.clear();room=roomId;}
      const next=new Map(members.map(member=>[member.id,member]));
      for(const id of cast.keys())if(!next.has(id)){effects.clearRing(id);sent.delete(id);}
      cast=next;
      // Clips first: whoever has to stand up does so before the walk.
      stage.sync(members.filter(member=>actor(member.id)));
      route();
      // The view opens on people at work. They walk only when something changes.
      if(still||opening)settle();
      // More workers than walkable starting cells cannot be placed; the list still names them.
      stage.sync(members.filter(member=>actor(member.id)));
    },
    /** An empty id shows the whole deck. */
    focus(zone:string){
      if(!zone){rig.overview();return;}
      // Those on the way, or in another room because this one is full, would drag the view along.
      const cells=new Set(officeMap.rooms.find(room=>room.id===zone)?.cells);
      let framed:Placement[]=[];
      seen=-LINGER;
      rig.focusRoom(zone,()=>{
        const people=navigation.actors.filter(a=>cells.has(a.cell)&&rests(a)).map(place);
        // While one leaves and the next is still walking in, the view waits for a moment.
        if(people.length||time-seen>LINGER)framed=people;
        if(people.length)seen=time;
        return framed;
      });
    },
    label:stage.label.bind(stage),
    /** Draws one frame by hand, for captures with `autoplay` off. */
    step:stage.step.bind(stage),
    /** The clip each worker shows, for checks. */
    playing:stage.playing.bind(stage),
    /** Goes to the next lighter mode, for checks. */
    lower:stage.lower.bind(stage),
    setReducedMotion(value:boolean){
      still=value;
      for(const a of navigation.actors)a.hold=false;
      if(still)settle();
      workroom.setReducedMotion(value);stage.setReducedMotion(value);
    },
    dispose(){input.abort();flash.dispose();stage.dispose();library.dispose();}
  };
}
export type OpenStage=ReturnType<typeof openStage>;
