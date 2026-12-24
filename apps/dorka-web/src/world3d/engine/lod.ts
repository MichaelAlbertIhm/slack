import {BufferAttribute} from 'three';
import type {BufferGeometry,Mesh} from 'three';

/** Edge of the cells that shadows merge, in model units. The shadow map is not finer than this. */
const CELL=0.045;
type Range={start:number;count:number};
const coarse=new WeakMap<BufferGeometry,Range>();

/**
 * Appends a coarse copy of the triangles to the index: vertices that share a cell collapse into one
 * of them. Both copies use the same vertices, so skinning and morphs keep working, and choosing one
 * is only a change of draw range.
 */
export function addCoarse(geometry:BufferGeometry){
  if(coarse.has(geometry))return;
  const position=geometry.getAttribute('position');
  const index=geometry.index?Array.from(geometry.index.array):Array.from({length:position.count},(_,i)=>i);
  const cells=new Map<string,number>(),merged:number[]=[],kept=new Map<string,number[]>();
  for(let i=0;i<position.count;i++){
    const key=[position.getX(i),position.getY(i),position.getZ(i)].map(v=>Math.round(v/CELL)).join();
    if(!cells.has(key))cells.set(key,i);
    merged.push(cells.get(key)!);
  }
  for(let i=0;i<index.length;i+=3){
    const corners=[merged[index[i]],merged[index[i+1]],merged[index[i+2]]];
    if(new Set(corners).size===3)kept.set([...corners].sort((a,b)=>a-b).join(),corners);
  }
  const all=[...index,...[...kept.values()].flat()];
  geometry.setIndex(new BufferAttribute(position.count>65535?new Uint32Array(all):new Uint16Array(all),1));
  geometry.setDrawRange(0,index.length);
  coarse.set(geometry,{start:index.length,count:all.length-index.length});
}
/** Lets a mesh cast its shadow with the coarse copy. */
export function castCoarse(mesh:Mesh){
  const {geometry}=mesh,range=coarse.get(geometry),full=geometry.drawRange;
  if(!range?.count)return;
  mesh.onBeforeShadow=()=>{geometry.drawRange=range;};
  mesh.onAfterShadow=()=>{geometry.drawRange=full;};
}
