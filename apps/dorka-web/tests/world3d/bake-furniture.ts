// Draws every furniture piece on its own for the catalogue of the Windows app.
// `node tests/world3d/bake-furniture.mjs` opens this page and writes the files. Not in any build.
import * as THREE from 'three';
import {pieces} from '../../src/world3d/furniture/index.ts';
import {Kit} from '../../src/world3d/room/kit.ts';
import {glossMaterial,glowMaterial,poolMaterial,roomUniforms,screenMaterial,solidMaterials} from '../../src/world3d/room/materials.ts';
import {roomTheme} from '../../src/world3d/room/palette.ts';

const CELL=160,COLUMNS=8;
const uniforms=roomUniforms(6);uniforms.uActivity.value.fill(.5);
const materials={...solidMaterials(uniforms,6),glow:glowMaterial(uniforms,6),screen:screenMaterial(uniforms,6),
  light:poolMaterial(uniforms,6,'light'),gloss:glossMaterial(uniforms,6),shadow:poolMaterial(uniforms,6,'shadow')};
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.toneMapping=THREE.NeutralToneMapping;renderer.setSize(CELL*2,CELL*2,false);renderer.setClearColor(0,0);
const scene=new THREE.Scene(),key=new THREE.DirectionalLight(0xfff1dc,2.5);
key.position.set(-16,38,20);scene.add(key,new THREE.HemisphereLight(0xbcd4ff,0x3a3550,1.35));
const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,60);
camera.position.set(20,20,20);camera.lookAt(0,0,0);

/** One sheet per kind, with its pieces in the order of the list. */
function sheet(kind:string){
  const own=pieces.filter(p=>p.kind===kind),canvas=document.createElement('canvas'),context=canvas.getContext('2d')!;
  canvas.width=COLUMNS*CELL;canvas.height=Math.ceil(own.length/COLUMNS)*CELL;
  context.imageSmoothingQuality='high';
  own.forEach((piece,i)=>{
    const kit=new Kit(0);kit.inked=true;
    piece.build(kit,roomTheme.development);
    const group=kit.build(materials,piece.id),[w,h,d]=piece.size,back=piece.mount==='stand'||piece.mount==='hang';
    group.position.set(0,-h/2,back?-d/2:0);scene.add(group);
    const reach=Math.max((w+d)*.36,(w+d)*.21+h*.42)*1.12;
    Object.assign(camera,{left:-reach,right:reach,top:reach,bottom:-reach});camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    context.drawImage(renderer.domElement,i%COLUMNS*CELL,Math.floor(i/COLUMNS)*CELL,CELL,CELL);
    scene.remove(group);group.traverse(n=>{if(n instanceof THREE.Mesh)n.geometry.dispose();});
  });
  return canvas.toDataURL('image/png');
}
const kinds=[...new Map(pieces.map(p=>[p.kind,p.kindName]))].map(([id,name])=>({id,name}));
const catalog={cell:CELL,columns:COLUMNS,kinds,pieces:pieces.map(({id,name,kind,size})=>({id,name,kind,size}))};
Object.assign(window,{bake:{sheet,catalog}});
