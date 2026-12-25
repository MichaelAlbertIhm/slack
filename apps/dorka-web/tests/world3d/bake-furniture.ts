// Draws every furniture piece on its own for the catalogue of the Windows app.
// `node tests/world3d/bake-furniture.mjs` opens this page and writes the files. Not in any build.
import * as THREE from 'three';
import {pieces,type Piece} from '../../src/world3d/furniture/index.ts';
import {festive} from '../../src/world3d/furniture/festive.ts';
import {greenery} from '../../src/world3d/furniture/greenery.ts';
import {kitchen} from '../../src/world3d/furniture/kitchen.ts';
import {lighting} from '../../src/world3d/furniture/lighting.ts';
import {machines} from '../../src/world3d/furniture/machines.ts';
import {play} from '../../src/world3d/furniture/play.ts';
import {rugs} from '../../src/world3d/furniture/rugs.ts';
import {seating} from '../../src/world3d/furniture/seating.ts';
import {sideboards} from '../../src/world3d/furniture/sideboard.ts';
import {storage} from '../../src/world3d/furniture/storage.ts';
import {tables} from '../../src/world3d/furniture/tables.ts';
import {tabletop} from '../../src/world3d/furniture/tabletop.ts';
import {wall} from '../../src/world3d/furniture/wall.ts';
import {Kit} from '../../src/world3d/room/kit.ts';
import {glossMaterial,glowMaterial,poolMaterial,roomUniforms,screenMaterial,solidMaterials} from '../../src/world3d/room/materials.ts';
import {roomTheme} from '../../src/world3d/room/palette.ts';

const CELL=160,COLUMNS=8;
/** Headings of the catalogue. Every kind must be in one of these lists. */
const groups:[name:string,lists:(readonly Piece[])[]][]=[['수납',[storage,sideboards]],['의자 · 소파',[seating]],['책상 · 탁자',[tables]],
  ['주방',[kitchen]],['조명',[lighting]],['식물',[greenery]],['벽 장식',[wall]],['소품',[tabletop]],['러그',[rugs]],
  ['기계',[machines]],['놀이',[play]],['계절 장식',[festive]]];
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
const kinds:{id:string;name:string;group:string}[]=[];
for(const [group,lists] of groups)for(const {kind,kindName} of lists.flat())
  if(!kinds.some(k=>k.id===kind))kinds.push({id:kind,name:kindName,group});
const lost=pieces.find(p=>!kinds.some(k=>k.id===p.kind));
if(lost)throw new Error(`Add the list of ${lost.id} to the groups`);
const catalog={cell:CELL,columns:COLUMNS,kinds,pieces:pieces.map(({id,name,kind,design,size})=>({id,name,kind,design,size}))};
Object.assign(window,{bake:{sheet,catalog}});
