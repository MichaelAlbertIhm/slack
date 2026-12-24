// Entry of the separate 3D bundle. Import it dynamically, so that chat loads without three.js.
import {characterImage} from '../characters';
import {AssetLibrary,Stage} from './engine/index.ts';
import type {ActorSpec,Placement,Portrait} from './engine/index.ts';
import type {ClipManifest} from './engine/contract.ts';
import {seats} from './seats.ts';

const models=import.meta.glob<string>('../../../cowork-desktop/assets/characters3d/*.glb',{eager:true,query:'?url',import:'default'});
const manifests=import.meta.glob<ClipManifest>('../../../cowork-desktop/assets/characters3d/clips.json',{eager:true,import:'default'});
const byName=Object.fromEntries(Object.entries(models).map(([file,url])=>[file.split('/').at(-1)!.replace('.glb',''),url]));
const {clips,...characters}=byName;

function portrait(character:string):Portrait{
  // The four featured faces share one 2x2 sheet; the fragment names the tile.
  const [url,tile]=characterImage(character).split('#gal-');
  // Inset a little, because the hair of a neighbour crosses the tile border.
  return tile===undefined?{url}:{url,x:Number(tile)%2/2+0.012,y:Math.floor(Number(tile)/2)/2+0.012,size:0.476};
}
export function openStage(canvas:HTMLCanvasElement,options:{onSelect:(id:string)=>void;reducedMotion:boolean}){
  const library=new AssetLibrary({characters,clips,manifest:Object.values(manifests)[0]});
  let places=new Map<string,Placement>();
  const stage=new Stage({canvas,library,portrait,...options,locate:id=>places.get(id)!});
  return {
    sync(cast:readonly ActorSpec[]){places=seats(cast.map(a=>a.id),canvas.clientWidth/Math.max(1,canvas.clientHeight));stage.sync(cast);},
    label:stage.label.bind(stage),
    setReducedMotion:stage.setReducedMotion.bind(stage),
    dispose(){stage.dispose();library.dispose();}
  };
}
export type OpenStage=ReturnType<typeof openStage>;
