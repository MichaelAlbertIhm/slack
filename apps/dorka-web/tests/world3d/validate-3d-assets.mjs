// Checks GLB files against docs/CHARACTER-3D-CONTRACT.md. Reads the raw glTF, so it needs no browser.
// Usage: node tests/world3d/validate-3d-assets.mjs [folder or .glb ...]
import {readFile,readdir,stat} from 'node:fs/promises';
import path from 'node:path';
import {LIMITS,SKELETON,SPRING_PREFIX,requiredClips} from '../../src/world3d/engine/contract.ts';

export function parse(data){
  if(data.readUInt32LE(0)!==0x46546c67||data.readUInt32LE(4)!==2)throw new Error('not a glTF 2.0 binary');
  const length=data.readUInt32LE(12);
  return JSON.parse(data.toString('utf8',20,20+length));
}
/** `manifest` is clips.json, `names` the clips in clips.glb. */
/** `own` clips belong to one character and only need the entries they replace. */
export function checkManifest(manifest,names,own=false){
  const problems=[],entries=manifest.clips??{};
  if(manifest.version!==1)problems.push('version must be 1');
  if(!own)for(const name of requiredClips)if(!entries[name])problems.push(`missing entry ${name}`);
  for(const [name,info] of Object.entries(entries)){
    if(!names.includes(name))problems.push(`${name} has no clip`);
    if(typeof info.loop!=='boolean')problems.push(`${name} must say whether it loops`);
    for(const key of ['enter','exit']){
      if(info[key]===undefined)continue;
      if(!info.loop)problems.push(`${name} is a one-shot and cannot have an ${key} clip`);
      // A character's own file may lean on the shared one for these.
      if(own&&!entries[info[key]])continue;
      if(entries[info[key]]?.loop!==false)problems.push(`${key} of ${name} must name a one-shot`);
    }
  }
  return problems;
}
export function check(gltf,{clips=false,own=false,bytes=0}={}){
  const problems=[],nodes=gltf.nodes??[],parents=new Map();
  nodes.forEach((node,i)=>node.children?.forEach(child=>parents.set(child,i)));
  const find=name=>nodes.findIndex(node=>node.name===name);
  // Exporters may write a matrix instead of separate parts. Column-major, so 12 to 14 is the translation.
  const place=node=>node.translation??node.matrix?.slice(12,15)??[0,0,0];
  const near=(value,rest)=>!value||value.every((v,i)=>Math.abs(v-rest[i])<1e-3);
  for(const [name,parent] of SKELETON){
    const i=find(name);
    if(i<0){problems.push(`missing joint ${name}`);continue;}
    if(parent&&nodes[parents.get(i)]?.name!==parent)problems.push(`${name} must be a child of ${parent}`);
  }
  nodes.forEach(node=>{
    if(!SKELETON.has(node.name)&&!node.name?.startsWith(SPRING_PREFIX))return;
    if(!near(node.matrix?.filter((_,i)=>i%4<3&&i<12),[1,0,0,0,1,0,0,0,1])||!near(node.rotation?.map((v,i)=>i===3?Math.abs(v):v),[0,0,0,1]))problems.push(`${node.name} must have an identity rest rotation`);
    if(!near(node.scale,[1,1,1]))problems.push(`${node.name} must have unit scale`);
  });
  for(const extension of gltf.extensionsRequired??[])problems.push(`required extension ${extension} is not supported`);
  if(gltf.images?.length)problems.push('embedded textures are blocked by the page CSP');
  for(const animation of gltf.animations??[])for(const {target} of animation.channels){
    const name=nodes[target.node]?.name;
    if(!SKELETON.has(name))problems.push(`clip ${animation.name} moves ${name}`);
    else if(target.path!=='rotation'&&!(target.path==='translation'&&name==='hips'))problems.push(`clip ${animation.name} has a ${target.path} track on ${name}`);
  }
  if(clips){
    const names=(gltf.animations??[]).map(a=>a.name);
    if(!own)for(const name of requiredClips)if(!names.includes(name))problems.push(`missing clip ${name}`);
    if(bytes>LIMITS.clipBytes)problems.push(`${bytes} bytes, limit ${LIMITS.clipBytes}`);
    return [...new Set(problems)];
  }
  const world=i=>{let at=[0,0,0];for(let n=i;n!==undefined;n=parents.get(n))at=at.map((v,k)=>v*(nodes[n].scale?.[k]??1)+place(nodes[n])[k]);return at;};
  let triangles=0,top=-Infinity,bottom=Infinity;
  nodes.forEach((node,i)=>{
    if(node.mesh===undefined)return;
    for(const p of gltf.meshes[node.mesh].primitives){
      const position=gltf.accessors[p.attributes.POSITION];
      triangles+=(p.indices===undefined?position.count:gltf.accessors[p.indices].count)/3;
      if(p.attributes.JOINTS_1!==undefined)problems.push('more than 4 influences per vertex');
      if(node.name?.startsWith('prop_'))continue;
      // Skinned vertices are in model space. The position of a skinned node is ignored.
      const y=node.skin===undefined?world(i)[1]:0;
      top=Math.max(top,y+position.max[1]);bottom=Math.min(bottom,y+position.min[1]);
    }
  });
  const joints=Math.max(0,...(gltf.skins??[]).map(s=>s.joints.length)),materials=gltf.materials?.length??0;
  if(!gltf.skins?.length)problems.push('no skinned mesh');
  if(triangles>LIMITS.triangles)problems.push(`${triangles} triangles, limit ${LIMITS.triangles}`);
  if(materials>LIMITS.materials)problems.push(`${materials} materials, limit ${LIMITS.materials}`);
  if(joints>LIMITS.bones)problems.push(`${joints} bones, limit ${LIMITS.bones}`);
  if(bytes>LIMITS.bytes)problems.push(`${bytes} bytes, limit ${LIMITS.bytes}`);
  if(top<LIMITS.minHeight||top>LIMITS.maxHeight)problems.push(`${top.toFixed(2)} m tall, expected ${LIMITS.minHeight} to ${LIMITS.maxHeight}`);
  if(Math.abs(bottom)>0.05)problems.push(`lowest point is at ${bottom.toFixed(2)} m, expected the floor`);
  return [...new Set(problems)];
}

if(import.meta.main){
  const targets=process.argv.slice(2);
  if(!targets.length)targets.push(path.resolve(import.meta.dirname,'../../../cowork-desktop/assets/characters3d'));
  const files=[];
  for(const target of targets)
    if((await stat(target)).isDirectory())files.push(...(await readdir(target,{recursive:true})).filter(f=>f.endsWith('.glb')).map(f=>path.join(target,f)));
    else files.push(target);
  let failed=!files.length;
  if(failed)console.error('No GLB files found');
  for(const file of files){
    const data=await readFile(file);
    const folder=path.basename(path.dirname(file)),own=folder==='clips'||folder==='pastimes';
    let problems;
    try{
      const clips=own||path.basename(file)==='clips.glb',gltf=parse(data);
      problems=check(gltf,{clips,own,bytes:data.length});
      if(clips){
        const manifest=JSON.parse(await readFile(file.replace(/glb$/,'json'),'utf8'));
        problems.push(...checkManifest(manifest,(gltf.animations??[]).map(a=>a.name),own).map(problem=>`${path.basename(file,'.glb')}.json: ${problem}`));
      }
    }
    catch(error){problems=[error.message];}
    failed||=problems.length>0;
    console.log(`${problems.length?'FAIL':'ok  '} ${own?folder+'/':''}${path.basename(file)}${problems.map(p=>'\n       '+p).join('')}`);
  }
  process.exitCode=failed?1:0;
}
