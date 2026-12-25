import atlas from '../../cowork-desktop/assets/gal-portraits.png';
import {featured} from './placement';
// The same character catalog as the desktop workroom; embedded by Vite.
const images = import.meta.glob<string>('../../cowork-desktop/assets/characters/*/idle-0.png', {eager:true,query:'?url',import:'default'});
// sora-px and the like keep their pixel art in the folder without the ending.
const spriteImage=(id:string):string|undefined=>images[`../../cowork-desktop/assets/characters/${id.replace(/-px$/,'')}/idle-0.png`];
export function characterImage(id:string){
 const index=featured.findIndex(key=>key===id);
 if(index!==-1)return atlas+'#gal-'+index;
 return spriteImage(id)??atlas+'#gal-0';
}
