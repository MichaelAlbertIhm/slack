import {characterImage} from './characters';
import {faces,featured,type Face} from './placement';
import './face-gallery.css';
const rest=(Object.keys(faces) as Face[]).filter(id=>!featured.some(key=>key===id));
export function FaceGallery({current,choose,disabled=false}:{current:string;choose:(id:Face)=>void;disabled?:boolean}){
  const item=(id:Face,primary:boolean)=><button type="button" key={id} disabled={disabled}
      onClick={()=>choose(id)} aria-label={faces[id]+' 선택'} aria-pressed={id===current} title={faces[id]}>
      <span className="task-portrait"><img src={characterImage(id)} alt=""/></span>
      {primary&&<span>{faces[id]}</span>}
    </button>;
  return <div className="face-gallery">
    <div className="face-grid" role="group" aria-label="캐릭터 목록">{featured.map(id=>item(id,true))}</div>
    <details><summary>다른 캐릭터 · {rest.length}</summary>
      <div className="face-grid secondary">{rest.map(id=>item(id,false))}</div>
    </details>
  </div>;
}
