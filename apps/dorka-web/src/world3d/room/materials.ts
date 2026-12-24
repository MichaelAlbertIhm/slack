import * as THREE from 'three';
import {CELL} from './map.ts';
import {color as c} from './palette.ts';

/** Uniforms shared by every room shader, so one write per frame drives them all. */
export type RoomUniforms={uTime:{value:number};uActivity:{value:number[]};/** 1 turns the lights of a room to the alarm colour. */uAlarm:{value:number[]};
  /** The world below: how dark it is, and how close to sunrise or sunset. */
  uNight:{value:number};uDusk:{value:number}};
export const roomUniforms=(rooms:number):RoomUniforms=>({uTime:{value:0},uActivity:{value:new Array<number>(rooms).fill(0)},uAlarm:{value:new Array<number>(rooms).fill(0)},uNight:{value:0},uDusk:{value:0}});

const red=new THREE.Color(c.red).toArray().map(v=>v.toFixed(3)).join();
const activity=(rooms:number)=>`
attribute float room;
uniform float uActivity[${rooms}];uniform float uNight;
float roomActivity(){
  if(room<-.5)return .5;
  float level=0.;
  for(int i=0;i<${rooms};i++)if(abs(room-float(i))<.5)level=uActivity[i];
  return level;
}
uniform float uAlarm[${rooms}];
float roomAlarm(){
  float alarm=0.;
  for(int i=0;i<${rooms};i++)if(abs(room-float(i))<.5)alarm=uAlarm[i];
  return alarm;
}`;
const RED=`vec3(${red})`;
// Shader includes are only recognised on a line of their own.
const output='\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/**
 * Everything solid: one real light, the lamp light stored in the vertices, and floors with slight differences
 * between tiles, a fine grain and soft bands of sheen.
 */
function solid(u:RoomUniforms,rooms:number){
  const material=new THREE.MeshLambertMaterial({vertexColors:true});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,u);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
${activity(rooms)}
attribute vec3 lamp;varying vec3 vLamp;varying vec4 vFloor;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
float alarm=roomAlarm();
vLamp=mix(lamp*(9.+7.*roomActivity())*(1.+.55*uNight),${RED}*1.1,alarm*.6);
vec4 floorAt=modelMatrix*vec4(position,1.);vFloor=vec4(floorAt.xyz,step(.9,normal.y)*step(floorAt.y,.03));`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec4 vFloor;varying vec3 vLamp;
float floorHash(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5453);}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
if(vFloor.w>.99){
  vec2 at=vFloor.xz,tile=floor(at/${CELL.toFixed(2)}),spot=fract(at/${CELL.toFixed(2)});
  float tone=(floorHash(tile)-.5)*.13+(floorHash(floor(at*vec2(5.,60.)))-.5)*.035;
  float band=sin((at.x-at.y)*.42+sin((at.x+at.y)*.13)*1.4);
  float sheen=smoothstep(.45,1.,band)*.10+(spot.x+1.-spot.y)*.035;
  diffuseColor.rgb*=1.+tone+sheen;
}`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vLamp;');
  };
  return material;
}

export const solidMaterials=(u:RoomUniforms,rooms:number)=>({
  matte:solid(u,rooms),
  glass:new THREE.MeshLambertMaterial({vertexColors:true,transparent:true,opacity:.2,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true}),
  ink:new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})
});

/** Light strips and lamps: brighter when the room is busy. */
export const glowMaterial=(u:RoomUniforms,rooms:number)=>new THREE.ShaderMaterial({
  uniforms:u,vertexShader:`${activity(rooms)}
attribute vec3 color;varying vec3 vColor;uniform float uTime;
void main(){
  // Pulses run along the guide lights in the deck, one way on each side of the corridor.
  float guide=step(room,-.5)*step(0.,position.y)*step(position.y,.05)*step(abs(modelMatrix[3].x),.001);
  float run=pow(.5+.5*cos(position.x*.45+(position.z>-1.6?-1.:1.)*uTime*1.6),6.);
  vColor=mix(color*(.72+.75*roomActivity())*mix(1.,.62+1.1*run,guide),${RED}*vec3(1.4,.8,.8),roomAlarm()*.95);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 vColor;void main(){gl_FragColor=vec4(vColor,1.);${output}}`
});

/** Soft quads on the floor: pools of light (additive) or contact shadow (multiplied down). */
export const poolMaterial=(u:RoomUniforms,rooms:number,kind:'light'|'shadow')=>new THREE.ShaderMaterial({
  uniforms:u,transparent:true,depthWrite:false,
  blending:kind==='light'?THREE.AdditiveBlending:THREE.NormalBlending,
  vertexShader:`${activity(rooms)}
attribute vec3 color;attribute vec2 uv2d;varying vec3 vColor;varying vec2 vUv;varying float vLevel;
void main(){vColor=color;vUv=uv2d;vLevel=(.07+.1*roomActivity())*(1.+.9*uNight);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:kind==='light'?`varying vec3 vColor;varying vec2 vUv;varying float vLevel;
void main(){float d=clamp(1.-length(vUv),0.,1.);gl_FragColor=vec4(vColor*d*d*(3.-2.*d)*vLevel,1.);
#include <colorspace_fragment>
}`:`varying vec2 vUv;
void main(){vec2 e=smoothstep(1.,.3,abs(vUv));gl_FragColor=vec4(.02,.035,.08,.42*e.x*e.y);}`
});

/** Reflections of walls on the floor tiles, softer the further they are from the wall. */
export const glossMaterial=(u:RoomUniforms,rooms:number)=>new THREE.ShaderMaterial({
  uniforms:u,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  vertexShader:`${activity(rooms)}
attribute vec3 color;attribute vec2 uv2d;attribute vec4 screen;varying vec3 vColor;varying vec2 vUv;varying vec3 vShape;varying vec2 vFloor;
void main(){vColor=mix(color*(.8+.4*roomActivity())*(1.+.5*uNight),${RED},roomAlarm()*.9);vUv=uv2d;vShape=screen.xyz;vFloor=(modelMatrix*vec4(position,1.)).xz;
gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 vColor;varying vec2 vUv;varying vec3 vShape;varying vec2 vFloor;
void main(){
  float away=.5-.5*vUv.y,ends=smoothstep(0.,.35+away*.4,(1.-abs(vUv.x))*vShape.y*.5);
  // Every tile lies a hair differently, and the grooves between them reflect nothing.
  vec2 tile=vFloor/${CELL.toFixed(2)},edge=min(fract(tile),1.-fract(tile));
  float tilt=fract(sin(dot(floor(tile),vec2(12.98,78.23)))*43758.5453)-.5;
  float wide=(.05+.06*vShape.x*vShape.z)/vShape.z,far=(away+tilt*.05/vShape.z-vShape.x)/wide;
  float line=vShape.x>0.?exp(-far*far):0.;
  float sheen=(1.-away)*(1.-away)*.22*smoothstep(0.,.1,away);
  gl_FragColor=vec4(vColor*(line*.25+sheen*(1.+tilt*.5))*ends*smoothstep(.015,.035,min(edge.x,edge.y)),1.);
#include <colorspace_fragment>
}`
});

/** Procedural displays. kind: 0 code, 1 chart, 2 radar, 3 blueprint, 4 window to space, 5 arcade game, 6 curve, 7 schedule. */
export const screenMaterial=(u:RoomUniforms,rooms:number)=>new THREE.ShaderMaterial({
  uniforms:u,vertexShader:`${activity(rooms)}
attribute vec3 color;attribute vec2 uv2d;attribute vec4 screen;
varying vec3 vColor;varying vec2 vUv;varying vec4 vScreen;varying float vLevel;
void main(){vColor=color;vUv=uv2d*.5+.5;vScreen=screen;vLevel=roomActivity();gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 vColor;varying vec2 vUv;varying vec4 vScreen;varying float vLevel;uniform float uTime;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
void main(){
  float kind=vScreen.x,seed=vScreen.y,aspect=vScreen.z;vec2 uv=vUv;float t=uTime*(.25+vLevel);
  vec3 base=mix(vec3(.012,.03,.06),vColor*.13,.6);float ink=0.;
  if(kind<.5){
    float rows=8.;float y=uv.y*rows-floor(t*1.6);float row=floor(y);
    float indent=floor(hash(vec2(row,seed))*3.)*.09+.08;float len=.25+hash(vec2(row,seed+3.))*.5;
    float word=step(.18,hash(vec2(floor(uv.x*14.*aspect),row+seed)));
    ink=step(indent,uv.x)*step(uv.x,min(.93,indent+len))*step(.3,fract(y))*step(fract(y),.72)*word;
  }else if(kind<1.5){
    float n=floor(6.*aspect);float i=floor(uv.x*n);
    float h=.2+.6*hash(vec2(i,seed))*(.75+.25*sin(t*2.+i*1.7+seed));
    ink=step(.1,uv.y)*step(uv.y,.1+h*.85)*step(.2,fract(uv.x*n))*.85;
  }else if(kind<2.5){
    vec2 p=(uv-.5)*2.;p.x*=aspect;float r=length(p);float a=atan(p.y,p.x);
    float ring=smoothstep(.05,0.,abs(fract(r*3.)-.5)-.02)*step(r,.95)*.5;
    float sweep=pow(fract((a/6.2831853)-t*.25),6.)*step(r,.95);
    ink=ring+sweep*.8;
  }else if(kind<3.5){
    vec2 g=abs(fract(uv*vec2(8.*aspect,8.))-.5);float grid=step(.46,max(g.x,g.y))*.22;
    vec2 q=vec2(uv.x*aspect,uv.y);float box=0.;
    for(int i=0;i<4;i++){vec2 c=vec2(hash(vec2(float(i),seed))*.7*aspect+.15*aspect,.2+.6*hash(vec2(seed,float(i))));
      vec2 d=abs(q-c)-vec2(.16,.09);float e=max(d.x,d.y);box=max(box,step(abs(e),.018));}
    ink=grid+box*(.7+.3*sin(t*3.));
  }else if(kind>6.5){
    // Bars of a schedule under a line that marks today.
    float row=floor(uv.y*7.),from=.08+.1*(6.-row)+.08*hash(vec2(row,seed)),wide=.2+.22*hash(vec2(row,seed+2.)),done=.5+.5*sin(t*.4+row);
    float bar=step(from,uv.x)*step(uv.x,min(.95,from+wide))*step(.28,fract(uv.y*7.))*step(fract(uv.y*7.),.72)*step(.5,row)*step(row,5.5);
    ink=bar*(uv.x<from+wide*done?.95:.4)+step(abs(uv.x-.2-.6*fract(t*.02)),.006)*.9+step(.94,fract(uv.x*8.))*.1;
  }else if(kind>5.5){
    // A curve that climbs from left to right, filled below.
    float x=uv.x-t*.02,curve=.16+.5*uv.x*uv.x+.09*sin(x*13.+seed)+.05*sin(x*31.+seed*2.);
    ink=smoothstep(.028,.012,abs(uv.y-curve))+step(uv.y,curve)*.28*(uv.y/curve)+step(.95,max(fract(uv.x*6.*aspect),fract(uv.y*5.)))*.12;
  }else if(kind>4.5){
    // Rows of invaders step from side to side above a ship that keeps firing.
    float beat=floor(t*3.);float swing=abs(mod(beat,8.)-4.)*.045-.09;vec2 q=vec2((uv.x-swing-.14)/.72*5.,(uv.y-.42)/.46*3.);
    vec2 cell=floor(q),p=floor(fract(q)*7.)-3.;float legs=mod(beat+cell.x,2.);
    float body=step(abs(p.x),2.)*step(-1.,p.y)*step(p.y,2.)*(1.-step(.5,float(abs(p.x)==1.&&p.y==1.)))+float(p.y==-2.&&abs(p.x)==1.+legs);
    float alive=step(0.,cell.x)*step(cell.x,4.)*step(0.,cell.y)*step(cell.y,2.)*step(.2,hash(cell+floor(t*.35)+seed));
    float ship=.5+.32*sin(t*1.3),shot=fract(t*.9);
    ink=body*alive+step(abs(uv.x-ship),.07)*step(abs(uv.y-.12),.03)+step(abs(uv.x-ship),.02)*step(abs(uv.y-.16),.03)
      +step(abs(uv.x-.5-.32*sin((t-shot/.9)*1.3)),.012)*step(abs(uv.y-.2-shot*.7),.035);
  }else{
    // Stars drift past slowly; now and then one streaks by, and a few windows hold a small moon.
    vec2 q=vec2(uv.x*aspect,uv.y);vec2 moving=q*8.+vec2(uTime*.035,seed);vec2 cell=floor(moving);vec2 star=.2+.6*vec2(hash(cell),hash(cell+7.));
    float s=smoothstep(.09,0.,length(fract(moving)-star))*step(.5,hash(cell+2.));
    base=mix(vec3(.02,.04,.13),vec3(.13,.09,.28),uv.y)+vec3(.10,.05,.14)*smoothstep(.35,0.,abs(uv.y-.35-.18*sin(q.x*1.7+seed)));
    vec2 m=(q-vec2(aspect*.66,.62))/.2;float moon=step(.8,fract(seed*.417));
    if(length(m)<1.)base=mix(base,mix(vec3(.12,.16,.32),vec3(.75,.8,.92),smoothstep(-.3,.9,dot(vec3(m,sqrt(1.-dot(m,m))),normalize(vec3(-.6,.5,.6)))))*(.85+.15*hash(floor(m*4.)+seed)),moon);
    float turn=uTime*.11+seed*.37;float go=fract(turn)*7.;vec2 along=vec2(q.x-go*aspect,q.y-.85+go*.35);
    float streak=smoothstep(.02,0.,abs(along.y+along.x*.3))*smoothstep(-.45,0.,along.x)*step(along.x,0.)*step(go,1.4);
    gl_FragColor=vec4(base+vec3(s)*(.7+.3*sin(uTime+hash(cell)*20.))+vec3(.8,.9,1.)*streak,1.);${output}
    return;
  }
  vec2 edge=smoothstep(vec2(0.),vec2(.04),uv)*smoothstep(vec2(0.),vec2(.04),1.-uv);
  float scan=.93+.07*sin(uv.y*90.);
  vec3 c=(base+vColor*ink*(.65+.75*vLevel))*scan*mix(.5,1.,edge.x*edge.y);
  gl_FragColor=vec4(c,1.);${output}
}`
});

/** Five octaves of smooth noise that repeats after 8 units. The backdrop reads it, because phones cannot afford to compute it for every pixel. */
export function noiseTexture(size=512){
  const sum=new Float32Array(size*size);
  let seed=7;
  const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let octave=0,cells=8,part=.5;octave<5;octave++,cells*=2,part/=2){
    const lattice=Float32Array.from({length:cells*cells},random),step=cells/size;
    const ramp=Float32Array.from({length:size},(_,i)=>{const f=i*step%1;return f*f*(3-2*f);});
    // Across first, once for each row of the lattice, then down between two such rows.
    const across=new Float32Array(cells*size);
    for(let row=0;row<cells;row++)for(let x=0;x<size;x++){
      const at=Math.floor(x*step),left=lattice[row*cells+at];
      across[row*size+x]=left+(lattice[row*cells+(at+1)%cells]-left)*ramp[x];
    }
    for(let y=0;y<size;y++){
      const row=Math.floor(y*step),top=row*size,low=(row+1)%cells*size,down=ramp[y];
      for(let x=0;x<size;x++)sum[y*size+x]+=part*(across[top+x]+(across[low+x]-across[top+x])*down);
    }
  }
  const bytes=new Uint8Array(sum.length);
  for(let i=0;i<sum.length;i++)bytes[i]=sum[i]/.97*255;
  const texture=new THREE.DataTexture(bytes,size,size,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}

/** Space behind the deck, drawn in screen space so every camera framing has a full background. */
export const backdropMaterial=(u:RoomUniforms,noise:THREE.Texture)=>new THREE.ShaderMaterial({
  uniforms:{...u,uNoise:{value:noise}},depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
  fragmentShader:`varying vec2 vUv;uniform float uTime,uNight,uDusk;uniform sampler2D uNoise;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return texture2D(uNoise,p/8.).r*.8+texture2D(uNoise,p*.66+.37).r*.2;}
void main(){
  vec2 p=gl_FragCoord.xy;vec3 c=mix(vec3(.010,.016,.045),vec3(.022,.045,.095),vUv.y);
  float cloud=noise(vUv*3.)*.6+noise(vUv*7.+4.)*.3+noise(vUv*15.)*.1;
  c+=vec3(.032,.02,.07)*smoothstep(.45,.85,cloud)+vec3(.0,.016,.03)*smoothstep(.5,.9,noise(vUv*2.6+9.));
  for(int i=0;i<2;i++){float size=i==0?46.:97.;vec2 cell=floor(p/size);vec2 at=.15+.7*vec2(hash(cell),hash(cell+3.7));
    float d=length(fract(p/size)-at)*size;float on=step(i==0?.45:.6,hash(cell+9.1));
    c+=vec3(.75,.88,1.)*on*smoothstep(i==0?1.3:2.1,0.,d)*(.55+.45*sin(uTime*.8+hash(cell)*40.));}
  // A ringed planet, placed by screen height so it stays round in any window.
  float aspect=dFdy(vUv.y)/dFdx(vUv.x);float fit=min(1.,.35+aspect*.6);vec2 q=vec2((vUv.x-.87)*aspect,vUv.y-.83);float size=.13*fit;
  vec2 tilt=mat2(.92,-.39,.39,.92)*q;float d=length(q)/size;
  float ringRadius=length(vec2(tilt.x,tilt.y*3.6))/size,band=smoothstep(1.35,1.42,ringRadius)*smoothstep(2.1,2.,ringRadius)*(.55+.45*sin(ringRadius*38.));
  vec3 ringColor=vec3(.42,.36,.55)*band*.55;
  if(d<1.){
    vec3 n=vec3(q/size,sqrt(1.-d*d));float light=smoothstep(-.25,.9,dot(n,normalize(vec3(-.6,.55,.5))));
    float stripe=noise(vec2(tilt.x*5.,tilt.y*46.))*.5+.5*sin(tilt.y*75.+noise(tilt*22.)*2.);
    vec3 body=mix(vec3(.34,.16,.36),vec3(.85,.42,.36),smoothstep(-.6,.9,stripe));
    c=body*light*.8+vec3(.25,.4,.7)*pow(d,6.)*light*.5;
    if(tilt.y<0.)c=mix(c,ringColor*2.,band*.8);
  }else c+=ringColor+vec3(.12,.16,.32)*smoothstep(1.25,1.,d)*.5;
  // The ship passes over a blue world. Tall windows have the most room for it, below the deck.
  float tall=smoothstep(1.2,.75,aspect);
  if(vUv.y<.4){
    float size=mix(2.6,1.25,tall);vec2 w=vec2((vUv.x-.42)*aspect,vUv.y+size-mix(.2,.23,tall));float r=length(w)/size,land=atan(w.x,w.y)*size/1.25;
    float air=smoothstep(1.+.11/size,1.,r)*step(1.,r),drift=uTime*.004;
    // The sun is over the left horizon at dawn and at dusk.
    vec3 sky=mix(vec3(.12,.34,.62),vec3(.05,.13,.34),uNight);sky=mix(sky,vec3(.92,.36,.10),uDusk*.9*smoothstep(.75,-.45,w.x));
    if(r<1.){
      vec2 g=vec2((land+drift)*9.,sqrt(1.-r*r)*5.6*size);float ground=fbm(g*1.15+fbm(g*2.1)*.7);
      // Deep sea, shallow water along clean coasts, then green, dry and high land.
      vec3 world=mix(vec3(.012,.075,.23),vec3(.03,.25,.38),smoothstep(.43,.515,ground));
      vec3 soil=mix(vec3(.05,.24,.15),vec3(.27,.27,.14),smoothstep(.4,.62,fbm(g*3.+11.)));
      world=mix(world,mix(soil,vec3(.34,.31,.27),smoothstep(.68,.76,ground)),smoothstep(.515,.523,ground));
      // Streaks of cloud with a shadow below them.
      vec2 sky2=g*vec2(1.1,2.5)+vec2(drift*30.,8.);sky2+=fbm(sky2*.8)*1.1;
      world*=1.-.4*smoothstep(.55,.6,fbm(sky2+vec2(.09,.16)));float cover=fbm(sky2);
      world=mix(world,mix(vec3(.46,.58,.74),vec3(.86,.91,.96),smoothstep(.57,.72,cover)),smoothstep(.555,.585,cover)*.88);
      float rim=smoothstep(1.-.25/size,1.,r);
      world*=mix(vec3(1.),vec3(.12,.16,.3),uNight)*mix(vec3(1.),vec3(1.3,.8,.62),uDusk);
      // Towns light up on the land, in clusters and along the coast.
      vec2 town=g*13.;vec2 lamp=.25+.5*vec2(hash(floor(town)),hash(floor(town)+5.));
      float lit=smoothstep(.3,.05,length(fract(town)-lamp))*step(.42,hash(floor(town)+2.))*smoothstep(.5,.75,noise(g*3.1+20.))*smoothstep(.515,.53,ground)*(1.-smoothstep(.55,.58,cover));
      world+=vec3(2.3,1.4,.6)*lit*uNight*(.8+.2*sin(uTime+hash(floor(town))*30.));
      c=mix(c,world*(.25+.75*rim)+sky*pow(r,21.*size)*.7,mix(.72,1.,tall));
    }else c+=sky*1.1*air*air*mix(.4,.6,tall);
  }
  gl_FragColor=vec4(c,1.);${output}
}`
});
