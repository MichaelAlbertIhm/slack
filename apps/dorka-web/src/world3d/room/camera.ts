import * as THREE from 'three';
import {CELL,deckEdge,officeMap,roomRects,gridToWorld} from './map.ts';

export type ScreenPoint={x:number;y:number;visible:boolean};
// The desktop image used this direction too, so left, right and depth order match it.
const VIEW=new THREE.Vector3(1,1,1).normalize();
const DISTANCE=90,ZOOM_MIN=.8,ZOOM_MAX=4;
const ACTOR_HEIGHT=2.8;
/** Metres kept free around people, and the smallest share of a room's width to show. */
const MARGIN=2,CLOSEST=0.55;

/** Orthographic camera with smooth framing of the deck, one room or one worker. */
export class CameraRig{
  readonly camera=new THREE.OrthographicCamera(-1,1,1,-1,1,220);
  reducedMotion:boolean;
  private aspect=16/9;
  private zoomLevel=1;
  private readonly right=new THREE.Vector3(1,0,-1).normalize();
  private readonly up=new THREE.Vector3().crossVectors(VIEW,new THREE.Vector3(1,0,-1).normalize());
  private readonly shown={center:new THREE.Vector3(),half:1};
  private frameBox=new THREE.Box3();
  private whole=true;
  private readonly pan=new THREE.Vector3();
  private target:(()=>{x:number;z:number}|null)|null=null;
  private people:(()=>{x:number;z:number}[])|null=null;

  constructor(reducedMotion=false){this.reducedMotion=reducedMotion;this.overview();this.snap();}

  get zoom(){return this.zoomLevel;}
  resize(width:number,height:number){this.aspect=Math.max(width,1)/Math.max(height,1);this.snap();}

  overview(){
    this.reset();this.whole=true;
  }
  /** In a tall window a whole room leaves its people tiny, so there the view closes in on `people`. */
  focusRoom(id:string,people:(()=>{x:number;z:number}[])|null=null){
    const room=roomRects.find(r=>r.id===id);
    if(!room)return;
    const [left,top,right,bottom]=room.rect,a=gridToWorld(left,top),b=gridToWorld(right,bottom);
    this.frame(new THREE.Box3(new THREE.Vector3(a.x,0,a.z),new THREE.Vector3(b.x,ACTOR_HEIGHT,b.z)));
    this.people=people;
  }
  /** Track a moving worker until another framing is chosen. Return null to hold the last position. */
  follow(position:()=>{x:number;z:number}|null){this.reset();this.target=position;this.track();}
  private reset(){this.target=this.people=null;this.whole=false;this.zoomLevel=1;this.pan.set(0,0,0);}
  private frame(box:THREE.Box3){this.reset();this.frameBox=box;}
  private track(){
    const at=this.target?.();
    if(at)this.frameBox.set(new THREE.Vector3(at.x-4.5,0,at.z-4.5),new THREE.Vector3(at.x+4.5,ACTOR_HEIGHT,at.z+4.5));
  }

  setZoom(level:number){this.zoomLevel=THREE.MathUtils.clamp(level,ZOOM_MIN,ZOOM_MAX);}
  /** Drag by CSS pixels: the deck follows the pointer. */
  dragBy(dx:number,dy:number,viewHeight:number){
    const metres=this.shown.half*2/Math.max(viewHeight,1);
    this.pan.addScaledVector(this.right,-dx*metres).addScaledVector(this.up,dy*metres);
    const limit=officeMap.columns*CELL/2;
    this.pan.clampLength(0,limit);
  }

  /** Tall windows are too narrow for the empty deck around the rooms, so there the rooms fill the width. */
  private deckBox(){
    const {left,top,right,bottom,hull}=this.aspect<1?{left:1.5,top:1.5,right:29.5,bottom:19.5,hull:deckEdge.hull}:deckEdge,a=gridToWorld(left,top),b=gridToWorld(right,bottom);
    return new THREE.Box3(new THREE.Vector3(a.x,-1.2,a.z),new THREE.Vector3(b.x,hull,b.z));
  }
  private goal(){
    // Fit the box on the view axes, so any window shape shows all of it.
    let left=Infinity,right=-Infinity,low=Infinity,high=-Infinity;
    const corner=new THREE.Vector3(),{min,max}=this.whole?this.deckBox():this.frameBox;
    for(let i=0;i<8;i++){
      corner.set(i&1?max.x:min.x,i&2?max.y:min.y,i&4?max.z:min.z);
      const u=corner.dot(this.right),v=corner.dot(this.up);
      left=Math.min(left,u);right=Math.max(right,u);low=Math.min(low,v);high=Math.max(high,v);
    }
    const crowd=this.aspect<1?this.people?.()??[]:[];
    if(crowd.length){
      const middle=(left+right)/2,least=(right-left)*CLOSEST/2,centre=new THREE.Vector3();
      let near=Infinity,far=-Infinity,feet=Infinity,heads=-Infinity;
      for(const {x,z} of crowd){
        const u=centre.set(x,0,z).dot(this.right),v=centre.dot(this.up);
        near=Math.min(near,u-MARGIN);far=Math.max(far,u+MARGIN);feet=Math.min(feet,v-MARGIN/2);heads=Math.max(heads,v+ACTOR_HEIGHT+MARGIN/2);
      }
      // Never closer than part of the room, never wider than all of it.
      const at=(near+far)/2,reach=Math.min((right-left)/2,Math.max(least,(far-near)/2));
      left=THREE.MathUtils.clamp(at,middle-(right-left)/2+reach,middle+(right-left)/2-reach)-reach;right=left+2*reach;
      low=feet;high=heads;
    }
    const half=Math.max((high-low)/2,(right-left)/2/this.aspect)*(this.whole&&this.aspect>=1?1.05:1.01)/this.zoomLevel;
    const center=new THREE.Vector3().addScaledVector(this.right,(left+right)/2).addScaledVector(this.up,(low+high)/2).add(this.pan);
    return {center,half};
  }
  private apply(){
    const {center,half}=this.shown,camera=this.camera;
    camera.position.copy(center).addScaledVector(VIEW,DISTANCE);
    camera.lookAt(center);
    camera.top=half;camera.bottom=-half;camera.right=half*this.aspect;camera.left=-camera.right;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  /** Jump to the current framing without easing. */
  snap(){const {center,half}=this.goal();this.shown.center.copy(center);this.shown.half=half;this.apply();}
  update(dt:number){
    this.track();
    if(this.reducedMotion){this.snap();return;}
    const {center,half}=this.goal(),ease=1-Math.exp(-Math.min(dt,.1)*6);
    this.shown.center.lerp(center,ease);
    this.shown.half+=(half-this.shown.half)*ease;
    this.apply();
  }

  /** CSS pixel position for name tags and room labels. */
  project(point:{x:number;y?:number;z:number},width:number,height:number):ScreenPoint{
    const p=new THREE.Vector3(point.x,point.y??0,point.z).project(this.camera);
    return {x:(p.x+1)/2*width,y:(1-p.y)/2*height,visible:Math.abs(p.x)<=1&&Math.abs(p.y)<=1};
  }
}
