import {Box3,Color,DirectionalLight,Frustum,Group,HemisphereLight,Matrix4,Mesh,MeshToonMaterial,NeutralToneMapping,OrthographicCamera,PCFShadowMap,PlaneGeometry,Raycaster,Scene,Sphere,Timer,Vector2,Vector3,WebGLRenderer} from 'three';
import type {Camera,Object3D} from 'three';
import {Actor} from './actor.ts';
import type {Placement,Portrait} from './actor.ts';
import {ACTOR_SCALE} from './contract.ts';
import type {AssetLibrary} from './library.ts';
import {inkWidth} from './toon.ts';

export type ActorSpec={id:string;character:string;clip:string};
/** The world around the actors. The 3D workroom implements this. */
export type StageRoom={group:Object3D;update(seconds:number):void;dispose():void};
/** Owns the camera. `resize` receives CSS pixels. */
export type CameraRig={camera:Camera;update(seconds:number):void;resize(width:number,height:number):void};
export type StageOptions={
  canvas:HTMLCanvasElement;
  library:AssetLibrary;
  /** Called every frame for every actor, after `tick`. */
  locate:(id:string)=>Placement;
  /** Advances whatever `locate` reads, such as the navigation grid. */
  tick?:(seconds:number)=>void;
  portrait?:(character:string)=>Portrait;
  room?:StageRoom;
  camera?:CameraRig;
  onSelect?:(id:string)=>void;
  reducedMotion?:boolean;
  /** False leaves the loop stopped; call `step` instead. */
  autoplay?:boolean;
};
const SLOW_FRAME=1/28,SLOW_FRAMES=45;

/** A plain floor with light, for use without a workroom. */
function plainRoom():StageRoom{
  const group=new Group(),sun=new DirectionalLight('#fff3df',2.6),floor=new Mesh(new PlaneGeometry(200,200),new MeshToonMaterial({color:'#33455a'}));
  sun.position.set(5,14,9);
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,far:50});
  sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.03;
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;
  group.add(sun,new HemisphereLight('#cfe4ff','#4a4658',1.7),floor);
  return {group,update(){},dispose(){floor.geometry.dispose();floor.material.dispose();sun.dispose();}};
}
/** Frames all actors from the direction the 2D workroom is drawn from. */
class FitCamera implements CameraRig {
  readonly camera=new OrthographicCamera();
  private readonly actors:Map<string,Actor>;
  private aspect=1;
  private readonly center=new Vector3();
  private half=0;
  constructor(actors:Map<string,Actor>){this.actors=actors;}
  resize(width:number,height:number){this.aspect=width/height;}
  update(seconds:number){
    const box=new Box3(),point=new Vector3();
    this.camera.position.set(1,1,1).multiplyScalar(30);
    this.camera.lookAt(0,0,0);
    const view=this.camera.quaternion.clone().invert();
    for(const actor of this.actors.values())for(const y of [0,actor.height+0.7])
      box.expandByPoint(point.copy(actor.group.position).setY(y).applyQuaternion(view));
    if(box.isEmpty())box.expandByPoint(point.set(0,0,0));
    const size=box.getSize(new Vector3()).addScalar(2.4);
    const half=Math.max(size.y,size.x/this.aspect,4)/2;
    const target=box.getCenter(new Vector3()).applyQuaternion(this.camera.quaternion);
    const ease=this.half?1-Math.exp(-3*seconds):1;
    this.half+=(half-this.half)*ease;
    this.center.lerp(target,ease);
    this.camera.position.set(1,1,1).multiplyScalar(30).add(this.center);
    Object.assign(this.camera,{top:this.half,bottom:-this.half,left:-this.half*this.aspect,right:this.half*this.aspect,near:0.1,far:120});
    this.camera.updateProjectionMatrix();
  }
}

export class Stage {
  readonly renderer:WebGLRenderer;
  private readonly options:StageOptions;
  private readonly scene=new Scene();
  private readonly room:StageRoom;
  private readonly rig:CameraRig;
  private readonly actors=new Map<string,Actor>();
  private readonly labels=new Map<string,HTMLElement>();
  private readonly timer=new Timer();
  private readonly observers:{disconnect():void}[]=[];
  private readonly events=new AbortController();
  private width=1;
  private height=1;
  private onScreen=true;
  private frame=0;
  private slow=0;
  private quality:number;
  private still:boolean;
  private disposed=false;
  private down:{x:number;y:number}|null=null;

  /** Throws when the browser has no WebGL 2. */
  constructor(options:StageOptions){
    this.options=options;
    const {canvas}=options;
    this.renderer=new WebGLRenderer({canvas,antialias:true});
    this.renderer.toneMapping=NeutralToneMapping;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=PCFShadowMap;
    this.quality=Math.min(window.devicePixelRatio||1,2);
    this.still=!!options.reducedMotion;
    this.scene.background=new Color('#1c2a3a');
    this.room=options.room??plainRoom();
    this.scene.add(this.room.group);
    this.rig=options.camera??new FitCamera(this.actors);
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
        void this.dress(actor);
      }
      actor.play(spec.clip);
    }
  }
  /** Keeps `element` above an actor's head. Null detaches it. */
  label(id:string,element:HTMLElement|null){
    if(element)this.labels.set(id,element);
    else this.labels.delete(id);
  }
  setReducedMotion(still:boolean){
    this.still=still;
    for(const actor of this.actors.values())actor.freeze(still);
  }
  /** The clip each actor shows, for checks. */
  playing(){return Object.fromEntries([...this.actors].map(([id,actor])=>[id,actor.playing]));}

  /** Advances and draws one frame. */
  step(seconds:number){
    this.options.tick?.(seconds);
    for(const [id,actor] of this.actors)actor.move(this.options.locate(id),seconds);
    this.room.update(this.still?0:seconds);
    this.rig.update(seconds);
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
    const pixelsPerMetre=this.pixelsPerMetre();
    // 2 cm on the floor, but never thinner than about one CSS pixel.
    inkWidth.value=Math.min(0.05,Math.max(0.02,1.1/pixelsPerMetre))/ACTOR_SCALE;
    this.placeLabels();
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
    this.renderer.setPixelRatio(this.quality);
    this.renderer.setSize(clientWidth,clientHeight,false);
    this.rig.resize(clientWidth,clientHeight);
  }
  private schedule(){
    cancelAnimationFrame(this.frame);
    if(this.disposed||this.options.autoplay===false||document.hidden||!this.onScreen)return;
    this.timer.reset();
    const run=(now:number)=>{
      if(this.renderer.getContext().isContextLost())return;
      this.frame=requestAnimationFrame(run);
      this.timer.update(now);
      const seconds=this.timer.getDelta();
      this.watchSpeed(seconds);
      this.step(Math.min(seconds,0.1));
    };
    this.frame=requestAnimationFrame(run);
  }
  /** Lowers the resolution, then drops shadows, when the device cannot keep up. */
  private watchSpeed(seconds:number){
    this.slow=seconds>SLOW_FRAME?this.slow+1:Math.max(0,this.slow-2);
    if(this.slow<SLOW_FRAMES)return;
    this.slow=0;
    if(this.quality>1){this.quality=Math.max(1,this.quality-0.5);this.measure();}
    else if(this.renderer.shadowMap.enabled){
      this.renderer.shadowMap.enabled=false;
      this.scene.traverse(node=>{if(node instanceof Mesh)for(const m of [node.material].flat())m.needsUpdate=true;});
    }
  }
  private pixelsPerMetre(){
    const {camera}=this.rig,at=this.actors.values().next().value?.group.position??new Vector3();
    const up=new Vector3().setFromMatrixColumn(camera.matrixWorld,1);
    const a=at.clone().project(camera),b=at.clone().add(up).project(camera);
    return Math.max(1,Math.abs(b.y-a.y)*this.height/2);
  }
  private placeLabels(){
    const at=new Vector3();
    for(const [id,element] of this.labels){
      const actor=this.actors.get(id);
      if(!actor){element.style.visibility='hidden';continue;}
      at.copy(actor.group.position).setY(actor.height+0.25).project(this.rig.camera);
      const shown=Math.abs(at.x)<1.1&&Math.abs(at.y)<1.1&&at.z<1;
      element.style.visibility=shown?'visible':'hidden';
      element.style.transform=`translate(${((at.x+1)*this.width/2).toFixed(1)}px,${((1-at.y)*this.height/2).toFixed(1)}px) translate(-50%,-100%)`;
      // Nearer actors on top.
      element.style.zIndex=String(Math.round((1-at.z)*1000));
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
