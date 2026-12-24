// Entry of the separate 3D bundle. Import it dynamically, so that chat loads without three.js.
import {characterImage} from '../characters';
import {AssetLibrary,Stage} from './engine/index.ts';
import type {ActorSpec,Placement,Portrait} from './engine/index.ts';
import type {ClipManifest} from './engine/contract.ts';
import {cellToWorld,createWorkroom,Navigation,officeMap,seats,STEP_SECONDS} from './room/index.ts';
import type {NavActor,NavRequest} from './room/index.ts';
import type {Zone} from './engine/status.ts';

export type CastMember=ActorSpec&{zone:Zone};
/** Seconds one person speaks at a table, and how near and how often a wave is given. */
const TURN=[11,14],WAVE={reach:3.4,seconds:1.8,rest:25},CLAP={reach:6,seconds:2.4},GOSSIP={seconds:12,turns:3,pause:30},COFFEE={every:47,seconds:12};
/** Metres from the middle of a sofa seat to the feet of who is about to sit down. */
const SOFA_STEP=0.75;
/** How far a room lights up for what goes on in it. */
const ACTIVITY:Record<string,number>={work:1,talk:0.6,deliver:0.6,inspect:0.6};
const FACE_CAMERA=Math.PI/4,STEP_DUST=0.24,SPARKLE=0.45;

const sofas=seats.filter(s=>s.front!==undefined);

const models=import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/*.glb',{eager:true,query:'?url',import:'default'});
const manifests=import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/clips.json',{eager:true,import:'default'});
const byName=Object.fromEntries(Object.entries(models).map(([file,url])=>[file.split('/').at(-1)!.replace('.glb',''),url]));
const {clips,...characters}=byName;
// Clips made for one character's body, next to the models as clips/<id>.glb and clips/<id>.json.
const ownClips=import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/clips/*.glb',{eager:true,query:'?url',import:'default'});
const ownManifests=import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/clips/*.json',{eager:true,import:'default'});
const own=Object.fromEntries(Object.entries(ownClips).flatMap(([file,url])=>{
  const manifest=ownManifests[file.replace('.glb','.json')];
  return manifest?[[file.split('/').at(-1)!.replace('.glb',''),{clips:url,manifest}]]:[];
}));

function portrait(character:string):Portrait{
  // The four featured faces share one 2x2 sheet; the fragment names the tile.
  const [url,tile]=characterImage(character).split('#gal-');
  // Inset a little, because the hair of a neighbour crosses the tile border.
  return tile===undefined?{url}:{url,x:Number(tile)%2/2+0.012,y:Math.floor(Number(tile)/2)/2+0.012,size:0.476};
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
  const library=new AssetLibrary({characters,clips,own,manifest:Object.values(manifests)[0]});
  const navigation=new Navigation(),input=new AbortController();
  let cast=new Map<string,CastMember>(),dust=0,sparkle=0,room='';
  /** Where each worker was last sent, and those who must stand up first. */
  const sent=new Map<string,NavRequest>(),held=new Set<string>();
  const cheered=new Set<string>(),speakers=new Map<string,{id:string;until:number}>(),waves=new Map<string,{to:string;at:number;act:'greet'|'clap'}>();
  /** Who tells a story on the sofa. Quiet breaks have no `id`. */
  let gossip={id:'',until:20,turns:0},clock=0;
  const actor=(id:string)=>navigation.actors.find(a=>a.id===id);
  /** At the goal, with the last step done. */
  const rests=(a:NavActor)=>a.cell===a.goal&&navigation.pose(a).state!=='walking';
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
    // Workers turn to the viewer when they stop.
    // The arcade machine is played standing.
    if(a.seated&&a.use==='play')return {x,z,heading,speed:0,aside:['idle','wait'].includes(cast.get(a.id)?.clip??'')?'play':undefined};
    if(a.seated)return {x,z,heading,speed:0,at:'seated',seat,
      aside:!still&&cast.get(a.id)?.clip==='talk'&&(speakers.get(a.zone)?.id??a.id)!==a.id?'listen':!still&&gossip.id===a.id?'gossip':undefined};
    return {x,z,heading:walking?heading:FACE_CAMERA,speed:walking?Math.max(0.2,speed):0,at:rests(a)?undefined:'waiting',
      aside:!still&&rests(a)?waving(a.id)?.act??(thirsty(a.id)?'drink':undefined):undefined};
  };
  const waving=(id:string)=>{const wave=waves.get(id);return wave&&clock-wave.at<(wave.act==='clap'?CLAP:WAVE).seconds?wave:undefined;};
  /** Now and then an idle worker has a cup of coffee, each at a different time. */
  const thirsty=(id:string)=>{
    const phase=[...id].reduce((sum,c)=>sum*31+c.charCodeAt(0),7)%COFFEE.every;
    return ['idle','wait'].includes(cast.get(id)?.clip??'')&&(clock+phase)%COFFEE.every<COFFEE.seconds;
  };
  /** Awake on the sofa. */
  const chilling=(a:NavActor)=>a.seated&&a.zone==='lounge'&&a.use!=='play'&&['idle','wait'].includes(cast.get(a.id)?.clip??'');
  /** People at one table take turns to talk, and those with nothing to do wave to who walks by. */
  const mingle=(seconds:number)=>{
    clock+=seconds;
    for(const {id:zone} of officeMap.rooms){
      const table=navigation.actors.filter(a=>a.zone===zone&&a.seated&&cast.get(a.id)?.clip==='talk'),now=speakers.get(zone);
      if(!table.length){speakers.delete(zone);continue;}
      const at=table.findIndex(a=>a.id===now?.id);
      if(at<0||clock>now!.until)
        speakers.set(zone,{id:table[(at+1)%table.length].id,until:clock+TURN[0]+Math.random()*(TURN[1]-TURN[0])});
    }
    const sofa=navigation.actors.filter(chilling);
    if(sofa.length<2)gossip={id:'',until:clock+GOSSIP.pause/2,turns:0};
    else if(clock>gossip.until||gossip.id&&!sofa.some(a=>a.id===gossip.id)){
      const turns=gossip.turns+1,at=sofa.findIndex(a=>a.id===gossip.id);
      gossip=turns>GOSSIP.turns?{id:'',until:clock+GOSSIP.pause*(0.7+Math.random()*0.6),turns:0}
        :{id:sofa[at<0?Math.floor(Math.random()*sofa.length):(at+1)%sofa.length].id,until:clock+GOSSIP.seconds,turns};
    }
    const walkers=navigation.actors.filter(a=>navigation.pose(a).state==='walking'),shown=stage.playing();
    const heroes=navigation.actors.filter(a=>shown[a.id]==='success');
    if(walkers.length||heroes.length)for(const a of navigation.actors){
      const clip=cast.get(a.id)?.clip,wave=waves.get(a.id);
      if(a.seated||!rests(a)||clip!=='idle'&&clip!=='wait'&&clip!=='inspect')continue;
      const here=navigation.pose(a),within=(reach:number)=>(b:NavActor)=>{const there=navigation.pose(b);return b!==a&&Math.hypot(there.x-here.x,there.z-here.z)<reach;};
      const hero=heroes.find(within(CLAP.reach));
      if(hero&&wave?.to!==hero.id&&!waving(a.id)){waves.set(a.id,{to:hero.id,at:clock,act:'clap'});continue;}
      if(clip==='inspect'||wave&&clock-wave.at<WAVE.rest)continue;
      const near=walkers.find(within(WAVE.reach));
      if(near)waves.set(a.id,{to:near.id,at:clock,act:'greet'});
    }
  };
  /** Work is done at desks, meetings are held at the table, and breaks are spent on the sofa. */
  const sits=(clip:string,zone:string)=>clip==='work'||clip==='talk'&&zone==='meeting'||['idle','wait','offline'].includes(clip)&&zone==='lounge';
  /** Standing up, or celebrating next to the desk: the walk waits. */
  const engaged=(id:string)=>stage.leaving(id)||stage.playing()[id]==='success';
  const route=()=>{
    held.clear();
    navigation.sync(room,[...cast.values()].map(({id,zone,clip})=>{
      const before=sent.get(id),wanted={id,zone,seat:sits(clip,zone)};
      if(before&&(before.zone!==zone||before.seat!==wanted.seat)&&engaged(id)){held.add(id);return before;}
      sent.set(id,wanted);
      return wanted;
    }));
  };
  /** People who talk look at the person next to them, and listeners at who talks. */
  const listener=(id:string)=>{
    const clip=cast.get(id)?.clip,self=actor(id);
    if(!self)return null;
    const speaker=self.seated&&clip==='talk'?speakers.get(self.zone)?.id:chilling(self)?gossip.id:undefined;
    const other=waving(id)?.to??(speaker!==id?speaker:undefined),seen=other?actor(other):undefined;
    if(seen)return place(seen);
    if(clip!=='talk'&&clip!=='deliver'&&gossip.id!==id)return null;
    const at=place(self);
    let best:Placement|null=null,nearest=7;
    for(const other of navigation.actors){
      if(other===self)continue;
      const there=place(other),distance=Math.hypot(there.x-at.x,there.z-at.z);
      if(distance<nearest){nearest=distance;best=there;}
    }
    return best;
  };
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
      // Confetti belongs to the jump, which may come after standing up and a walk.
      if(shown[a.id]==='success'&&!cheered.has(a.id)){cheered.add(a.id);effects.success(at);}
      else if(shown[a.id]!=='success')cheered.delete(a.id);
      if(clip==='blocked')effects.ring(a.id,'alert',at);
      else if(clip==='work'&&at.speed===0&&!at.at)effects.ring(a.id,'work',at);
      else effects.clearRing(a.id);
    }
    for(const {id} of officeMap.rooms)workroom.setRoomActivity(id,life.get(id)??0);
  };
  let stage:Stage;
  try{
    stage=new Stage({canvas,library,portrait,...options,room:workroom,rig,
      tick:seconds=>{
        if([...held].some(id=>!engaged(id)))route();
        if(!still){navigation.tick(seconds);mingle(seconds);}
        decorate(seconds);
      },
      gaze:listener,
      locate:id=>place(actor(id)!)});
  }catch(error){workroom.dispose();throw error;}
  controls(canvas,rig,input.signal);
  return {
    sync(roomId:string,members:readonly CastMember[]){
      const opening=roomId!==room;
      if(opening){sent.clear();room=roomId;}
      const next=new Map(members.map(member=>[member.id,member]));
      for(const id of cast.keys())if(!next.has(id)){effects.clearRing(id);sent.delete(id);waves.delete(id);}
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
      // Those on the way in or out would drag the view along.
      rig.focusRoom(zone,()=>navigation.actors.filter(a=>a.zone===zone&&rests(a)).map(place));
    },
    label:stage.label.bind(stage),
    /** Draws one frame by hand, for captures with `autoplay` off. */
    step:stage.step.bind(stage),
    /** The clip each worker shows, for checks. */
    playing:stage.playing.bind(stage),
    setReducedMotion(value:boolean){
      still=value;
      if(still)settle();
      workroom.setReducedMotion(value);stage.setReducedMotion(value);
    },
    dispose(){input.abort();stage.dispose();library.dispose();}
  };
}
export type OpenStage=ReturnType<typeof openStage>;
