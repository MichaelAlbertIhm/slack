import {characterImage} from './characters';
import {faces,featured,kinds,type Face} from './placement';
import './face-gallery.css';
const count=kinds.reduce((sum,kind)=>sum+kind.faces.length,0);
export function FaceGallery({current,choose,disabled=false}:{current:string;choose:(id:Face)=>void;disabled?:boolean}){
  const item=(id:Face)=><button type="button" key={id} disabled={disabled}
      onClick={()=>choose(id)} aria-label={faces[id]+' 선택'} aria-pressed={id===current} title={faces[id]}>
      <span className="task-portrait"><img src={characterImage(id)} alt=""/></span>
      <span>{faces[id]}</span>
    </button>;
  return <div className="face-gallery">
    <div className="face-grid" role="group" aria-label="캐릭터 목록">{featured.map(id=>item(id))}</div>
    <details open={!featured.some(id=>id===current)}><summary>다른 캐릭터 · {count}</summary>
      {kinds.map(({name,faces})=><div className="face-kind" role="group" aria-label={name} key={name}>
        <span className="face-kind-name" aria-hidden="true">{name}</span>
        <div className="face-grid secondary">{faces.map(id=>item(id))}</div>
      </div>)}
    </details>
  </div>;
}
