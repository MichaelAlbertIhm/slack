import {Group,Mesh,NearestFilter,Object3D,PlaneGeometry,ShaderMaterial,SRGBColorSpace,Sprite,SpriteMaterial,TextureLoader,Vector3} from 'three';
import type {ClipName} from './contract.ts';
import {Animator} from './animator.ts';
import {ACTOR_SCALE,UPRIGHT_CLIPS,FACE_CAMERA,SEATED,NOMINAL_HEIGHT,PROP_PREFIX,SPRING_PREFIX} from './contract.ts';
import {Emote} from './emote.ts';
import {Face} from './face.ts';
import type {CharacterModel} from './library.ts';
import {Gaze} from './gaze.ts';
import type {Ground} from './gaze.ts';
import {showFar} from './lod.ts';
import {Springs} from './springs.ts';
import {isInner,outline} from './toon.ts';

/** Where an actor is. `heading` is a rotation about Y; 0 faces +Z. `speed` is in m/s, 0 when standing. */
export type Placement={x:number;z:number;heading:number;speed:number;
  /** `waiting` has not reached its place yet and `seated` is on a chair. */
  at?:'waiting'|'seated';
  /** A clip to show instead of the one for the state: something small on the side, or the use of a station. It is skipped where the model lacks a prop for it. */
  aside?:ClipName;
  /** Where `aside` is on the clock that two people share: `seconds`, and the `share` of the loop that this one is ahead, or behind if negative. */
  beat?:{seconds:number;share:number};
  /** The seat, where it is a step away from the place to stand. Sitting down moves the body there. */
  seat?:{x:number;z:number}};
export type Portrait={url:string;x?:number;y?:number;size?:number};
const at=new Vector3();
/** Seconds in which a character pops up once its model is there. */
const GROW=0.35;
const TURN_RATE=11,TELEPORT=1.5;
/**
 * The camera looks down at 35 degrees, which shows the crown of a head and shortens the body. The painted
 * cast is drawn from the front, so whoever stands leans back from the camera by LEAN radians. The camera
 * has no perspective, so the step of FORWARD metres towards it cannot be seen: it only keeps the head out
 * of the wall behind.
 */
const LEAN=0.3,FORWARD=0.35;
/** In model units. */
const CARD_FORWARD=0.6;
const RIGHT=new Vector3(Math.cos(FACE_CAMERA),0,-Math.sin(FACE_CAMERA)),VIEW=new Vector3(1,1,1).normalize();
const axis=new Vector3(),UP=new Vector3(0,1,0);

// A soft dark spot that ties the feet to the floor, whichever way the key light falls.
const spotShape=new PlaneGeometry(1.15,0.95).rotateX(-Math.PI/2);
const spotMaterial=new ShaderMaterial({transparent:true,depthWrite:false,
  vertexShader:'varying vec2 vAt;void main(){vAt=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 vAt;void main(){float d=1.-smoothstep(.15,1.,length(vAt));gl_FragColor=vec4(.02,.03,.09,d*.5);}'});

function seeded(text:string){
  let state=2166136261;
  for(const c of text)state=Math.imul(state^c.charCodeAt(0),16777619);
  return ()=>{
    state=Math.imul(state^state>>>15,2246822507)+0x6d2b79f5|0;
    return ((state^state>>>13)>>>0)/4294967296;
  };
}

export class Actor {
  readonly id:string;
  readonly character:string;
  readonly group=new Group();
  height=NOMINAL_HEIGHT*ACTOR_SCALE;
  private clip='idle';
  private speed=0;
  private at:Placement['at'];
  private aside:Placement['aside'];
  private beat:Placement['beat'];
  private target:Ground|null=null;
  private placed=false;
  private still=false;
  private readonly random:()=>number;
  private body?:{animator:Animator;springs:Springs;face:Face;gaze:Gaze;props:Map<string,Object3D>;scale:number};
  private card?:Sprite;
  readonly emote=new Emote();
  /** Metres from the floor to the top of the head, also when seated. */
  top=NOMINAL_HEIGHT*ACTOR_SCALE;
  private head?:Object3D;
  private model?:Object3D;
  private standing=0;
  private small?:boolean;
  private cheered=false;
  /** The clip whose props are out. */
  private shown='';
  private time=0;
  /** 0 to 1 while a model that has just been loaded pops up. */
  private grown=0;
  /** How much of the lean is on. */
  private leaning=1;

  constructor(id:string,character:string){
    this.id=id;this.character=character;
    this.random=seeded(id);
    this.group.scale.setScalar(ACTOR_SCALE);
    const spot=new Mesh(spotShape,spotMaterial);
    spot.position.y=0.012;spot.renderOrder=3;
    this.group.add(spot,this.emote.sprite);
  }
  get playing(){return this.body?.animator.current??'';}
  wear(model:CharacterModel){
    const animator=new Animator(model.scene,model.clips,this.random());
    const springs:Object3D[]=[],props=new Map<string,Object3D>();
    model.scene.traverse(node=>{
      if(node.name.startsWith(SPRING_PREFIX))springs.push(node);
      if(node.name.startsWith(PROP_PREFIX))props.set(node.name.slice(PROP_PREFIX.length),node);
    });
    const face=new Face(model.scene,this.random);
    outline(model.scene);
    this.body={animator,springs:new Springs(springs),face,props,gaze:new Gaze(model.scene,this.random),scale:ACTOR_SCALE*model.height/NOMINAL_HEIGHT};
    this.height=model.height*ACTOR_SCALE;
    this.head=model.scene.getObjectByName('head');
    this.standing=this.head?this.head.getWorldPosition(new Vector3()).y:0;
    this.group.add(model.scene);
    this.model=model.scene;
    animator.play(this.wanted());
    animator.freeze(this.still);
    animator.update(0);
    this.showProps();
  }
  /** Stands in for a character without a 3D model. */
  wearPortrait(portrait:Portrait){
    const {url,x=0,y=0,size=1}=portrait;
    const map=new TextureLoader().load(url);
    map.colorSpace=SRGBColorSpace;
    // Keep the dots of pixel art square. The drawn faces share a sheet and stay smooth.
    if(size===1)map.magFilter=NearestFilter;
    map.repeat.set(size,size);
    map.offset.set(x,1-y-size);
    this.card=new Sprite(new SpriteMaterial({map,transparent:true,alphaTest:0.05}));
    this.card.center.set(0.5,0.04);
    this.card.scale.setScalar(NOMINAL_HEIGHT);
    this.group.add(this.card);
  }
  play(clip:string){
    if(clip!==this.clip)this.cheered=false;
    this.clip=clip;
    if(this.speed===0)this.body?.animator.play(this.wanted());
  }
  /** At the top of the jump for a success, or past it. */
  get leapt(){return this.playing==='success'&&!!this.body?.animator.peaked;}
  get progress(){return this.body?.animator.progress??0;}
  /** Still finishing an exit clip, such as standing up. */
  get leaving(){return !!this.body?.animator.leaving;}
  /** A point on the floor to look at, or null to look around freely. */
  look(at:Ground|null){this.target=at;}
  freeze(still:boolean){this.still=still;this.body?.animator.freeze(still);}

  move(to:Placement,seconds:number){
    const {position,rotation}=this.group;
    const jump=!this.placed||Math.hypot(to.x-position.x,to.z-position.z)>TELEPORT;
    const sunk=to.seat?this.body?.animator.seated??1:0,x=to.x+((to.seat?.x??0)-to.x)*sunk,z=to.z+((to.seat?.z??0)-to.z)*sunk;
    position.set(x,0,z);
    const turn=Math.atan2(Math.sin(to.heading-rotation.y),Math.cos(to.heading-rotation.y));
    rotation.y+=jump||this.still?turn:turn*(1-Math.exp(-TURN_RATE*seconds));
    if(jump)this.body?.springs.reset();
    this.speed=to.speed;
    this.at=to.at;
    this.aside=to.aside;
    this.beat=to.beat;
    this.placed=true;
  }
  /** Skip `animate` for actors off screen, but keep one-shots advancing with `visible` false. */
  animate(seconds:number,visible:boolean){
    this.time+=seconds;
    if(this.card){
      // A flat picture sits in the middle of its chair, so bring it in front. Without perspective this cannot be seen.
      this.card.position.copy(VIEW).applyAxisAngle(UP,-this.group.rotation.y).multiplyScalar(CARD_FORWARD);
      if(this.speed>0&&!this.still)this.card.position.y+=Math.abs(Math.sin(this.time*9))*0.06;
    }
    const body=this.body;
    if(!body)return;
    if(this.grown<1)this.grow(seconds);
    body.animator.setWalkSpeed(this.speed,body.scale);
    body.gaze.release();
    body.animator.play(this.wanted(),this.speed>0);
    if(this.beat&&this.aside)body.animator.keepTime(this.aside,this.beat.seconds-seconds,this.beat.share);
    body.animator.update(seconds);
    // `play` may have changed the clip since the last frame, so compare with what was dressed.
    if(this.shown!==body.animator.current){
      // One jump for one success, also when a walk follows.
      if(this.shown==='success')this.cheered=true;
      this.showProps();
    }
    this.lean(seconds);
    if(!visible){body.springs.reset();return;}
    body.face.update(seconds,body.animator.current,this.still);
    // Reduced motion keeps the raised head, but nothing that moves.
    body.gaze.update(this.still?0:seconds,body.animator.current,this.group,this.still?null:this.target);
    // The sign follows the head down when its owner sits or nods off.
    this.top=this.height-(this.head?this.standing*ACTOR_SCALE-this.head.getWorldPosition(at).y:0);
    this.emote.update(seconds,body.animator.current,this.group,this.top,this.still);
    if(!this.still){
      this.group.updateMatrixWorld(true);
      body.springs.update(seconds);
    }
  }
  dispose(){
    this.group.removeFromParent();
    this.body?.animator.dispose();
    this.group.traverse(node=>{(node as {skeleton?:{dispose():void}}).skeleton?.dispose();});
    this.card?.material.map?.dispose();
    this.card?.material.dispose();
  }
  /** Draw the version for small sizes, where the model has one. */
  shrink(small:boolean){
    if(!this.body||small===this.small)return;
    this.small=small;
    this.group.traverse(node=>{if(node instanceof Mesh)showFar(node,small);if(isInner(node))node.visible=!small;});
  }
  /** Whether the model is there, with the clip itself and what is held in it. */
  can(clip:ClipName){return !!this.body?.animator.has(clip)&&this.holds(clip);}
  /** Where the hand meets another one in a clip, in metres of the world: to the person's left and ahead. */
  palm(clip:ClipName):Ground|undefined{
    const at=this.body?.animator.palmOf(clip);
    return at&&{x:at[0]*ACTOR_SCALE,z:at[2]*ACTOR_SCALE};
  }
  private holds(clip:ClipName){return !!this.body?.animator.propsOf(clip).every(prop=>this.body!.props.has(prop));}
  private wanted(){
    if(this.speed>0)return this.clip==='deliver'?'carry':'walk';
    if(this.at==='waiting'||this.cheered&&this.clip==='success')return 'idle';
    if(this.aside&&this.holds(this.aside))return this.aside;
    return this.at==='seated'?SEATED[this.clip]??this.clip:this.clip;
  }
  /** On a chair and at the arcade the hands must stay where the furniture is. */
  private lean(seconds:number){
    const wanted=UPRIGHT_CLIPS.includes(this.playing)?0:1-this.body!.animator.seated;
    this.leaning+=(wanted-this.leaning)*(this.still?1:1-Math.exp(-8*seconds));
    const {y}=this.group.rotation;
    this.model!.quaternion.setFromAxisAngle(axis.copy(RIGHT).applyAxisAngle(UP,-y),-LEAN*this.leaning);
    this.model!.position.copy(VIEW).applyAxisAngle(UP,-y).multiplyScalar(FORWARD/ACTOR_SCALE*this.leaning);
  }
  private grow(seconds:number){
    this.grown=this.still?1:Math.min(1,this.grown+seconds/GROW);
    // Ends a little past full size and settles.
    const left=this.grown-1;
    this.model!.scale.setScalar(Math.max(0.01,1+2.7*left**3+1.7*left**2));
  }
  private showProps(){
    const {props,animator}=this.body!;
    this.shown=animator.current;
    for(const [name,node] of props)node.visible=animator.props.includes(name);
  }
}
