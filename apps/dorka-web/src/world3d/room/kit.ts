import * as THREE from 'three';
import {lampAt} from './lamps.ts';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Surface='matte'|'glass'|'glow'|'screen'|'light'|'gloss'|'shadow'|'ink';
export type Materials=Record<Surface,THREE.Material>;
export type Vec3=[number,number,number];
type Options={surface?:Surface|'metal';outline?:boolean;round?:number;rotate?:Vec3};
export type ScreenKind='code'|'chart'|'radar'|'blueprint'|'space'|'game'|'line'|'plan';
// Rows from top to bottom; each number holds three bits.
const glyphs:Record<string,number[]>={A:[2,5,7,5,5],B:[6,5,6,5,6],C:[3,4,4,4,3],D:[6,5,5,5,6],E:[7,4,6,4,7],K:[5,5,6,5,5],L:[4,4,4,4,7],O:[2,5,5,5,2],P:[6,5,6,4,4],
  Q:[2,5,5,6,3],R:[6,5,6,5,5],S:[3,4,2,1,6],V:[5,5,5,5,2],'<':[1,2,4,2,1],'>':[4,2,1,2,4],'/':[1,1,2,4,4],'+':[0,2,7,2,0],' ':[0,0,0,0,0]};
const INK=.014;
// The camera and the key light never turn, so faces that point away from them can be left out of still geometry.
const VIEW=new THREE.Vector3(1,1,1),SUN=new THREE.Vector3(-16,38,20);
const noRange=(mesh:THREE.Mesh)=>mesh.geometry.setDrawRange(0,0);

/** Keep the triangles that `keep` accepts by their (unnormalised) face normal. */
function filterFaces(geometry:THREE.BufferGeometry,keep:(normal:THREE.Vector3)=>boolean){
  const position=geometry.getAttribute('position'),[a,b,c]=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],chosen:number[]=[];
  for(let i=0;i<position.count;i+=3){
    a.fromBufferAttribute(position,i);b.fromBufferAttribute(position,i+1).sub(a);c.fromBufferAttribute(position,i+2).sub(a);
    if(keep(b.cross(c)))chosen.push(i,i+1,i+2);
  }
  const result=new THREE.BufferGeometry();
  for(const [name,{array,itemSize}] of Object.entries(geometry.attributes) as [string,THREE.BufferAttribute][]){
    const values=new Float32Array(chosen.length*itemSize);
    chosen.forEach((from,to)=>{for(let n=0;n<itemSize;n++)values[to*itemSize+n]=array[from*itemSize+n];});
    result.setAttribute(name,new THREE.BufferAttribute(values,itemSize));
  }
  geometry.dispose();
  return result;
}

/** A plain stand-in that throws nearly the same shadow, or null for parts too small to matter. */
function shadowShape(source:THREE.BufferGeometry){
  source.computeBoundingBox();
  const {min,max}=source.boundingBox!,size=max.clone().sub(min),middle=max.clone().add(min).multiplyScalar(.5);
  if(Math.max(size.x,size.y,size.z)<.3)return null;
  if(/Box/.test(source.type))return new THREE.BoxGeometry(size.x,size.y,size.z).translate(middle.x,middle.y,middle.z).toNonIndexed();
  if(source instanceof THREE.CylinderGeometry){
    const {radiusTop,radiusBottom,height}=source.parameters;
    return new THREE.CylinderGeometry(radiusTop,radiusBottom,height,size.x>.5?12:6).toNonIndexed();
  }
  if(source instanceof THREE.IcosahedronGeometry)return new THREE.IcosahedronGeometry(1,size.x>1?1:0).scale(size.x/2,size.y/2,size.z/2);
  return source.index?source.toNonIndexed():source.clone();
}
const kinds:ScreenKind[]=['code','chart','radar','blueprint','space','game','line','plan'];

/**
 * Collects simple shapes and bakes them into one mesh per surface.
 * Whole rooms stay at a handful of draw calls because colour is a vertex attribute.
 */
export class Kit{
  private readonly parts=new Map<Surface,THREE.BufferGeometry[]>();
  private readonly casters:THREE.BufferGeometry[]=[];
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

  private push(source:THREE.BufferGeometry,hex:number,at:Vec3,{surface:wanted='matte',rotate=[0,0,0],outline=true}:Options,screen?:number[]){
    // Metal is a darker matte: one material fewer, and nothing here reflects anything.
    const surface:Surface=wanted==='metal'?'matte':wanted;
    if(this.inked&&outline&&surface==='matte')this.shell(source,hex,at,rotate);
    const place=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotate)).setPosition(...at).premultiply(this.frame);
    const caster=surface==='matte'?shadowShape(source)?.applyMatrix4(place):null;
    caster?.computeBoundingBox();
    // Floors and markings catch shadows and throw none.
    if(caster&&caster.boundingBox!.max.y>.08){for(const name of ['uv','normal'])caster.deleteAttribute(name);this.casters.push(caster);}
    const geometry=source.index?source.toNonIndexed():source.clone();
    source.dispose();
    geometry.applyMatrix4(place);
    const count=geometry.getAttribute('position').count,{r,g,b}=new THREE.Color(hex).multiplyScalar(wanted==='metal'?.72:1);
    const fill=(values:number[])=>new THREE.Float32BufferAttribute(Array.from({length:count},()=>values).flat(),values.length);
    const flat=surface==='screen'||surface==='gloss'||surface==='light'||surface==='shadow';
    if(flat){
      const uv=geometry.getAttribute('uv');
      geometry.setAttribute('uv2d',new THREE.Float32BufferAttribute(
        Array.from({length:count},(_,i)=>[uv.getX(i)*2-1,uv.getY(i)*2-1]).flat(),2));
    }
    geometry.deleteAttribute('uv');
    if(flat||surface==='glow'||surface==='ink')geometry.deleteAttribute('normal');
    if(flat||surface==='glow'||surface==='matte')geometry.setAttribute('room',fill([this.room]));
    if(screen)geometry.setAttribute('screen',fill(screen));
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
    return this.push(new THREE.TorusGeometry(radius,thickness,6,30),hex,at,{rotate:[Math.PI/2,0,0],...options});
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
  /**
   * Mirror image on the polished floor of a wall whose face is at local z=`from`, `reach` metres of it from the bottom up.
   * The camera looks along (-1,-1,-1), so what is `h` high shows `h` in front of the wall and `h` to the side.
   * `line` is the height of a bright edge or light strip; without it the image is an even sheen.
   */
  gloss(length:number,reach:number,from:number,hex:number,line=0){
    const geometry=new THREE.PlaneGeometry(length,reach),position=geometry.getAttribute('position');
    // Local +X is world +X for the walls along X, and world -Z for the turned ones.
    const side=new THREE.Vector3(1,0,0).transformDirection(this.frame).x>.5?1:-1;
    for(let i=0;i<position.count;i++)position.setX(i,position.getX(i)+side*(reach/2-position.getY(i)));
    return this.push(geometry,hex,[0,.026,from+reach/2],{surface:'gloss',rotate:[-Math.PI/2,0,0]},[line/reach,length,reach,0]);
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
  /**
   * Flat pixel drawing on a floor square of `size` metres around (x, z). It faces the camera and is stretched away
   * from it, so it looks upright and undistorted. Neighbouring pixels in a row become one strip.
   */
  icon(lines:readonly string[],x:number,z:number,size:number,hex:number){
    const wide=lines[0].length,tall=lines.length*Math.sqrt(3),pixel=size*Math.SQRT2/(wide+tall),step=pixel*Math.sqrt(3);
    return this.at(x,0,z,Math.PI/4,()=>lines.forEach((line,row)=>{
      for(const {0:strip,index} of line.matchAll(/#+/g))
        this.decal(strip.length*pixel,step,(index+(strip.length-wide)/2)*pixel,(row+.5-lines.length/2)*step,hex,1);
    }));
  }
  /** Soft quad on the floor. */
  pool(surface:'light'|'shadow',width:number,depth:number,x:number,z:number,hex=0){
    return this.push(new THREE.PlaneGeometry(width,depth),hex,[x,surface==='light'?.034:.03,z],{surface,rotate:[-Math.PI/2,0,0]});
  }

  private merged(surface:Surface){
    const parts=this.parts.get(surface)!,geometry=mergeGeometries(parts);
    if(!geometry)throw new Error('Cannot merge '+surface);
    parts.forEach(p=>p.dispose());
    return geometry;
  }

  /** One mesh per surface, for things that move. */
  build(materials:Materials,name:string){
    const group=new THREE.Group();
    group.name=name;
    for(const surface of this.parts.keys()){
      const geometry=this.merged(surface);
      if(surface==='matte')lampAt(geometry,this.room,true);
      group.add(makeMesh(geometry,materials,surface,`${name}:${surface}`,surface==='matte'));
    }
    this.casters.forEach(g=>g.dispose());
    this.clear();
    return group;
  }
  private clear(){this.parts.clear();this.casters.length=0;}

  /**
   * Bakes things that never move. Hidden faces are dropped, and one mesh of simple stand-ins throws every shadow.
   * Solid parts stay one mesh per kit, so a view of one room skips the others; the small remaining surfaces are shared.
   */
  static assemble(kits:readonly (readonly [string,Kit])[],materials:Materials){
    const group=new THREE.Group(),shared=new Map<Surface,THREE.BufferGeometry[]>(),casters:THREE.BufferGeometry[]=[];
    for(const [name,kit] of kits){
      for(const surface of kit.parts.keys()){
        // Ink shells show their inner side, so there the faces turned away are the visible ones.
        let geometry=kit.merged(surface);
        if(surface!=='glass')geometry=filterFaces(geometry,n=>surface==='ink'?n.dot(VIEW)<0:n.dot(VIEW)>0);
        if(surface==='matte')lampAt(geometry,kit.room,false);
        if(surface==='matte'||surface==='ink')group.add(makeMesh(geometry,materials,surface,`${name}:${surface}`,false));
        else shared.set(surface,[...(shared.get(surface)??[]),geometry]);
      }
      casters.push(...kit.casters);
      kit.clear();
    }
    for(const [surface,parts] of shared){
      group.add(makeMesh(mergeGeometries(parts)!,materials,surface,`room:${surface}`,false));
      parts.forEach(p=>p.dispose());
    }
    // three.js draws back faces into the shadow map, so only faces turned away from the light are needed.
    const caster=new THREE.Mesh(filterFaces(mergeGeometries(casters)!,n=>n.dot(SUN)<0),materials.matte);
    casters.forEach(g=>g.dispose());
    caster.name='room:caster';caster.castShadow=true;
    // Drawn in the shadow pass alone.
    noRange(caster);
    caster.onBeforeShadow=()=>{caster.geometry.setDrawRange(0,Infinity);};
    caster.onAfterShadow=()=>noRange(caster);
    group.add(caster);
    return group;
  }
}

function makeMesh(geometry:THREE.BufferGeometry,materials:Materials,surface:Surface,name:string,castShadow:boolean){
  const mesh=new THREE.Mesh(geometry,materials[surface]);
  mesh.name=name;mesh.castShadow=castShadow;mesh.receiveShadow=surface==='matte';
  mesh.renderOrder=surface==='shadow'?1:surface==='light'||surface==='gloss'?2:surface==='glass'?3:0;
  return mesh;
}
