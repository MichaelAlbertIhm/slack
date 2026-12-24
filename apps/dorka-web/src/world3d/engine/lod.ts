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
  const position=geometry.getAttribute('position');
  const index=geometry.index?Array.from(geometry.index.array):Array.from({length:position.count},(_,i)=>i);
  const cells=new Map<number,number>(),merged:number[]=[],corners:number[]=[],seen=new Set<string>();
  for(let i=0;i<position.count;i++){
    const key=gridKey(position,i,CELL);
    if(!cells.has(key))cells.set(key,i);
    merged.push(cells.get(key)!);
  }
  for(let i=0;i<index.length;i+=3){
    const a=merged[index[i]],b=merged[index[i+1]],c=merged[index[i+2]];
    if(a===b||b===c||c===a)continue;
    const low=Math.min(a,b,c),high=Math.max(a,b,c),key=`${low},${a+b+c-low-high},${high}`;
    if(seen.has(key))continue;
    seen.add(key);
    corners.push(a,b,c);
  }
  // A model may bring its own version for small sizes. Unlike the merged cells it looks right on screen.
  const small=geometry.userData.small as BufferAttribute|undefined,own=small?Array.from(small.array):[];
  const all=index.concat(corners,own);
  geometry.setIndex(new BufferAttribute(position.count>65535?new Uint32Array(all):new Uint16Array(all),1));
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
