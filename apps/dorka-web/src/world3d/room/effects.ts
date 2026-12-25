import * as THREE from 'three';
import {color as c} from './palette.ts';

export type Point={x:number;y?:number;z:number};
export type RingKind='select'|'work'|'alert';
type Shape=0|1|2|3|4; // soft disc, four-point star, square chip, music note, heart
type Spray={count:number;shape:Shape;colors:number[];size:[number,number];life:[number,number];spread:number;speed:[number,number];lift:[number,number];gravity:number;height?:number};

const SPRAYS={
  notes:{count:1,shape:3,colors:[c.white,c.amber,c.cyan],size:[.6,.8],life:[1.8,2.4],spread:.5,speed:[.05,.25],lift:[.8,1.15],gravity:0},
  hearts:{count:1,shape:4,colors:[c.coral,0xff8fa8],size:[.45,.6],life:[1.4,2],spread:.2,speed:[.05,.2],lift:[.5,.8],gravity:0},
  drops:{count:3,shape:0,colors:[0x9fe4ff,c.white],size:[.16,.24],life:[.3,.42],spread:.07,speed:[.02,.12],lift:[-.2,0],gravity:5},
  sparks:{count:3,shape:1,colors:[c.amber,c.warm,c.white],size:[.3,.5],life:[.3,.55],spread:.05,speed:[.4,1.1],lift:[.5,1.3],gravity:4}
} satisfies Record<string,Spray>;
const CAPACITY=600,WAVE=1.5;
const between=([a,b]:[number,number])=>a+Math.random()*(b-a);

/** Pooled particles animated on the GPU, plus floor rings that stay until cleared. */
export class Effects{
  readonly group=new THREE.Group();
  reducedMotion:boolean;
  /** Called for every footstep, so the room can react to people passing. */
  onStep:((at:Point)=>void)|null=null;
  /** Called for every completed task, so its room can join in. */
  onSuccess:((at:Point)=>void)|null=null;
  /** Called for every burst of `work`, so the desk there can light up. */
  onWork:((at:Point)=>void)|null=null;
  private readonly time={value:0};
  private readonly scale={value:1};
  private cursor=0;
  private readonly points:THREE.Points<THREE.BufferGeometry,THREE.ShaderMaterial>;
  private readonly rings=new Map<string,THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>>();
  private readonly waves:THREE.Mesh<THREE.PlaneGeometry,THREE.ShaderMaterial>[]=[];
  private readonly plane=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);

  constructor(reducedMotion=false){
    this.reducedMotion=reducedMotion;
    this.group.name='effects';
    const geometry=new THREE.BufferGeometry();
    for(const [name,size] of [['position',3],['velocity',4],['tint',3],['born',4]] as const){
      const data=new Float32Array(CAPACITY*size);
      if(name==='born')data.fill(-1e6);
      geometry.setAttribute(name,new THREE.BufferAttribute(data,size).setUsage(THREE.DynamicDrawUsage));
    }
    // born = start time, lifetime, size in metres, shape
    this.points=new THREE.Points(geometry,new THREE.ShaderMaterial({
      uniforms:{uTime:this.time,uScale:this.scale},transparent:true,depthWrite:false,
      vertexShader:`attribute vec4 velocity;attribute vec3 tint;attribute vec4 born;uniform float uTime,uScale;
varying vec3 vTint;varying float vAge;varying float vShape;
void main(){float t=uTime-born.x;vAge=t/max(born.y,.001);vTint=tint;vShape=born.w;
  if(vAge<0.||vAge>=1.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
  vec3 p=position+velocity.xyz*t*(1.-.35*vAge);p.y=max(.05,p.y-.5*velocity.w*t*t);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  gl_PointSize=born.z*uScale*(vShape<.5?.6+vAge:1.-.5*vAge);}`,
      fragmentShader:`varying vec3 vTint;varying float vAge;varying float vShape;
void main(){vec2 p=gl_PointCoord*2.-1.;float a;
  if(vShape<.5)a=smoothstep(1.,.2,length(p))*.5;
  else if(vShape<1.5){vec2 q=abs(p);a=smoothstep(.1,.0,q.x*q.y)*smoothstep(1.,.3,length(p));}
  else if(vShape>3.5){vec2 q=vec2(p.x,-p.y)*1.15;q.y-=.62*sqrt(abs(q.x))-.12;a=smoothstep(.62,.5,dot(q,q));}
  else if(vShape>2.5){float head=smoothstep(.34,.27,length((p-vec2(-.2,.55))*vec2(1.,1.25))),stem=step(abs(p.x-.06),.07)*step(abs(p.y+.12),.68),flag=step(abs(p.y+.62-p.x*.7),.16)*step(abs(p.x-.3),.28);a=max(head,max(stem,flag));}
  else{float r=vAge*9.;p=mat2(cos(r),-sin(r),sin(r),cos(r))*p;a=step(max(abs(p.x),abs(p.y)*1.6),.62);}
  a*=smoothstep(1.,.6,vAge);if(a<.01)discard;gl_FragColor=vec4(vTint,a);
#include <colorspace_fragment>
}`
    }));
    this.points.frustumCulled=false;
    this.points.renderOrder=6;
    const buffer=new THREE.Vector2();
    this.points.onBeforeRender=(renderer,_scene,camera)=>{
      // projectionMatrix[5] is 2 / visible height for an orthographic camera.
      this.scale.value=renderer.getDrawingBufferSize(buffer).y*camera.projectionMatrix.elements[5]/2;
      this.points.material.uniformsNeedUpdate=true;
    };
    this.group.add(this.points);
  }

  private spray(at:Point,s:Spray){
    if(this.reducedMotion)return;
    const geometry=this.points.geometry,tint=new THREE.Color();
    for(let n=0;n<s.count;n++){
      const i=this.cursor=(this.cursor+1)%CAPACITY,angle=Math.random()*Math.PI*2,speed=between(s.speed),off=Math.random()*s.spread;
      geometry.getAttribute('position').setXYZ(i,at.x+Math.cos(angle)*off,(at.y??0)+(s.height??0),at.z+Math.sin(angle)*off);
      geometry.getAttribute('velocity').setXYZW(i,Math.cos(angle)*speed,between(s.lift),Math.sin(angle)*speed,s.gravity);
      tint.set(s.colors[Math.floor(Math.random()*s.colors.length)]);
      geometry.getAttribute('tint').setXYZ(i,tint.r,tint.g,tint.b);
      geometry.getAttribute('born').setXYZW(i,this.time.value,between(s.life),between(s.size),s.shape);
    }
    for(const name of ['position','velocity','tint','born'])geometry.getAttribute(name).needsUpdate=true;
  }

  /** One foot landing. */
  footstep(at:Point){
    this.onStep?.(at);
    this.spray(at,{count:3,shape:0,colors:[0xa9bfd8],size:[.35,.6],life:[.35,.6],spread:.15,speed:[.2,.6],lift:[.15,.4],gravity:0});
  }
  /** Call a few times per second above a worker that is working. */
  work(at:Point,hex:number=c.cyan){
    this.onWork?.(at);
    this.spray(at,{count:2,shape:1,colors:[hex,c.white],size:[.3,.6],life:[.7,1.2],spread:.7,speed:[.05,.3],lift:[.5,1],gravity:0,height:2});
  }
  /** Rings of light that run out over the floor from one point and fade. */
  private wave(at:Point,hex:number){
    if(this.reducedMotion)return;
    const wave=new THREE.Mesh(this.plane,new THREE.ShaderMaterial({
      uniforms:{uAge:{value:0},uTint:{value:new THREE.Color(hex)}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:'varying vec2 vUv;void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec2 vUv;uniform float uAge;uniform vec3 uTint;
float front(float r,float at){float d=(r-at)/(at>r?.075:.02);return at>0.?exp(-d*d):0.;}
void main(){float r=length(vUv),go=1.-(1.-uAge)*(1.-uAge),light=front(r,go*.95)+.5*front(r,go*.95-.22);
  gl_FragColor=vec4(uTint*light*(1.-uAge)*smoothstep(1.,.85,r)*.5,1.);
#include <colorspace_fragment>
}`
    }));
    wave.position.set(at.x,(at.y??0)+.045,at.z);wave.scale.setScalar(11);wave.renderOrder=3;
    this.waves.push(wave);this.group.add(wave);
  }
  /** One completed task. */
  success(at:Point){
    this.onSuccess?.(at);
    this.wave(at,c.warm);
    this.spray(at,{count:46,shape:2,colors:[c.amber,c.coral,c.teal,c.leafLight,c.lilac,c.white],size:[.22,.38],life:[1.1,1.9],spread:.2,speed:[.8,2.6],lift:[2.8,5.6],gravity:6.5,height:3.4});
    this.spray(at,{count:12,shape:1,colors:[c.warm,c.white],size:[.5,.95],life:[.5,1],spread:.9,speed:[.2,1],lift:[.4,1.6],gravity:0,height:1.8});
  }
  /** Rising steam, used by the galley. */
  steam(at:Point){this.spray(at,{count:1,shape:0,colors:[c.white],size:[.3,.5],life:[1.2,2],spread:.08,speed:[.02,.12],lift:[.35,.6],gravity:0});}

  /** Notes, drops, sparks or hearts from a station that somebody uses. */
  play(at:Point,kind:keyof typeof SPRAYS){this.spray(at,SPRAYS[kind]);}

  /** Show, move or restyle a floor ring under an actor. Rings carry state, so reduced motion keeps them. */
  ring(id:string,kind:RingKind,at:Point){
    let ring=this.rings.get(id);
    if(!ring){
      ring=new THREE.Mesh(this.plane,new THREE.ShaderMaterial({
        uniforms:{uTime:this.time,uTint:{value:new THREE.Color()},uKind:{value:0}},transparent:true,depthWrite:false,
        vertexShader:'varying vec2 vUv;void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:`varying vec2 vUv;uniform float uTime,uKind;uniform vec3 uTint;
void main(){float r=length(vUv),a=atan(vUv.y,vUv.x);
  float line=smoothstep(.07,.03,abs(r-.74)),fill=smoothstep(.74,0.,r)*.22;
  float dash=uKind>.5&&uKind<1.5?step(.35,fract(a*1.2732+uTime*.6)):1.;
  float wave=uKind>1.5?smoothstep(.1,.0,abs(r-.74-.24*fract(uTime*.9)))*(1.-fract(uTime*.9)):0.;
  float alpha=max(line*dash,wave)+fill;if(alpha<.01)discard;gl_FragColor=vec4(uTint,alpha);
#include <colorspace_fragment>
}`
      }));
      ring.renderOrder=4;
      this.rings.set(id,ring);this.group.add(ring);
    }
    ring.position.set(at.x,(at.y??0)+.05,at.z);
    ring.scale.setScalar(kind==='alert'?2.7:2.4);
    ring.userData.kind=kind;
    ring.material.uniforms.uKind.value=['select','work','alert'].indexOf(kind);
    ring.material.uniforms.uTint.value.set({select:c.white,work:c.cyan,alert:c.red}[kind]);
  }
  /** Where people stand who are stuck and need someone. */
  alerts():Point[]{return [...this.rings.values()].filter(r=>r.userData.kind==='alert').map(r=>r.position);}
  clearRing(id:string){
    const ring=this.rings.get(id);
    if(!ring)return;
    this.group.remove(ring);ring.material.dispose();this.rings.delete(id);
  }

  update(dt:number){
    if(!this.reducedMotion)this.time.value+=dt;
    for(const wave of [...this.waves]){
      wave.material.uniforms.uAge.value+=dt/WAVE;
      if(wave.material.uniforms.uAge.value<1&&!this.reducedMotion)continue;
      this.group.remove(wave);wave.material.dispose();this.waves.splice(this.waves.indexOf(wave),1);
    }
  }
  dispose(){
    for(const id of [...this.rings.keys()])this.clearRing(id);
    for(const wave of this.waves)wave.material.dispose();
    this.plane.dispose();this.points.geometry.dispose();this.points.material.dispose();
  }
}
