import * as THREE from 'three';
import {lampAt} from './lamps.ts';
import {Baker,boxShape,shapeOf,tubeShape,ballShape,type Attribute,type Shape} from './shapes.ts';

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

const flat=['position','uv2d','room','color'] as const;
/** What each surface's shader reads, and so what gets stored for it. */
const attributes:Record<Surface,readonly Attribute[]>={matte:['position','normal','room','color'],glass:['position','normal','color'],
  glow:['position','room','color'],ink:['position','color'],light:flat,shadow:flat,screen:[...flat,'screen'],gloss:[...flat,'screen']};
const plane=(width:number,height:number)=>shapeOf(new THREE.PlaneGeometry(width,height));
const kinds:ScreenKind[]=['code','chart','radar','blueprint','space','game','line','plan'];

/**
 * Collects simple shapes and bakes them into one mesh per surface.
 * Whole rooms stay at a handful of draw calls because colour is a vertex attribute.
 */
export class Kit{
  private readonly parts=new Map<Surface,Baker>();
  private readonly casters=new Baker(['position']);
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

  /** Darkens what follows. Rugs lie in the brightest light of a room, where cream would turn white. */
  fade=1;
  private push(shape:Shape,hex:number,at:Vec3,{surface:wanted='matte',rotate=[0,0,0],outline=true}:Options,screen?:number[]){
    // Metal is a darker matte: one material fewer, and nothing here reflects anything.
    const surface:Surface=wanted==='metal'?'matte':wanted;
    if(this.inked&&outline&&surface==='matte')this.shell(shape,hex,at,rotate);
    const place=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotate)).setPosition(...at).premultiply(this.frame);
    const tint=new THREE.Color(hex).multiplyScalar(wanted==='metal'?.72:this.fade);
    // Floors and markings catch shadows and throw none.
    const caster=surface==='matte'&&shape.caster();
    if(caster)this.casters.add(caster,place,tint,this.room,undefined,.08);
    let baker=this.parts.get(surface);
    if(!baker)this.parts.set(surface,baker=new Baker(attributes[surface]));
    baker.add(shape,place,tint,this.room,screen);
    return this;
  }

  private shell(shape:Shape,hex:number,at:Vec3,rotate:Vec3){
    const [x,y,z]=shape.size;
    // Paper-thin and tiny parts would turn into dark blobs.
    if(Math.min(x,y,z)<.045||Math.max(x,y,z)<.24)return;
    // A dark shade of the part's own colour, so characters keep the strongest lines.
    const tone=new THREE.Color(hex);
    tone.setRGB(tone.r*tone.r*.35,tone.g*tone.g*.35,tone.b*tone.b*.35);
    this.push(shape.grown(INK),tone.getHex(),at,{surface:'ink',rotate});
  }

  /** Box resting on `y`: positions are the centre of its base. */
  box(size:Vec3,at:Vec3,hex:number,options:Options={}){
    // Rounding small parts costs triangles that nobody can see.
    const round=Math.max(...size)<.45?0:Math.min(options.round??.05,Math.min(...size)*.45);
    return this.push(boxShape(size,round>.012?round:0),hex,[at[0],at[1]+size[1]/2,at[2]],options);
  }
  /** Upright cylinder or cone resting on `y`. */
  tube(top:number,bottom:number,height:number,at:Vec3,hex:number,options:Options&{sides?:number}={}){
    return this.push(tubeShape(top,bottom,height,options.sides??(Math.max(top,bottom)<.12?10:20)),hex,[at[0],at[1]+height/2,at[2]],options);
  }
  ball(radius:number,at:Vec3,hex:number,options:Options&{squash?:number;detail?:number}={}){
    return this.push(ballShape(radius,options.detail??(radius<.2?1:2),options.squash??1),hex,at,options);
  }
  gem(radius:number,at:Vec3,hex:number,options:Options={}){
    return this.push(shapeOf(new THREE.OctahedronGeometry(radius)),hex,at,options);
  }
  ring(radius:number,thickness:number,at:Vec3,hex:number,options:Options&{sides?:number}={}){
    return this.push(shapeOf(new THREE.TorusGeometry(radius,thickness,6,options.sides??30)),hex,at,{rotate:[Math.PI/2,0,0],...options});
  }
  /** Lit display facing +Z before rotation. `at` is its centre. */
  screen(width:number,height:number,at:Vec3,hex:number,kind:ScreenKind,rotate:Vec3=[0,0,0]){
    return this.push(plane(width,height),hex,at,{surface:'screen',rotate},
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
    return this.push(shapeOf(geometry),hex,at,{rotate:[0,turn,0],outline:false});
  }
  /** Flat floor marking that workers walk over. */
  decal(width:number,depth:number,x:number,z:number,hex:number,level=0,surface:Surface='matte'){
    return this.push(plane(width,depth),hex,[x,.006+level*.003,z],{surface,rotate:[-Math.PI/2,0,0]});
  }
  /** Flat compass point from the origin toward +X. */
  blade(length:number,width:number,hex:number,level=0){
    const shape=new THREE.Shape([new THREE.Vector2(.12,0),new THREE.Vector2(length*.5,-width/2),new THREE.Vector2(length,0),new THREE.Vector2(length*.5,width/2)]);
    return this.push(shapeOf(new THREE.ShapeGeometry(shape)),hex,[0,.006+level*.003,0],{rotate:[-Math.PI/2,0,0]});
  }
  disc(inner:number,outer:number,x:number,z:number,hex:number,level=0,surface:Surface='matte',sides=56){
    return this.push(shapeOf(new THREE.RingGeometry(inner,outer,sides,1)),hex,[x,.006+level*.003,z],{surface,rotate:[-Math.PI/2,0,0]});
  }
  /** Light falling down a wall: an additive quad in front of it, brightest along its middle. */
  wash(width:number,height:number,at:Vec3,hex:number){
    return this.push(plane(width,height),hex,at,{surface:'light'});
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
    return this.push(shapeOf(geometry),hex,[0,.026,from+reach/2],{surface:'gloss',rotate:[-Math.PI/2,0,0]},[line/reach,length,reach,0]);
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
    return this.push(plane(width,depth),hex,[x,surface==='light'?.034:.03,z],{surface,rotate:[-Math.PI/2,0,0]});
  }

  /** One mesh per surface, for things that move. */
  build(materials:Materials,name:string){
    const group=new THREE.Group();
    group.name=name;
    for(const [surface,baker] of this.parts){
      const geometry=baker.geometry();
      if(surface==='matte')lampAt(geometry,this.room,true);
      group.add(makeMesh(geometry,materials,surface,`${name}:${surface}`,surface==='matte'));
    }
    this.clear();
    return group;
  }
  private clear(){this.parts.clear();this.casters.clear();}

  /**
   * Bakes things that never move. Hidden faces are dropped, and one mesh of simple stand-ins throws every shadow.
   * Solid parts stay one mesh per kit, so a view of one room skips the others; the small remaining surfaces are shared.
   */
  static assemble(kits:readonly (readonly [string,Kit])[],materials:Materials){
    const group=new THREE.Group(),shared=new Map<Surface,Baker>(),casters=new Baker(['position']);
    for(const [name,kit] of kits){
      for(const [surface,baker] of kit.parts){
        // Ink shells show their inner side, so there the faces turned away are the visible ones.
        const seen=surface==='glass'?undefined:surface==='ink'?VIEW.clone().negate():VIEW;
        if(surface==='matte'||surface==='ink'){
          const geometry=baker.geometry(seen);
          if(surface==='matte')lampAt(geometry,kit.room,false);
          group.add(makeMesh(geometry,materials,surface,`${name}:${surface}`,false));
          continue;
        }
        let all=shared.get(surface);
        if(!all)shared.set(surface,all=new Baker(attributes[surface]));
        all.append(baker,seen);
      }
      // three.js draws back faces into the shadow map, so only faces turned away from the light are needed.
      casters.append(kit.casters,SUN.clone().negate());
      kit.clear();
    }
    for(const [surface,baker] of shared)group.add(makeMesh(baker.geometry(),materials,surface,`room:${surface}`,false));
    const caster=new THREE.Mesh(casters.geometry(),materials.matte);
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
