import {Box3,Frustum,Matrix4,Mesh,NeutralToneMapping,PCFShadowMap,Raycaster,Scene,Sphere,Timer,Vector2,Vector3,WebGLRenderer} from 'three';
import type {Camera,Object3D} from 'three';
import {Actor} from './actor.ts';
import type {Placement,Portrait} from './actor.ts';
import type {Ground} from './gaze.ts';
import {ACTOR_SCALE,NOMINAL_HEIGHT} from './contract.ts';
import type {ClipName} from './contract.ts';
import type {AssetLibrary} from './library.ts';
import {signSide} from './emote.ts';
import {Pace} from './pace.ts';
import {inkWidth} from './toon.ts';

export type ActorSpec={id:string;character:string;clip:string};
/** The world around the actors. The 3D workroom implements this. */
export type StageRoom={group:Object3D;update(seconds:number):void;dispose():void};
/** `resize` receives CSS pixels. The room moves the camera in its own `update`. */
export type CameraRig={camera:Camera;resize(width:number,height:number):void};
export type StageOptions={
  canvas:HTMLCanvasElement;
  library:AssetLibrary;
  /** Called every frame for every actor, after `tick`. */
  locate:(id:string)=>Placement;
  /** What an actor looks at. Null leaves it to glance around. */
  gaze?:(id:string)=>Ground|null;
  /** Advances whatever `locate` reads, such as the navigation grid. */
  tick?:(seconds:number)=>void;
  portrait?:(character:string)=>Portrait;
  room:StageRoom;
  rig:CameraRig;
  onSelect?:(id:string)=>void;
  reducedMotion?:boolean;
  /** False leaves the loop stopped; call `step` instead. */
  autoplay?:boolean;
};
/** Milliseconds. A little under 1/60 s, so that a 60 Hz display never skips a frame. */
const MIN_FRAME=12;
/** Where a name may stand: moved aside by a part of its width, below the feet, and how unwelcome that is. */
type Spot={side:number;below:boolean;price:number};
const SPOTS:readonly Spot[]=[{side:0,below:false,price:0},{side:-0.3,below:false,price:0.05},{side:0.3,below:false,price:0.05},
  {side:0,below:true,price:0.08},{side:-0.3,below:true,price:0.13},{side:0.3,below:true,price:0.13}];
/** Below this height in screen pixels a character is drawn with fewer triangles. */
const SMALL=150;
/** What to give up on a slow device, mildest first: pixels per CSS pixel, and frames between shadows (0 for none). */
const LEVELS:readonly {pixels:number;shadows:number}[]=[{pixels:2,shadows:2},{pixels:2,shadows:4},{pixels:1.5,shadows:4},{pixels:1.5,shadows:0},{pixels:1,shadows:0}];

export class Stage {
  readonly renderer:WebGLRenderer;
  private readonly options:StageOptions;
  private readonly scene=new Scene();
  private readonly room:StageRoom;
  private readonly rig:CameraRig;
  private readonly actors=new Map<string,Actor>();
  private readonly labels=new Map<string,HTMLElement>();
  private readonly spots=new Map<string,Spot>();
  private readonly timer=new Timer();
  private readonly observers:{disconnect():void}[]=[];
  private readonly events=new AbortController();
  private width=1;
  private height=1;
  private onScreen=true;
  private frame=0;
  private readonly pace=new Pace(LEVELS.length-1);
  /** Models on their way. */
  private loading=0;
  private drawn=0;
  private still:boolean;
  private disposed=false;
  private down:{x:number;y:number}|null=null;

  /** Throws when the browser has no WebGL 2. */
  constructor(options:StageOptions){
    this.options=options;
    const {canvas}=options;
    this.renderer=new WebGLRenderer({canvas,antialias:true,stencil:true});
    this.renderer.toneMapping=NeutralToneMapping;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=PCFShadowMap;
    this.renderer.shadowMap.autoUpdate=false;
    this.still=!!options.reducedMotion;
    this.room=options.room;
    this.scene.add(this.room.group);
    this.rig=options.rig;
    const resize=new ResizeObserver(()=>this.measure());
    resize.observe(canvas);
    const visibility=new IntersectionObserver(entries=>{this.onScreen=entries.at(-1)!.isIntersecting;this.schedule();});
    visibility.observe(canvas);
    this.observers.push(resize,visibility);
    const {signal}=this.events;
    document.addEventListener('visibilitychange',()=>this.schedule(),{signal});
    canvas.addEventListener('webglcontextrestored',()=>this.schedule(),{signal});
    canvas.addEventListener('pointerdown',e=>{this.down={x:e.clientX,y:e.clientY};},{signal});
    canvas.addEventListener('pointerup',e=>{
      const start=this.down;
      this.down=null;
      // A drag moves the camera; only a tap selects.
      if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<8){
        const id=this.pick(e.clientX,e.clientY);
        if(id)options.onSelect?.(id);
      }
    },{signal});
    this.measure();
    this.schedule();
  }

  /** Makes the cast match `specs`. Safe to call on every room refresh. */
  sync(specs:readonly ActorSpec[]){
    const wanted=new Map(specs.map(spec=>[spec.id,spec]));
    for(const [id,actor] of this.actors)if(wanted.get(id)?.character!==actor.character){
      actor.dispose();
      this.actors.delete(id);
    }
    for(const spec of specs){
      let actor=this.actors.get(spec.id);
      if(!actor){
        actor=new Actor(spec.id,spec.character);
        actor.freeze(this.still);
        this.actors.set(spec.id,actor);
        this.scene.add(actor.group);
        this.loading++;
        void this.dress(actor).finally(()=>{this.loading--;});
      }
      actor.play(spec.clip);
    }
  }
  /** Keeps `element` above an actor's head. Null detaches it. */
  label(id:string,element:HTMLElement|null){
    if(element)this.labels.set(id,element);
    else{this.labels.delete(id);this.spots.delete(id);}
  }
  /** True while an actor finishes its state on the spot, such as standing up. Keep it in place. */
  leaving(id:string){return !!this.actors.get(id)?.leaving;}
  /** Whether a worker's model is there, with the clip itself and what is held in it. */
  can(id:string,clip:ClipName){return !!this.actors.get(id)?.can(clip);}
  /** Where a worker's hand meets another one in a clip: metres to the person's left and ahead. */
  palm(id:string,clip:ClipName){return this.actors.get(id)?.palm(clip);}
  /** How far the clip a worker shows is, from 0 to 1. */
  progress(id:string){return this.actors.get(id)?.progress??0;}
  /** True from the top of the jump until a success is over. */
  leapt(id:string){return !!this.actors.get(id)?.leapt;}
  setReducedMotion(still:boolean){
    this.still=still;
    for(const actor of this.actors.values())actor.freeze(still);
  }
  /** The clip each actor shows, for checks. */
  playing(){return Object.fromEntries([...this.actors].map(([id,actor])=>[id,actor.playing]));}

  /** Advances and draws one frame. */
  step(seconds:number){
    this.options.tick?.(seconds);
    for(const [id,actor] of this.actors){
      actor.move(this.options.locate(id),seconds);
      actor.look(this.options.gaze?.(id)??null);
    }
    this.room.update(seconds);
    const {camera}=this.rig;
    camera.updateMatrixWorld();
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const sphere=new Sphere();
    for(const actor of this.actors.values()){
      sphere.center.copy(actor.group.position).setY(actor.height/2);
      sphere.radius=actor.height;
      const visible=frustum.intersectsSphere(sphere);
      actor.group.visible=visible;
      actor.animate(seconds,visible);
    }
    this.turnSigns();
    const pixelsPerMetre=this.pixelsPerMetre();
    // One dot of the pixel art is 4 cm on a figure. Lines keep that weight, and stay visible at any zoom.
    inkWidth.inner.value=Math.min(0.06,Math.max(0.034,1.4/pixelsPerMetre))/ACTOR_SCALE;
    inkWidth.edge.value=Math.min(0.11,Math.max(0.062,2.6/pixelsPerMetre))/ACTOR_SCALE;
    const small=pixelsPerMetre*NOMINAL_HEIGHT*ACTOR_SCALE*this.renderer.getPixelRatio()<SMALL;
    for(const actor of this.actors.values())actor.shrink(small);
    this.placeLabels();
    // Shadows cost as much as a second picture, and nobody sees them follow a frame behind.
    const {shadows}=LEVELS[this.pace.level];
    if(shadows&&this.drawn++%shadows===0)this.renderer.shadowMap.needsUpdate=true;
    this.renderer.render(this.scene,camera);
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    cancelAnimationFrame(this.frame);
    this.events.abort();
    this.observers.forEach(observer=>observer.disconnect());
    for(const actor of this.actors.values())actor.dispose();
    this.actors.clear();this.labels.clear();
    this.room.dispose();
    this.timer.dispose();
    this.renderer.dispose();
    // Browsers allow few contexts and free them late. A canvas is not used twice.
    this.renderer.forceContextLoss();
  }

  private async dress(actor:Actor){
    const model=await this.options.library.character(actor.character);
    if(this.disposed||this.actors.get(actor.id)!==actor)return;
    if(model)actor.wear(model);
    else if(this.options.portrait)actor.wearPortrait(this.options.portrait(actor.character));
  }
  private measure(){
    const {clientWidth,clientHeight}=this.options.canvas;
    if(!clientWidth||!clientHeight)return;
    this.width=clientWidth;this.height=clientHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,LEVELS[this.pace.level].pixels));
    this.renderer.setSize(clientWidth,clientHeight,false);
    this.rig.resize(clientWidth,clientHeight);
  }
  private schedule(){
    cancelAnimationFrame(this.frame);
    if(this.disposed||this.options.autoplay===false||document.hidden||!this.onScreen)return;
    this.timer.reset();
    let last=0;
    const run=(now:number)=>{
      if(this.renderer.getContext().isContextLost())return;
      this.frame=requestAnimationFrame(run);
      // Displays with 90 or 120 Hz would only cost battery here.
      if(now-last<MIN_FRAME)return;
      last=now;
      this.timer.update(now);
      const seconds=this.timer.getDelta();
      if(this.pace.frame(seconds,this.loading>0))this.setLevel();
      this.step(Math.min(seconds,0.1));
    };
    this.frame=requestAnimationFrame(run);
  }
  /** Goes to a lighter level. Public for checks. */
  lower(){
    if(this.pace.level<LEVELS.length-1)this.pace.level++;
    this.setLevel();
  }
  private setLevel(){
    const {shadowMap}=this.renderer,shadows=LEVELS[this.pace.level].shadows>0;
    this.measure();
    if(shadows===shadowMap.enabled)return;
    shadowMap.enabled=shadows;
    this.drawn=0;
    this.scene.traverse(node=>{if(node instanceof Mesh)for(const m of [node.material].flat())m.needsUpdate=true;});
  }
  /** Signs move to the other side of the head where they would cover a neighbour. */
  private turnSigns(){
    const {matrixWorld}=this.rig.camera,right=new Vector3().setFromMatrixColumn(matrixWorld,0),up=new Vector3().setFromMatrixColumn(matrixWorld,1);
    const heads=[...this.actors.values()].map(actor=>{
      const at=actor.group.position.clone().setY(actor.top);
      return {actor,x:at.dot(right),top:at.dot(up),height:actor.height};
    });
    for(const head of heads){
      const {sprite,side}=head.actor.emote;
      if(sprite.visible)head.actor.emote.side=signSide(head,heads.filter(other=>other!==head),side);
    }
  }
  private pixelsPerMetre(){
    const {camera}=this.rig,at=this.actors.values().next().value?.group.position??new Vector3();
    const up=new Vector3().setFromMatrixColumn(camera.matrixWorld,1);
    const a=at.clone().project(camera),b=at.clone().add(up).project(camera);
    return Math.max(1,Math.abs(b.y-a.y)*this.height/2);
  }
  /** Names stand above the head, or a little aside or below the feet where they would hide a face or another name. */
  private placeLabels(){
    const at=new Vector3(),scale=this.pixelsPerMetre();
    const heads=[...this.actors].map(([id,actor])=>{
      const height=actor.height,screen=(y:number)=>{
        at.copy(actor.group.position).setY(y).project(this.rig.camera);
        return {x:(at.x+1)*this.width/2,y:(1-at.y)*this.height/2};
      };
      const top=screen(height+0.25),foot=screen(0),shown=Math.abs(at.x)<1.1&&Math.abs(at.y)<1.3&&at.z<1;
      return {id,x:top.x,top:top.y,foot:foot.y+0.2*scale,middle:(top.y+foot.y)/2,half:height*0.25*scale,shown,depth:at.z};
    });
    const placed:{left:number;right:number;top:number;bottom:number}[]=[];
    for(const [id,element] of this.labels){
      const own=heads.find(head=>head.id===id);
      element.style.visibility=own?.shown?'visible':'hidden';
      if(!own?.shown)continue;
      const width=element.offsetWidth,height=element.offsetHeight;
      const box=({side,below}:Spot)=>{
        const left=own.x-width/2+side*width,top=below?own.foot:own.top-height;
        return {left,right:left+width,top,bottom:top+height};
      };
      const shared=(a:typeof placed[number],b:typeof placed[number])=>
        Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
      const now=this.spots.get(id)??SPOTS[0];
      const cost=(spot:Spot)=>{
        const at=box(spot);
        let sum=spot.price*width*height;
        for(const head of heads)if(head!==own&&head.shown)
          sum+=shared(at,{left:head.x-head.half,right:head.x+head.half,top:head.top,bottom:head.middle});
        for(const other of placed)sum+=shared(at,other);
        // The spot in use needs a clear reason to change, or names would flicker as people walk by.
        return spot===now?sum*0.6-1:sum;
      };
      const spot=SPOTS.reduce((best,next)=>cost(next)<cost(best)?next:best),at=box(spot);
      this.spots.set(id,spot);
      placed.push(at);
      element.style.transform=`translate(${at.left.toFixed(1)}px,${at.top.toFixed(1)}px)`;
      // Nearer actors on top.
      element.style.zIndex=String(Math.round((1-own.depth)*1000));
    }
  }
  private pick(clientX:number,clientY:number){
    const frame=this.options.canvas.getBoundingClientRect(),ray=new Raycaster(),hit=new Vector3();
    ray.setFromCamera(new Vector2((clientX-frame.left)/frame.width*2-1,1-(clientY-frame.top)/frame.height*2),this.rig.camera);
    let best='',nearest=Infinity;
    for(const [id,actor] of this.actors){
      const {x,z}=actor.group.position,half=actor.height*0.28;
      const box=new Box3(new Vector3(x-half,0,z-half),new Vector3(x+half,actor.height,z+half));
      if(!ray.ray.intersectBox(box,hit))continue;
      const distance=hit.distanceTo(ray.ray.origin);
      if(distance<nearest){nearest=distance;best=id;}
    }
    return best;
  }
}
