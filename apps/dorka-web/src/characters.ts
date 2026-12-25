import atlas from '../../cowork-desktop/assets/gal-portraits.png';
import {featured} from './placement';
// The same character catalog as the desktop workroom; embedded by Vite.
const images = import.meta.glob<string>('../../cowork-desktop/assets/characters/*/idle-0.png', {eager:true,query:'?url',import:'default'});
/** The pixel art that the 3D models follow. */
export const spriteImage=(id:string):string|undefined=>images[`../../cowork-desktop/assets/characters/${id}/idle-0.png`];
export function characterImage(id:string){
 const index=featured.findIndex(key=>key===id);
 if(index!==-1)return atlas+'#gal-'+index;
 return spriteImage(id)??atlas+'#gal-0';
}
