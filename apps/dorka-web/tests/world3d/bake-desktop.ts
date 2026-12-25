// Renders the 3D workroom once for the Windows app, which has no GPU access of its own.
// `node tests/world3d/bake-desktop.mjs` opens this page and writes the files. Not in any build.
import * as THREE from 'three';
import {createWorkroom,officeMap} from '../../src/world3d/room/index.ts';
import {DESK_EDGE,DESK_TOP} from '../../src/world3d/room/furniture.ts';
import {details} from '../../src/world3d/room/details.ts';
import {CELL,cellToWorld,gridToWorld,roomRects,seats,worldToCell,type RoomId} from '../../src/world3d/room/map.ts';
import {roomTheme} from '../../src/world3d/room/palette.ts';

const query=new URLSearchParams(location.search),number=(key:string)=>Number(query.get(key));
// View-plane rectangle in metres. The script passes it on to world.json for the app.
const left=number('left'),right=number('right'),bottom=number('bottom'),top=number('top'),ppm=number('ppm');
const near=number('near'),far=number('far');
const width=Math.round((right-left)*ppm),height=Math.round((top-bottom)*ppm);
const SPACE=0x0a1226;

/** Leaves out the pulses along the guide lights, which the app draws itself. */
function steady(group:THREE.Group){
  const {material}=group.getObjectByName('room:glow') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>,pulse='.62+1.1*run';
  if(!material.vertexShader.includes(pulse))throw new Error('The guide lights have changed');
  material.vertexShader=material.vertexShader.replace(pulse,'.8');
}
const room=createWorkroom({reducedMotion:true,hour:12,furnishing:1});
for(const {id} of officeMap.rooms)room.setRoomActivity(id,.7);
steady(room.group);
room.update(0);
// What moves would stand frozen in the picture. The app draws it live from `moving.json`.
const life=room.group.getObjectByName('life')!,machines=room.group.getObjectByName('machines')!;
const rally=room.group.getObjectByName('rally')!;
for(const node of [life,machines,rally])node.removeFromParent();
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
const SHADE=4;
/**
 * What the light of another hour does to the deck picture, as a colour and an opacity to lay
 * over it. The light changes softly, so a quarter of the resolution is enough.
 */
function shade(hour:number){
  const day=scene.children[0],other=createWorkroom({reducedMotion:true,hour});
  for(const {id} of officeMap.rooms)other.setRoomActivity(id,.7);
  steady(other.group);
  other.update(0);
  for(const name of ['life','machines','rally','backdrop'])other.group.getObjectByName(name)!.removeFromParent();
  for(const mesh of meshes)mesh.visible=mesh!==backdrop;
  const shot=()=>draw(width,height,true,SPACE,renderer=>{
    renderer.toneMapping=THREE.NeutralToneMapping;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  });
  const bright=shot();
  scene.remove(day);scene.add(other.group);
  const dark=shot();
  scene.remove(other.group);scene.add(day);other.dispose();
  const restore=override(new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}));
  const mask=draw(width,height,true,0,()=>{});
  restore();
  const w=width/SHADE,h=height/SHADE,out=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const from=[0,0,0],to=[0,0,0];let cover=0;
    for(let v=0;v<SHADE;v++)for(let u=0;u<SHADE;u++){
      const at=((y*SHADE+v)*width+x*SHADE+u)*4,share=mask[at]/255;
      cover+=share;
      for(let n=0;n<3;n++){from[n]+=bright[at+n]*share;to[n]+=dark[at+n]*share;}
    }
    if(!cover)continue;
    const pairs=from.map((v,n)=>[v/cover,to[n]/cover]);
    // The least opacity that can reach the other colour in every channel.
    const alpha=Math.max(.004,...pairs.map(([a,b])=>b<a?1-b/Math.max(a,1):(b-a)/Math.max(255-a,1)));
    pairs.forEach(([a,b],n)=>{out[(y*w+x)*4+n]=Math.min(255,Math.max(0,Math.round((b-a*(1-alpha))/alpha)));});
    out[(y*w+x)*4+3]=Math.round(alpha*cover/SHADE**2*255);
  }
  return png(w,h,out);
}
/** The room with its lights in the alarm colour: only what differs from the deck picture, cut out. The app fades it in. */
function alarm(id:string){
  const index=roomRects.findIndex(r=>r.id===id),level=(scene.getObjectByName('room:glow') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>).material.uniforms.uAlarm.value as number[];
  for(const mesh of meshes)mesh.visible=mesh!==backdrop;
  const lit=(value:number)=>{level[index]=value;return draw(width,height,true,SPACE,renderer=>{
    renderer.toneMapping=THREE.NeutralToneMapping;
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  });};
  const red=lit(1),calm=lit(0);
  let [l,t,r,b]=[width,height,0,0];
  for(let i=0;i<red.length;i+=4){
    const change=Math.max(...[0,1,2].map(n=>Math.abs(red[i+n]-calm[i+n])));
    red[i+3]=Math.min(255,Math.max(0,change-2)*40);
    if(!red[i+3]){red[i]=red[i+1]=red[i+2]=0;continue;}
    const x=i/4%width,y=height-1-Math.floor(i/4/width);
    l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
  }
  const w=r-l,h=b-t,cut=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++){const from=((height-b+y)*width+l)*4;cut.set(red.subarray(from,from+w*4),y*w*4);}
  return {left:l/ppm,top:t/ppm,width:w/ppm,height:h/ppm,picture:png(w,h,cut)};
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
function space(night=0,dusk=0){
  const {uniforms}=backdrop.material as THREE.ShaderMaterial;
  uniforms.uNight.value=night;uniforms.uDusk.value=dusk;
  for(const mesh of meshes)mesh.visible=mesh===backdrop;
  return png(1920,1200,draw(1920,1200,false,SPACE,renderer=>{renderer.toneMapping=THREE.NeutralToneMapping;}));
}
const roomAt=(cell:readonly number[])=>roomRects.find(({rect:[l,t,r,b]})=>cell[0]>=l&&cell[0]<=r&&cell[1]>=t&&cell[1]<=b)!.id;
const round=(v:number,digits=3)=>Number(v.toFixed(digits));
/** Vertices as x, y, z, normal x, y, z and colour, each distinct one once. */
function shape(mesh:THREE.Mesh){
  const geometry=mesh.geometry,position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),color=geometry.getAttribute('color');
  const known=new Map<string,number>(),vertices:number[]=[],triangles:number[]=[];
  for(let i=0;i<position.count;i++){
    const vertex=[position.getX(i),position.getY(i),position.getZ(i)].map(v=>round(v));
    vertex.push(...(normal?[normal.getX(i),normal.getY(i),normal.getZ(i)]:[0,1,0]).map(v=>round(v,2)));
    vertex.push(new THREE.Color(color.getX(i),color.getY(i),color.getZ(i)).getHex());
    const key=vertex.join();
    if(!known.has(key)){known.set(key,known.size);vertices.push(...vertex);}
    triangles.push(known.get(key)!);
  }
  return {surface:surface(mesh),vertices,triangles};
}
/** Where the ball is during one loop of the game, with the height of its shadow or 0 beside the table. */
function flight(){
  const live=createWorkroom({hour:12,furnishing:1}),[ball,under]=live.group.getObjectByName('rally')!.children;
  const place=(share:number|null)=>{live.setRally(share);return [...ball.position.toArray(),under.visible?under.position.y+.02:0].map(v=>round(v));};
  const path=Array.from({length:BALL_STEPS},(_,i)=>place(i/BALL_STEPS)),rest=place(null);
  live.dispose();
  return {path,rest};
}
const BALL_STEPS=480;
/** The order of `details()`. The app knows the motion of each by its name. */
const DETAILS=['card','sheet','hand','strand','earth','fireflies-0','fireflies-1'];
/** Machines, the robot, the shuttles, lights and screens, as JSON. */
function moving(){
  const parts:object[]=[],numbers=new Map<THREE.Object3D,number>();
  const add=(node:THREE.Object3D,room:string,frame?:THREE.Object3D)=>{
    const parent=numbers.get(node.parent!);
    numbers.set(node,parts.length);
    const shapes=node.children.filter(child=>child instanceof THREE.Mesh&&['matte','metal','glow','ink'].includes(surface(child)));
    parts.push({name:node.name.replace(/-\d+-/,'-'),room,parent,at:(frame?node.position.clone().applyAxisAngle(new THREE.Vector3(0,1,0),frame.rotation.y).add(frame.position):node.position).toArray().map(v=>round(v)),
      turn:frame&&round(frame.rotation.y),shapes:shapes.map(mesh=>shape(mesh as THREE.Mesh))});
    for(const child of node.children)if(child instanceof THREE.Group)add(child,room);
  };
  const small=details();
  if(small.length!==DETAILS.length)throw new Error('Name every part of details.ts here and give it its motion in moving.rs');
  let found=0;
  for(const node of machines.children){
    if(node.name.startsWith('detail-')){const {room}=small[found];node.name=DETAILS[found++];add(node,room??'');}
    // The parts of a machine or station stand in a frame that has its place and heading.
    else for(const part of node.children){const cell=worldToCell(node.position)!;add(part,roomAt([cell%officeMap.columns,Math.floor(cell/officeMap.columns)]),node);}
  }
  for(const node of life.children)if(node instanceof THREE.Group)add(node,'');
  const ball=rally.children[0];
  ball.name='ball';
  add(ball,'lounge');
  const at=(v:THREE.Vector3)=>v.toArray().map(p=>round(p));
  const lights=officeMap.doors.map(cell=>{
    const place=[cell%officeMap.columns,Math.floor(cell/officeMap.columns)],{x,z}=gridToWorld(place[0],place[1]),half=CELL/2-.025;
    return {at:[x,.04,z].map(p=>round(p)),across:[half,0,0],along:[0,0,half],color:roomTheme[roomAt(place) as RoomId].glow,round:false,spot:[round(x),round(z)]};
  });
  for(const {room,cell,heading} of seats.filter(s=>s.room!=='lounge')){
    const {x,z}=cellToWorld(cell),turn=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z).applyAxisAngle(new THREE.Vector3(0,1,0),heading);
    lights.push({at:at(turn(0,DESK_TOP+.05,DESK_EDGE+.42).add(new THREE.Vector3(x,0,z))),across:at(turn(.95,0,0)),along:at(turn(0,0,.4)),
      color:roomTheme[room as RoomId].glow,round:true,spot:[round(x),round(z)]});
  }
  const screens:object[]=[];
  for(const mesh of meshes.filter(mesh=>surface(mesh)==='screen')){
    const {position,uv2d,screen,color}=mesh.geometry.attributes;
    for(let i=0;i<position.count;i+=6){
      const [kind,seed,aspect]=[screen.getX(i),screen.getY(i),screen.getZ(i)];
      // Windows stay as they are in the picture.
      if(kind===4)continue;
      const corner=(u:number,v:number)=>{
        for(let n=i;n<i+6;n++)if(uv2d.getX(n)===u&&uv2d.getY(n)===v)return new THREE.Vector3().fromBufferAttribute(position,n).toArray().map(p=>round(p));
        throw new Error('A screen is not a plane');
      };
      screens.push({room:mesh.name.split(':')[0],kind,seed:round(seed),aspect:round(aspect),
        color:new THREE.Color(color.getX(i),color.getY(i),color.getZ(i)).getHex(),corners:[corner(-1,1),corner(1,1),corner(-1,-1)]});
    }
  }
  return JSON.stringify({parts,lights,screens,rally:flight()})+'\n';
}
Object.assign(window,{bake:{deck,depth,space,'space-night':()=>space(1),'space-dusk':()=>space(.5,1),'shade-night':()=>shade(0),'shade-dusk':()=>shade(18.2),moving,alarm,rooms:roomRects.map(r=>r.id)}});
