import {BackSide,BufferAttribute,Color,DataTexture,Mesh,MeshBasicMaterial,MeshStandardMaterial,MeshToonMaterial,NearestFilter,RedFormat,SkinnedMesh} from 'three';
import type {BufferGeometry,Material,Object3D} from 'three';

const INK='#17141d';
const FLAT='flat_',NO_LINE='_noline',INK_NODE='ink';

// Three flat bands of light, like the painted 2D cast.
const ramp=new DataTexture(new Uint8Array([105,175,255,255]),4,1,RedFormat);
ramp.minFilter=ramp.magFilter=NearestFilter;
ramp.needsUpdate=true;

/** Outline thickness in model units, shared by all actors. The stage keeps it visible at every zoom. */
export const inkWidth={value:0.012};
const ink=new MeshBasicMaterial({color:INK,side:BackSide});
ink.onBeforeCompile=shader=>{
  shader.uniforms.inkWidth=inkWidth;
  shader.vertexShader=shader.vertexShader
    .replace('#include <common>','#include <common>\nattribute vec3 inkNormal;\nuniform float inkWidth;')
    // Before skinning, so the shell follows the pose.
    .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed += inkNormal * inkWidth;');
};

/** Averages normals over vertices in one place. Without this the shell splits open at hard edges. */
export function addInkNormals(geometry:BufferGeometry){
  if(geometry.hasAttribute('inkNormal'))return;
  if(!geometry.hasAttribute('normal'))geometry.computeVertexNormals();
  const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  const sums=new Map<string,[number,number,number]>(),keys:string[]=[];
  for(let i=0;i<position.count;i++){
    const key=[position.getX(i),position.getY(i),position.getZ(i)].map(v=>Math.round(v*1e4)).join();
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

function convert(material:Material):Material{
  const source=material as MeshStandardMaterial;
  const options={name:material.name,color:source.color??new Color('#ffffff'),vertexColors:material.vertexColors,
    side:material.side,transparent:material.transparent,opacity:material.opacity};
  return material.name.startsWith(FLAT)?new MeshBasicMaterial({...options,toneMapped:false}):new MeshToonMaterial({...options,gradientMap:ramp});
}
/** Once per loaded character: swaps PBR materials for the toon look and prepares outline normals. */
export function stylize(root:Object3D){
  const converted=new Map<Material,Material>();
  const swap=(material:Material)=>{
    let next=converted.get(material);
    if(!next){next=convert(material);converted.set(material,next);material.dispose();}
    return next;
  };
  root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    node.material=Array.isArray(node.material)?node.material.map(swap):swap(node.material);
    node.castShadow=node.receiveShadow=true;
    // The stage culls whole actors; bind-pose bounds of single meshes are wrong in motion.
    node.frustumCulled=false;
    addInkNormals(node.geometry);
  });
  return [...converted.values()];
}
/** Once per actor: adds an inverted shell that shares geometry, skeleton and morph weights with its mesh. */
export function outline(root:Object3D){
  const meshes:Mesh[]=[];
  root.traverse(node=>{if(node instanceof Mesh)meshes.push(node);});
  for(const mesh of meshes){
    const name=(Array.isArray(mesh.material)?mesh.material[0]:mesh.material).name;
    if(name.startsWith(FLAT)||name.endsWith(NO_LINE))continue;
    const shell=mesh instanceof SkinnedMesh?new SkinnedMesh(mesh.geometry,ink):new Mesh(mesh.geometry,ink);
    if(shell instanceof SkinnedMesh)shell.bind((mesh as SkinnedMesh).skeleton,(mesh as SkinnedMesh).bindMatrix);
    shell.morphTargetInfluences=mesh.morphTargetInfluences;
    shell.morphTargetDictionary=mesh.morphTargetDictionary;
    shell.name=INK_NODE;
    shell.frustumCulled=false;
    // A child of its mesh, so hiding a prop hides its outline too.
    mesh.add(shell);
  }
}
