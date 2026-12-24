import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Surface='matte'|'metal'|'glass'|'glow'|'screen'|'light'|'shadow';
export type Materials=Record<Surface,THREE.Material>;
export type Vec3=[number,number,number];
type Options={surface?:Surface;round?:number;rotate?:Vec3};
export type ScreenKind='code'|'chart'|'radar'|'blueprint'|'space';
const kinds:ScreenKind[]=['code','chart','radar','blueprint','space'];

/**
 * Collects simple shapes and bakes them into one mesh per surface.
 * Whole rooms stay at a handful of draw calls because colour is a vertex attribute.
 */
export class Kit{
  private readonly parts=new Map<Surface,THREE.BufferGeometry[]>();
  private readonly frame=new THREE.Matrix4();
  private readonly room:number;
  private seed=1;
  constructor(room=-1){this.room=room;}

  /** Run `build` with its origin moved to (x, y, z) and turned about Y. */
  at(x:number,y:number,z:number,turn:number,build:()=>void){
    const saved=this.frame.clone();
    this.frame.multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x,y,z));
    build();
    this.frame.copy(saved);
    return this;
  }

  private push(source:THREE.BufferGeometry,hex:number,at:Vec3,{surface='matte',rotate=[0,0,0]}:Options,screen?:number[]){
    const geometry=source.index?source.toNonIndexed():source.clone();
    source.dispose();
    const local=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotate)).setPosition(...at);
    geometry.applyMatrix4(local.premultiply(this.frame));
    const count=geometry.getAttribute('position').count,{r,g,b}=new THREE.Color(hex);
    const fill=(values:number[])=>new THREE.Float32BufferAttribute(Array.from({length:count},()=>values).flat(),values.length);
    const flat=surface==='screen'||surface==='light'||surface==='shadow';
    if(flat){
      const uv=geometry.getAttribute('uv');
      geometry.setAttribute('uv2d',new THREE.Float32BufferAttribute(
        Array.from({length:count},(_,i)=>[uv.getX(i)*2-1,uv.getY(i)*2-1]).flat(),2));
    }
    geometry.deleteAttribute('uv');
    if(flat||surface==='glow'){geometry.deleteAttribute('normal');geometry.setAttribute('room',fill([this.room]));}
    if(surface==='screen')geometry.setAttribute('screen',fill(screen!));
    geometry.setAttribute('color',fill([r,g,b]));
    this.parts.set(surface,[...(this.parts.get(surface)??[]),geometry]);
    return this;
  }

  /** Box resting on `y`: positions are the centre of its base. */
  box(size:Vec3,at:Vec3,hex:number,options:Options={}){
    const round=Math.min(options.round??.05,Math.min(...size)*.45);
    const geometry=round>.012?new RoundedBoxGeometry(...size,1,round):new THREE.BoxGeometry(...size);
    return this.push(geometry,hex,[at[0],at[1]+size[1]/2,at[2]],options);
  }
  /** Upright cylinder or cone resting on `y`. */
  tube(top:number,bottom:number,height:number,at:Vec3,hex:number,options:Options&{sides?:number}={}){
    return this.push(new THREE.CylinderGeometry(top,bottom,height,options.sides??20),hex,[at[0],at[1]+height/2,at[2]],options);
  }
  ball(radius:number,at:Vec3,hex:number,options:Options&{squash?:number;detail?:number}={}){
    const geometry=new THREE.IcosahedronGeometry(radius,options.detail??2);
    if(options.squash)geometry.scale(1,options.squash,1);
    return this.push(geometry,hex,at,options);
  }
  gem(radius:number,at:Vec3,hex:number,options:Options={}){
    return this.push(new THREE.OctahedronGeometry(radius),hex,at,options);
  }
  ring(radius:number,thickness:number,at:Vec3,hex:number,options:Options={}){
    return this.push(new THREE.TorusGeometry(radius,thickness,8,36),hex,at,{rotate:[Math.PI/2,0,0],...options});
  }
  /** Lit display facing +Z before rotation. `at` is its centre. */
  screen(width:number,height:number,at:Vec3,hex:number,kind:ScreenKind,rotate:Vec3=[0,0,0]){
    return this.push(new THREE.PlaneGeometry(width,height),hex,at,{surface:'screen',rotate},
      [kinds.indexOf(kind),this.seed++*3.17+this.room*11,width/height,0]);
  }
  /** Soft quad on the floor. */
  pool(surface:'light'|'shadow',width:number,depth:number,x:number,z:number,hex=0){
    return this.push(new THREE.PlaneGeometry(width,depth),hex,[x,surface==='light'?.022:.012,z],{surface,rotate:[-Math.PI/2,0,0]});
  }

  build(materials:Materials,name:string){
    const group=new THREE.Group();
    group.name=name;
    for(const [surface,parts] of this.parts){
      const geometry=mergeGeometries(parts);
      if(!geometry)throw new Error(`Cannot merge ${name}/${surface}`);
      parts.forEach(p=>p.dispose());
      const mesh=new THREE.Mesh(geometry,materials[surface]);
      mesh.name=`${name}:${surface}`;
      const solid=surface==='matte'||surface==='metal';
      mesh.castShadow=solid;mesh.receiveShadow=solid;
      mesh.renderOrder=surface==='shadow'?1:surface==='light'?2:surface==='glass'?3:0;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}
