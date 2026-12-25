import {BufferAttribute} from 'three';
import type {BufferGeometry,InterleavedBufferAttribute,Mesh,Object3D} from 'three';

/** Edge of the cells that shadows merge, in model units. The shadow map is not finer than this. */
const CELL=0.045;
type Range={start:number;count:number};
/** One number for a place on a grid of `cell`. Good for 32,767 cells either way. */
export function gridKey(position:BufferAttribute|InterleavedBufferAttribute,i:number,cell:number){
  const at=(v:number)=>Math.round(v/cell)+0x8000;
  return (at(position.getX(i))*0x10000+at(position.getY(i)))*0x10000+at(position.getZ(i));
}
const coarse=new WeakMap<BufferGeometry,Range>(),far=new WeakMap<BufferGeometry,{near:Range;far:Range}>();

/**
 * Appends a coarse copy of the triangles to the index: vertices that share a cell collapse into one
 * of them. Both copies use the same vertices, so skinning and morphs keep working, and choosing one
 * is only a change of draw range.
 */
export function addCoarse(geometry:BufferGeometry){
  if(coarse.has(geometry))return;
  const position=geometry.getAttribute('position'),{count}=position;
  const index=geometry.index?.array??Uint32Array.from({length:count},(_,i)=>i);
  const cells=new Map<number,number>(),merged=new Uint32Array(count),corners:number[]=[],seen=new Set<number>();
  for(let i=0;i<count;i++){
    const key=gridKey(position,i,CELL),first=cells.get(key);
    if(first===undefined)cells.set(key,i);
    merged[i]=first??i;
  }
  for(let i=0;i<index.length;i+=3){
    const a=merged[index[i]],b=merged[index[i+1]],c=merged[index[i+2]];
    if(a===b||b===c||c===a)continue;
    // Exact for up to 131,072 vertices, five times what a model may have.
    const low=Math.min(a,b,c),high=Math.max(a,b,c),key=(low*0x20000+(a+b+c-low-high))*0x20000+high;
    if(seen.has(key))continue;
    seen.add(key);
    corners.push(a,b,c);
  }
  // A model may bring its own version for small sizes. Unlike the merged cells it looks right on screen.
  const own=(geometry.userData.small as BufferAttribute|undefined)?.array??[];
  const all=new (count>65535?Uint32Array:Uint16Array)(index.length+corners.length+own.length);
  all.set(index);all.set(corners,index.length);all.set(own,index.length+corners.length);
  geometry.setIndex(new BufferAttribute(all,1));
  geometry.setDrawRange(0,index.length);
  coarse.set(geometry,{start:index.length,count:corners.length});
  if(own.length)far.set(geometry,{near:geometry.drawRange,far:{start:index.length+corners.length,count:own.length}});
}
/** Reads the index lists for small sizes that primitives name in `extras.coarse`. */
export async function readSmall(scene:Object3D,read:(accessor:number)=>Promise<unknown>){
  const jobs:Promise<void>[]=[];
  scene.traverse(node=>{
    const {geometry}=node as Mesh,accessor=geometry?.userData.coarse;
    if(typeof accessor==='number')jobs.push(read(accessor).then(index=>{geometry.userData.small=index;}));
  });
  await Promise.all(jobs);
}
/** Switches a mesh, and all that share its geometry, between its full and its small version. */
export function showFar({geometry}:Mesh,small:boolean){
  const ranges=far.get(geometry);
  if(ranges)geometry.drawRange=small?ranges.far:ranges.near;
}
/** Lets a mesh cast its shadow with the coarse copy. */
export function castCoarse(mesh:Mesh){
  const {geometry}=mesh,range=coarse.get(geometry);
  if(!range?.count)return;
  let full=geometry.drawRange;
  mesh.onBeforeShadow=()=>{full=geometry.drawRange;geometry.drawRange=range;};
  mesh.onAfterShadow=()=>{geometry.drawRange=full;};
}
