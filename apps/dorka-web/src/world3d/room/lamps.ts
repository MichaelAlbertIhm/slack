import * as THREE from 'three';
import {roomCenter,roomRects} from './map.ts';
import {roomTheme} from './palette.ts';

// Each room has one soft lamp high above the workers. It never moves, so its light is stored per vertex:
// a phone then shades every pixel with one real light instead of seven.
const HEIGHT=9,REACH=17,DECAY=1.6;
const lamps=roomRects.map(({id})=>({at:new THREE.Vector3(roomCenter(id).x,HEIGHT,roomCenter(id).z),color:new THREE.Color(roomTheme[id].light)}));

/** Light arriving per unit of lamp intensity, with the falloff three.js gives a point light. */
function shine(lamp:THREE.Vector3,at:THREE.Vector3,normal:THREE.Vector3){
  const to=lamp.clone().sub(at),distance=to.length(),facing=to.divideScalar(distance).dot(normal);
  if(facing<=0||distance>=REACH)return 0;
  return facing*distance**-DECAY*(1-(distance/REACH)**4)**2/Math.PI;
}

/** Adds the `lamp` attribute. The deck collects light from every room; a moving part gets an even amount. */
export function lampAt(geometry:THREE.BufferGeometry,room:number,moving:boolean){
  const position=geometry.getAttribute('position'),normals=geometry.getAttribute('normal'),values=new Float32Array(position.count*3);
  const at=new THREE.Vector3(),normal=new THREE.Vector3(),used=room<0?lamps:[lamps[room]];
  for(let i=0;i<position.count;i++){
    at.fromBufferAttribute(position,i);normal.fromBufferAttribute(normals,i);
    for(const lamp of used){
      const light=moving?(room<0?0:.6*(HEIGHT-1)**-DECAY/Math.PI):shine(lamp.at,at,normal);
      values[i*3]+=lamp.color.r*light;values[i*3+1]+=lamp.color.g*light;values[i*3+2]+=lamp.color.b*light;
    }
  }
  geometry.setAttribute('lamp',new THREE.BufferAttribute(values,3));
}
