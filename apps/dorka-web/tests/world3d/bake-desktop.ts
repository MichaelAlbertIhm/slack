// Renders the 3D workroom once for the Windows app, which has no GPU access of its own.
// `node tests/world3d/bake-desktop.mjs` opens this page and writes the files. Not in any build.
import * as THREE from 'three';
import {createWorkroom,officeMap} from '../../src/world3d/room/index.ts';

const query=new URLSearchParams(location.search),number=(key:string)=>Number(query.get(key));
// View-plane rectangle in metres. The script passes it on to world.json for the app.
const left=number('left'),right=number('right'),bottom=number('bottom'),top=number('top'),ppm=number('ppm');
const near=number('near'),far=number('far');
const width=Math.round((right-left)*ppm),height=Math.round((top-bottom)*ppm);
const SPACE=0x0a1226;

const room=createWorkroom({reducedMotion:true});
for(const {id} of officeMap.rooms)room.setRoomActivity(id,.7);
room.update(0);
// Things that travel would stand frozen in the picture.
room.group.getObjectByName('life')?.removeFromParent();
const scene=new THREE.Scene();
scene.add(room.group);
const camera=new THREE.OrthographicCamera(left,right,top,bottom,1,220);
camera.position.set(1,1,1).normalize().multiplyScalar(90);
camera.lookAt(0,0,0);

const meshes:THREE.Mesh[]=[];
scene.traverse(node=>{if(node instanceof THREE.Mesh)meshes.push(node);});
const surface=(mesh:THREE.Mesh)=>mesh.name.split(':')[1];
const backdrop=meshes.find(mesh=>mesh.name==='backdrop')!;
// Glass and light pools never hide a worker.
const solid=(mesh:THREE.Mesh)=>['matte','metal','glow','screen'].includes(surface(mesh));

function draw(w:number,h:number,antialias:boolean,color:number,prepare:(renderer:THREE.WebGLRenderer)=>void){
  const renderer=new THREE.WebGLRenderer({antialias,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);renderer.setSize(w,h,false);
  renderer.setClearColor(color,1);
  prepare(renderer);
  renderer.render(scene,camera);
  const gl=renderer.getContext(),pixels=new Uint8Array(w*h*4);
  if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw new Error('The browser reduced the canvas size');
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  renderer.dispose();renderer.forceContextLoss();
  return pixels;
}
function png(w:number,h:number,pixels:Uint8Array){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const context=canvas.getContext('2d')!,image=context.createImageData(w,h);
  for(let y=0;y<h;y++)image.data.set(pixels.subarray((h-1-y)*w*4,(h-y)*w*4),y*w*4);
  context.putImageData(image,0,0);
  return canvas.toDataURL('image/png');
}
function override(material:THREE.Material){
  const saved=meshes.map(mesh=>[mesh.material,mesh.visible] as const);
  for(const mesh of meshes){mesh.visible=solid(mesh);mesh.material=material;}
  return ()=>meshes.forEach((mesh,i)=>{[mesh.material,mesh.visible]=saved[i];});
}

function deck(){
  backdrop.visible=false;
  const color=draw(width,height,true,SPACE,renderer=>{
    renderer.toneMapping=THREE.NeutralToneMapping;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  });
  const restore=override(new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}));
  const mask=draw(width,height,true,0,()=>{});
  restore();
  for(let i=0;i<color.length;i+=4)color[i+3]=mask[i];
  return png(width,height,color);
}
/** Distance toward the viewer, 16 bits in red and green. 0 is empty space. */
function depth(){
  const w=width/2,h=height/2;
  const restore=override(new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{range:{value:new THREE.Vector2(far,near)}},
    vertexShader:'varying float toward;void main(){vec4 p=modelMatrix*vec4(position,1.);toward=dot(p.xyz,vec3(.57735027));gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:`varying float toward;uniform vec2 range;void main(){
      float v=floor(clamp((toward-range.x)/(range.y-range.x),0.,1.)*65534.+1.5);
      gl_FragColor=vec4(floor(v/256.)/255.,mod(v,256.)/255.,0.,1.);}`}));
  const pixels=draw(w,h,false,0,()=>{});
  restore();
  return png(w,h,pixels);
}
function space(){
  for(const mesh of meshes)mesh.visible=mesh===backdrop;
  return png(1920,1200,draw(1920,1200,false,SPACE,renderer=>{renderer.toneMapping=THREE.NeutralToneMapping;}));
}
Object.assign(window,{bake:{deck,depth,space}});
