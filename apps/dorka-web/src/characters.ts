import sora from './assets/sora.png';
// The same character catalog as the desktop workroom; embedded by Vite.
const images = import.meta.glob<string>('../../cowork-desktop/assets/characters/*/idle-0.png', {eager:true,query:'?url',import:'default'});
export function characterImage(id:string){
 return images[`../../cowork-desktop/assets/characters/${id}/idle-0.png`]??sora;
}
