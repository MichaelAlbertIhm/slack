import {Mesh} from 'three';
import type {AnimationClip,Group,Material} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import type {ClipSet} from './animator.ts';
import {CHAIR_CLIPS,clipInfo} from './contract.ts';
import type {ClipManifest} from './contract.ts';
import {readSmall} from './lod.ts';
import {fitClip,readRig} from './rig.ts';
import type {Chair,Rig} from './rig.ts';
import {weighSprings} from './springs.ts';
import {stylize} from './toon.ts';

type OwnClips=Record<string,{clips:string;manifest:ClipManifest}>;
/** `own` holds clips made on one character's joints. They replace the shared clips of the same name. `pastimes` are more of
 *  them that nobody needs at once: they come after all the characters, and until then the shared ones play. */
export type AssetSources={characters:Record<string,string>;clips?:string;manifest?:ClipManifest;
  own?:OwnClips;pastimes?:OwnClips};
type Template={scene:Group;rig:Rig;clips:ClipSet;height:number;materials:Material[]};
export type CharacterModel={scene:Group;clips:ClipSet;height:number};

async function bytes(url:string):Promise<ArrayBuffer>{
  if(url.startsWith('data:')){
    // The offline review embeds assets, and its CSP may not allow fetch on data URLs.
    const text=atob(url.slice(url.indexOf(',')+1));
    return Uint8Array.from(text,c=>c.charCodeAt(0)).buffer;
  }
  const response=await fetch(url);
  if(!response.ok)throw new Error(`3D asset ${response.status}: ${url}`);
  return response.arrayBuffer();
}

/** Loads each character once and hands out independent copies that share geometry and materials. */
export class AssetLibrary {
  private readonly sources:AssetSources;
  private readonly loader=new GLTFLoader();
  private readonly templates=new Map<string,Promise<Template|null>>();
  private shared:Promise<{rig:Rig;clips:AnimationClip[]}|null>|undefined;
  private pastimes:Promise<void>=Promise.resolve();
  private disposed=false;
  constructor(sources:AssetSources){this.sources=sources;}

  /** Null when there is no usable 3D model. The reason is logged and the caller shows the 2D portrait. */
  async character(id:string):Promise<CharacterModel|null>{
    let template=this.templates.get(id);
    if(!template){
      template=this.load(id).catch(error=>{
        console.warn(`3D character "${id}" is not available.`,error);
        return null;
      });
      this.templates.set(id,template);
      this.pastimes=this.pastimes.then(()=>this.addPastimes(id));
    }
    const loaded=await template;
    return loaded&&{scene:clone(loaded.scene) as Group,clips:loaded.clips,height:loaded.height};
  }
  /** One file at a time, once every character that was asked for is there. Copies share the clips, so all of them get these. */
  private async addPastimes(id:string){
    for(let count=-1;count!==this.templates.size;){count=this.templates.size;await Promise.all(this.templates.values());}
    const template=await this.templates.get(id);
    if(!template||this.disposed)return;
    this.addOwn(template.clips,template.rig,await this.ownClips(this.sources.pastimes,id));
  }
  /** These already know the body and the furniture, so they are used as they are. */
  private addOwn(clips:ClipSet,rig:Rig,own:{clips:AnimationClip[];manifest:ClipManifest}|null){
    for(const clip of own?.clips??[])
      clips.set(clip.name,{clip:fitClip(clip,rig,rig),info:{...clipInfo(this.sources.manifest,clip.name),...own!.manifest.clips[clip.name]}});
  }
  dispose(){
    this.disposed=true;
    for(const template of this.templates.values())void template.then(loaded=>{
      loaded?.scene.traverse(node=>{if(node instanceof Mesh)node.geometry.dispose();});
      loaded?.materials.forEach(material=>material.dispose());
    });
    this.templates.clear();
  }

  private async load(id:string):Promise<Template|null>{
    const url=Object.hasOwn(this.sources.characters,id)?this.sources.characters[id]:undefined;
    if(!url)return null;
    const [gltf,shared,own]=await Promise.all([bytes(url).then(data=>this.loader.parseAsync(data,'')),this.sharedClips(),this.ownClips(this.sources.own,id)]);
    await readSmall(gltf.scene,accessor=>gltf.parser.getDependency('accessor',accessor));
    const rig=readRig(gltf.scene);
    weighSprings(gltf.scene);
    const clips:ClipSet=new Map();
    const {manifest}=this.sources,suffix='_'+id,chairs=new Map<string,Chair>();
    for(const name of CHAIR_CLIPS){
      const {enter,exit}=clipInfo(manifest,name);
      chairs.set(name,'on');
      if(enter)chairs.set(enter,'down');
      if(exit)chairs.set(exit,'off');
    }
    // A signature version such as walk_pip takes the place of walk, for Pip only.
    for(const clip of [...shared?.clips??[]].sort((a,b)=>+a.name.endsWith(suffix)-+b.name.endsWith(suffix))){
      const name=clip.name.endsWith(suffix)?clip.name.slice(0,-suffix.length):clip.name;
      clips.set(name,{clip:fitClip(clip,shared!.rig,rig,chairs.get(name)),info:{...clipInfo(manifest,name),...manifest?.clips[clip.name]}});
    }
    this.addOwn(clips,rig,own);
    for(const clip of gltf.animations)clips.set(clip.name,{clip:fitClip(clip,rig,rig),info:clipInfo(manifest,clip.name)});
    if(!clips.has('idle'))throw new Error('No idle clip');
    return {scene:gltf.scene,rig,clips,height:rig.height,materials:stylize(gltf.scene,gltf.asset.extras)};
  }
  private async ownClips(own:OwnClips|undefined,id:string){
    if(!own||!Object.hasOwn(own,id))return null;
    try{return {clips:(await this.loader.parseAsync(await bytes(own[id].clips),'')).animations,manifest:own[id].manifest};}
    catch(error){console.warn(`Clips of "${id}" are not available.`,error);return null;}
  }
  private sharedClips(){
    const url=this.sources.clips;
    this.shared??=url?bytes(url).then(data=>this.loader.parseAsync(data,''))
      .then(gltf=>({rig:readRig(gltf.scene),clips:gltf.animations}))
      .catch(error=>{console.warn('Shared 3D clips are not available.',error);return null;}):Promise.resolve(null);
    return this.shared;
  }
}
