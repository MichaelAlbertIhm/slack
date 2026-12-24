import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Surface='matte'|'metal'|'glass'|'glow'|'screen'|'light'|'shadow'|'ink';
export type Materials=Record<Surface,THREE.Material>;
export type Vec3=[number,number,number];
type Options={surface?:Surface;outline?:boolean;round?:number;rotate?:Vec3};
export type ScreenKind='code'|'chart'|'radar'|'blueprint'|'space';
// Rows from top to bottom; each number holds three bits.
const glyphs:Record<string,number[]>={A:[2,5,7,5,5],B:[6,5,6,5,6],C:[3,4,4,4,3],D:[6,5,5,5,6],E:[7,4,6,4,7],K:[5,5,6,5,5],L:[4,4,4,4,7],O:[2,5,5,5,2],P:[6,5,6,4,4],
  Q:[2,5,5,6,3],R:[6,5,6,5,5],S:[3,4,2,1,6],V:[5,5,5,5,2],'<':[1,2,4,2,1],'>':[4,2,1,2,4],'/':[1,1,2,4,4],'+':[0,2,7,2,0],' ':[0,0,0,0,0]};
const INK=.014;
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
  /** While true, solid parts also get a dark shell that draws their outline. */
  inked=false;
  constructor(room=-1){this.room=room;}

  /** Run `build` with its origin moved to (x, y, z) and turned about Y. */
  at(x:number,y:number,z:number,turn:number,build:()=>void){
    const saved=this.frame.clone();
    this.frame.multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x,y,z));
    build();
    this.frame.copy(saved);
    return this;
  }

  private push(source:THREE.BufferGeometry,hex:number,at:Vec3,{surface='matte',rotate=[0,0,0],outline=true}:Options,screen?:number[]){
    if(this.inked&&outline&&(surface==='matte'||surface==='metal'))this.shell(source,hex,at,rotate);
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
    if(flat||surface==='glow'||surface==='ink')geometry.deleteAttribute('normal');
    if(flat||surface==='glow')geometry.setAttribute('room',fill([this.room]));
    if(surface==='screen')geometry.setAttribute('screen',fill(screen!));
    geometry.setAttribute('color',fill([r,g,b]));
    this.parts.set(surface,[...(this.parts.get(surface)??[]),geometry]);
    return this;
  }

  private shell(source:THREE.BufferGeometry,hex:number,at:Vec3,rotate:Vec3){
    source.computeBoundingBox();
    const size=source.boundingBox!.getSize(new THREE.Vector3());
    // Paper-thin and tiny parts would turn into dark blobs.
    if(Math.min(size.x,size.y,size.z)<.045||Math.max(size.x,size.y,size.z)<.24)return;
    // Gently rounded boxes get a plain box: twelve triangles, and the corners look the same.
    const shell=source.userData.plainShell?new THREE.BoxGeometry(size.x,size.y,size.z):source.clone();
    shell.scale(1+INK*2/size.x,1+INK*2/size.y,1+INK*2/size.z);
    // A dark shade of the part's own colour, so characters keep the strongest lines.
    const tone=new THREE.Color(hex);
    tone.setRGB(tone.r*tone.r*.35,tone.g*tone.g*.35,tone.b*tone.b*.35);
    this.push(shell,tone.getHex(),at,{surface:'ink',rotate});
  }

  /** Box resting on `y`: positions are the centre of its base. */
  box(size:Vec3,at:Vec3,hex:number,options:Options={}){
    // Rounding small parts costs triangles that nobody can see.
    const round=Math.max(...size)<.45?0:Math.min(options.round??.05,Math.min(...size)*.45);
    const geometry=round>.012?new RoundedBoxGeometry(...size,1,round):new THREE.BoxGeometry(...size);
    geometry.userData.plainShell=round<=.08;
    return this.push(geometry,hex,[at[0],at[1]+size[1]/2,at[2]],options);
  }
  /** Upright cylinder or cone resting on `y`. */
  tube(top:number,bottom:number,height:number,at:Vec3,hex:number,options:Options&{sides?:number}={}){
    return this.push(new THREE.CylinderGeometry(top,bottom,height,options.sides??(Math.max(top,bottom)<.12?10:20)),hex,[at[0],at[1]+height/2,at[2]],options);
  }
  ball(radius:number,at:Vec3,hex:number,options:Options&{squash?:number;detail?:number}={}){
    const geometry=new THREE.IcosahedronGeometry(radius,options.detail??(radius<.2?1:2));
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
  /** Pointed leaf that starts at `at`, rises at `lift` radians and droops toward its tip. */
  leaf(length:number,width:number,at:Vec3,turn:number,lift:number,hex:number){
    const mid=[Math.cos(lift)*length*.55,Math.sin(lift)*length*.55],tip=[mid[0]+Math.cos(lift-.9)*length*.45,mid[1]+Math.sin(lift-.9)*length*.45];
    const point=(along:number[],side:number,fold=0)=>[along[0],along[1]+fold,side];
    const base=[0,0,0],a=point(mid,width/2,width*.18),b=point(mid,-width/2,width*.18),m=point(mid,0),t=point(tip,0);
    const top=[base,a,m, base,m,b, m,a,t, m,t,b];
    const geometry=new THREE.BufferGeometry();
    // Both sides are separate faces, so each gets its own shading.
    geometry.setAttribute('position',new THREE.Float32BufferAttribute([...top,...top.map((_,i)=>top[i-i%3+2-i%3])].flat(),3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Array(48).fill(0),2));
    geometry.computeVertexNormals();
    return this.push(geometry,hex,at,{rotate:[0,turn,0],outline:false});
  }
  /** Flat floor marking that workers walk over. */
  decal(width:number,depth:number,x:number,z:number,hex:number,level=0,surface:Surface='matte'){
    return this.push(new THREE.PlaneGeometry(width,depth),hex,[x,.006+level*.003,z],{surface,rotate:[-Math.PI/2,0,0]});
  }
  /** Flat compass point from the origin toward +X. */
  blade(length:number,width:number,hex:number,level=0){
    const shape=new THREE.Shape([new THREE.Vector2(.12,0),new THREE.Vector2(length*.5,-width/2),new THREE.Vector2(length,0),new THREE.Vector2(length*.5,width/2)]);
    return this.push(new THREE.ShapeGeometry(shape),hex,[0,.006+level*.003,0],{rotate:[-Math.PI/2,0,0]});
  }
  disc(inner:number,outer:number,x:number,z:number,hex:number,level=0,surface:Surface='matte'){
    return this.push(new THREE.RingGeometry(inner,outer,56,1),hex,[x,.006+level*.003,z],{surface,rotate:[-Math.PI/2,0,0]});
  }
  /** Light falling down a wall: an additive quad in front of it, brightest along its middle. */
  wash(width:number,height:number,at:Vec3,hex:number){
    return this.push(new THREE.PlaneGeometry(width,height),hex,at,{surface:'light'});
  }
  /** Letters built from small blocks, 3 x 5 per glyph. */
  sign(text:string,at:Vec3,pixel:number,hex:number,surface:Surface='glow'){
    const span=text.length*4-1;
    [...text].forEach((letter,n)=>glyphs[letter].forEach((bits,row)=>{
      for(let column=0;column<3;column++)if(bits>>(2-column)&1)
        this.box([pixel*.92,pixel*.92,.06],[at[0]+(n*4+column-span/2+.5)*pixel,at[1]+(4-row)*pixel,at[2]],hex,{surface,round:0});
    }));
    return this;
  }
  /** Soft quad on the floor. */
  pool(surface:'light'|'shadow',width:number,depth:number,x:number,z:number,hex=0){
    return this.push(new THREE.PlaneGeometry(width,depth),hex,[x,surface==='light'?.034:.03,z],{surface,rotate:[-Math.PI/2,0,0]});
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
