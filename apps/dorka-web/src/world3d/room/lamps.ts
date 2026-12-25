import * as THREE from 'three';
import {roomCenter,roomRects} from './map.ts';
import {roomTheme} from './palette.ts';

// Each room has one soft lamp high above the workers. It never moves, so its light is stored per vertex:
// a phone then shades every pixel with one real light instead of seven.
const HEIGHT=9,REACH=17,DECAY=1.6;
const lamps=roomRects.map(({id})=>({at:new THREE.Vector3(roomCenter(id).x,HEIGHT,roomCenter(id).z),color:new THREE.Color(roomTheme[id].light)}));

/** Light arriving per unit of lamp intensity, with the falloff three.js gives a point light. */
function shine(lamp:THREE.Vector3,x:number,y:number,z:number,nx:number,ny:number,nz:number){
  const dx=lamp.x-x,dy=lamp.y-y,dz=lamp.z-z,facing=dx*nx+dy*ny+dz*nz,square=dx*dx+dy*dy+dz*dz;
  if(facing<=0||square>=REACH*REACH)return 0;
  const distance=Math.sqrt(square),edge=1-(square/(REACH*REACH))**2;
  return facing/distance*distance**-DECAY*edge*edge/Math.PI;
}

/** Adds the `lamp` attribute. The deck collects light from every room; a moving part gets an even amount. */
export function lampAt(geometry:THREE.BufferGeometry,room:number,moving:boolean){
  const p=geometry.getAttribute('position').array,n=geometry.getAttribute('normal').array,values=new Float32Array(p.length);
  const used=room<0?lamps:[lamps[room]],even=room<0?0:.6*(HEIGHT-1)**-DECAY/Math.PI;
  for(let i=0;i<p.length;i+=3)for(const {at,color} of used){
    const light=moving?even:shine(at,p[i],p[i+1],p[i+2],n[i],n[i+1],n[i+2]);
    values[i]+=color.r*light;values[i+1]+=color.g*light;values[i+2]+=color.b*light;
  }
  geometry.setAttribute('lamp',new THREE.BufferAttribute(values,3));
}
