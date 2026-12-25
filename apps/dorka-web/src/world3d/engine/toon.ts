import {AlwaysStencilFunc,BackSide,BufferAttribute,Color,DoubleSide,Mesh,MeshBasicMaterial,MeshDepthMaterial,MeshStandardMaterial,MeshToonMaterial,NotEqualStencilFunc,ReplaceStencilOp,SkinnedMesh} from 'three';
import {addCoarse,castCoarse,gridKey} from './lod.ts';
import type {BufferGeometry,Material,Object3D} from 'three';

const FLAT='flat_',NO_LINE='_noline',INK_NODE='ink',EDGE_NODE='ink-edge';

/**
 * Cel shading in two tones, with shade tints measured on the painted cast. The lit tone is the artist's colour, whatever the room lights do;
 * the shade tone is derived from it. Only the direction and shadow map of the first
 * directional light are used. Material names choose the variant, see the contract.
 */
type Surface={shade:string;saturate:number;edge:[number,number];cast:number;shine:number;rim:number};
const SURFACES:[prefix:string,surface:Surface][]=[
  // Faces ignore cast shadows: a fringe would leave the whole face dark.
  ['face_',{shade:'#efc6ae',saturate:1.08,edge:[0.16,0.24],cast:0,shine:0,rim:0}],
  ['skin_',{shade:'#e4b49c',saturate:1.08,edge:[0.38,0.43],cast:0.5,shine:0,rim:0}],
  ['hair_',{shade:'#c0adb0',saturate:1.08,edge:[0.42,0.46],cast:0.6,shine:0.35,rim:0.08}],
  ['fur_',{shade:'#d8bfa8',saturate:1.08,edge:[0.36,0.43],cast:0,shine:0,rim:0}],
  ['',{shade:'#bfa59f',saturate:1.08,edge:[0.4,0.44],cast:0.4,shine:0,rim:0.06}]
];
/**
 * The drawing style a model asks for in `asset.extras`: `ink` is the line colour, `shade` a tint for the
 * shade of every coloured surface, `white` the shade of white ones, and `gloss` paints the hair highlight
 * as a white patch of that strength.
 */
export type Look={ink?:string;shade?:string;white?:string;gloss?:number};
const cel=/* glsl */`
  vec3 celLight=directionalLights[0].direction;
  float celFacing=dot(normal,celLight)*0.5+0.5;
  float celLit=smoothstep(CEL_EDGE.x,CEL_EDGE.y,celFacing);
  #if CEL_CAST > 0
    celLit*=1.0-float(CEL_CAST)*0.01*(1.0-smoothstep(0.25,0.75,getShadowMask()));
  #endif
  vec3 celBase=diffuseColor.rgb;
  float celGrey=dot(celBase,vec3(0.2126,0.7152,0.0722));
  vec3 celShade=max(vec3(0.0),mix(vec3(celGrey),celBase,CEL_SATURATE))
    *mix(celTint,celWhite,smoothstep(0.65,0.9,min(celBase.r,min(celBase.g,celBase.b))/max(0.001,max(celBase.r,max(celBase.g,celBase.b)))));
  vec3 celView=normalize(vViewPosition);
  // A light edge on the lit upper side lifts the figure off the floor.
  float celRim=smoothstep(0.62,0.72,1.0-max(0.0,dot(normal,celView)))*smoothstep(0.1,0.5,normal.y);
  // Hair shine is a band across the crown that stays put while the camera or head moves a little.
  float celBand=CEL_SHINE*smoothstep(0.955,0.975,dot(normal,normalize(celLight+celView*1.2)));
  vec3 outgoingLight=mix(celShade,celBase,celLit)+(celBase*0.7+0.06)*(celRim*CEL_RIM+celBand*celLit);
  outgoingLight=mix(outgoingLight,vec3(1.0),CEL_GLOSS*smoothstep(0.972,0.978,dot(normal,normalize(celLight+celView*1.2))));
`;
function shade(material:MeshToonMaterial,surface:Surface,look:Look){
  const {edge,cast,saturate,rim}=surface,gloss=surface.shine?look.gloss??0:0,shine=gloss?0:surface.shine;
  const tint={value:new Color(look.shade??surface.shade)},white={value:look.white?new Color(look.white):tint.value};
  // Defines are part of three's program key, so each surface kind gets its own program.
  material.defines={...material.defines,CEL_EDGE:`vec2(${edge.map(v=>v.toFixed(3)).join()})`,CEL_CAST:Math.round(cast*100),
    CEL_SATURATE:saturate.toFixed(3),CEL_SHINE:shine.toFixed(3),CEL_RIM:rim.toFixed(3),CEL_GLOSS:gloss.toFixed(3)};
  material.onBeforeCompile=shader=>{
    shader.uniforms.celTint=tint;shader.uniforms.celWhite=white;
    const from=shader.fragmentShader.indexOf('#include <lights_toon_fragment>'),to=shader.fragmentShader.indexOf('#include <opaque_fragment>');
    shader.fragmentShader=(shader.fragmentShader.slice(0,from)+cel+shader.fragmentShader.slice(to))
      .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\nuniform vec3 celTint;uniform vec3 celWhite;');
  };
}

/**
 * Thickness of the lines in model units, shared by all actors. The stage keeps them visible at every zoom.
 * `inner` separates the parts of a figure; `edge` is the heavy line around the whole of it.
 */
export const inkWidth={inner:{value:0.012},edge:{value:0.022}};
/** Line colour of a model without `extras.ink` in its asset block. */
const INK='#3a2018';
/** Inner lines keep a trace of the colour they enclose. The edge is plain ink, as in the painted cast. */
function inkFor(source:Material&{color?:Color},tone:Color,edge:boolean){
  const ink=new MeshBasicMaterial({color:source.color??tone,vertexColors:source.vertexColors,side:BackSide,toneMapped:false});
  ink.onBeforeCompile=shader=>{
    shader.uniforms.inkWidth=edge?inkWidth.edge:inkWidth.inner;
    shader.uniforms.inkColor={value:tone};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute vec3 inkNormal;\nuniform float inkWidth;')
      // Before skinning, so the shell follows the pose.
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed += inkNormal * inkWidth;')
      // Metres towards the camera: the line under a shoe would otherwise be inside the floor.
      .replace('#include <project_vertex>','#include <project_vertex>\ngl_Position = projectionMatrix * (mvPosition + vec4(0.0,0.0,INK_LIFT,0.0));');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 inkColor;')
      .replace('#include <opaque_fragment>',`outgoingLight=mix(inkColor,outgoingLight*outgoingLight*0.35,INK_TRACE);\n#include <opaque_fragment>`);
  };
  ink.defines={INK_TRACE:edge?'0.0':'0.35',INK_LIFT:edge?'0.12':'0.0'};
  return ink;
}
/** Marks the pixels of a character, so that its edge is drawn around the figure and never across it. */
function stamp(material:Material,mark:number,around=false){
  material.stencilWrite=true;
  material.stencilRef=mark;
  material.stencilFunc=around?NotEqualStencilFunc:AlwaysStencilFunc;
  if(around)material.stencilWriteMask=0;else material.stencilZPass=ReplaceStencilOp;
}

/** Averages normals over vertices in one place. Without this the shell splits open at hard edges. */
export function addInkNormals(geometry:BufferGeometry){
  if(geometry.hasAttribute('inkNormal'))return;
  if(!geometry.hasAttribute('normal'))geometry.computeVertexNormals();
  const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  const sums=new Map<number,[number,number,number]>(),keys:number[]=[];
  for(let i=0;i<position.count;i++){
    const key=gridKey(position,i,1e-4);
    const sum=sums.get(key)??[0,0,0];
    sum[0]+=normal.getX(i);sum[1]+=normal.getY(i);sum[2]+=normal.getZ(i);
    sums.set(key,sum);keys.push(key);
  }
  const smooth=new Float32Array(position.count*3);
  keys.forEach((key,i)=>{
    const [x,y,z]=sums.get(key)!,length=Math.hypot(x,y,z)||1;
    smooth.set([x/length,y/length,z/length],i*3);
  });
  geometry.setAttribute('inkNormal',new BufferAttribute(smooth,3));
}

function convert(material:Material,look:Look):Material{
  const source=material as MeshStandardMaterial;
  const options={name:material.name,color:source.color??new Color('#ffffff'),vertexColors:material.vertexColors,
    side:material.side,transparent:material.transparent,opacity:material.opacity};
  if(material.name.startsWith(FLAT))return new MeshBasicMaterial({...options,toneMapped:false});
  // Open shapes such as hoods would let light through if only their backs cast a shadow.
  const toon=new MeshToonMaterial({...options,toneMapped:false,shadowSide:DoubleSide});
  shade(toon,SURFACES.find(([prefix])=>material.name.startsWith(prefix))![1],look);
  return toon;
}
const inks=new WeakMap<Material,{inner:Material;edge:Material}>();
let marks=0;
/**
 * What makes three.js pick another shader for the same material. It compares only with the last
 * mesh drawn, so a material shared by unlike meshes would search for its shader again on every draw.
 */
const kindOf=(mesh:Mesh)=>`${mesh instanceof SkinnedMesh}/${mesh.geometry.morphAttributes.position?.length??0}`;
const depths=new Map<string,MeshDepthMaterial>();
function depthFor(kind:string){
  let depth=depths.get(kind);
  if(!depth){depth=new MeshDepthMaterial();depths.set(kind,depth);}
  return depth;
}
/** Once per loaded character: swaps PBR materials for the toon look and prepares outline normals. */
export function stylize(root:Object3D,look:Look={}){
  const tone=new Color(look.ink??INK),mark=marks++%255+1;
  const converted=new Map<string,Material>(),sources=new Set<Material>();
  const swap=(material:Material,kind:string)=>{
    const key=material.uuid+kind;
    let next=converted.get(key);
    if(!next){
      next=convert(material,look);
      stamp(next,mark);
      if(!material.name.startsWith(FLAT)&&!material.name.endsWith(NO_LINE)){
        const lines={inner:inkFor(next as MeshToonMaterial,tone,false),edge:inkFor(next as MeshToonMaterial,tone,true)};
        stamp(lines.edge,mark,true);
        inks.set(next,lines);
      }
      converted.set(key,next);
      sources.add(material);
    }
    return next;
  };
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    const kind=kindOf(node);
    node.material=Array.isArray(node.material)?node.material.map(m=>swap(m,kind)):swap(node.material,kind);
    node.customDepthMaterial=depthFor(kind);
    node.castShadow=node.receiveShadow=true;
    // The stage culls whole actors; bind-pose bounds of single meshes are wrong in motion.
    node.frustumCulled=false;
    addInkNormals(node.geometry);
    addCoarse(node.geometry);
  });
  sources.forEach(material=>material.dispose());
  return [...converted.values()].flatMap(material=>[material,...Object.values(inks.get(material)??{})]);
}
/** At a small size the edge alone reads better, and saves drawing the figure a third time. */
export const isInner=(node:Object3D)=>node.name===INK_NODE;
/** Once per actor: adds inverted shells that share geometry, skeleton and morph weights with their mesh. */
export function outline(root:Object3D){
  const meshes:Mesh[]=[];
  root.traverse(node=>{if(node instanceof Mesh)meshes.push(node);});
  for(const mesh of meshes){
    castCoarse(mesh);
    const lines=inks.get([mesh.material].flat()[0]);
    if(!lines)continue;
    for(const [ink,name] of [[lines.inner,INK_NODE],[lines.edge,EDGE_NODE]] as const){
      const shell=mesh instanceof SkinnedMesh?new SkinnedMesh(mesh.geometry,ink):new Mesh(mesh.geometry,ink);
      if(shell instanceof SkinnedMesh)shell.bind((mesh as SkinnedMesh).skeleton,(mesh as SkinnedMesh).bindMatrix);
      shell.morphTargetInfluences=mesh.morphTargetInfluences;
      shell.morphTargetDictionary=mesh.morphTargetDictionary;
      shell.name=name;
      // After every figure has left its mark.
      if(name===EDGE_NODE)shell.renderOrder=1;
      shell.frustumCulled=false;
      // A child of its mesh, so hiding a prop hides its outline too.
      mesh.add(shell);
    }
  }
}
