import atlas from '../../cowork-desktop/assets/gal-portraits.png';
import {featured} from './placement';
// The same character catalog as the desktop workroom; embedded by Vite.
const images = import.meta.glob<string>('../../cowork-desktop/assets/characters/*/idle-0.png', {eager:true,query:'?url',import:'default'});
export function characterImage(id:string){
 const index=featured.findIndex(key=>key===id);
 if(index!==-1)return atlas+'#gal-'+index;
 return images[`../../cowork-desktop/assets/characters/${id}/idle-0.png`]??atlas+'#gal-0';
}
