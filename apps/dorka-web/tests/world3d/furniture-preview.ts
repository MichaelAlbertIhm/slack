// Manual check of the furniture list. Run `npm run dev` and open /tests/world3d/furniture-preview.html,
// with ?kind=sofa,lamp or ?from=0&count=80 to see a part of it. Not in any build.
import * as THREE from 'three';
import {pieces} from '../../src/world3d/furniture/index.ts';
import {Kit} from '../../src/world3d/room/kit.ts';
import {glossMaterial,glowMaterial,poolMaterial,roomUniforms,screenMaterial,solidMaterials} from '../../src/world3d/room/materials.ts';
import {roomTheme} from '../../src/world3d/room/palette.ts';

const query=new URLSearchParams(location.search),kinds=query.get('kind')?.split(','),from=Number(query.get('from')??0),SIZE=180;
const shown=pieces.filter(p=>!kinds||kinds.includes(p.kind)).slice(from,from+Number(query.get('count')??120));
const uniforms=roomUniforms(6);uniforms.uActivity.value.fill(.5);
const materials={...solidMaterials(uniforms,6),glow:glowMaterial(uniforms,6),screen:screenMaterial(uniforms,6),
  light:poolMaterial(uniforms,6,'light'),gloss:glossMaterial(uniforms,6),shadow:poolMaterial(uniforms,6,'shadow')};
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.toneMapping=THREE.NeutralToneMapping;renderer.setSize(SIZE,SIZE);
const scene=new THREE.Scene(),key=new THREE.DirectionalLight(0xfff1dc,2.5);
scene.background=new THREE.Color(roomTheme.development.floor);
key.position.set(-16,38,20);scene.add(key,new THREE.HemisphereLight(0xbcd4ff,0x3a3550,1.35));
const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,60);
for(const piece of shown){
  const kit=new Kit(0);kit.inked=true;
  piece.build(kit,roomTheme.development);
  const group=kit.build(materials,piece.id),[w,h,d]=piece.size,back=piece.mount==='stand'||piece.mount==='hang';
  group.position.set(0,-h/2,back?-d/2:0);scene.add(group);
  const reach=Math.max((w+d)*.36,(w+d)*.21+h*.42)*1.12;
  Object.assign(camera,{left:-reach,right:reach,top:reach,bottom:-reach});camera.updateProjectionMatrix();
  camera.position.set(20,20,20);camera.lookAt(0,0,0);
  renderer.render(scene,camera);
  const picture=document.createElement('canvas'),label=document.createElement('figcaption'),figure=document.createElement('figure');
  picture.width=picture.height=SIZE;picture.getContext('2d')!.drawImage(renderer.domElement,0,0);
  label.textContent=`${piece.name} · ${piece.id}`;figure.append(picture,label);document.querySelector('main')!.append(figure);
  scene.remove(group);group.traverse(n=>{if(n instanceof THREE.Mesh)n.geometry.dispose();});
}
document.title='ready';
