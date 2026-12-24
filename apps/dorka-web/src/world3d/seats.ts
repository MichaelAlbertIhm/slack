import type {Placement} from './engine/index.ts';
const GAP=3.2;

/** Standing places for a crew without a navigation grid: centred rows that face the camera.
    `aspect` is width / height, so a phone gets more and shorter rows. */
export function seats(ids:readonly string[],aspect:number):Map<string,Placement>{
  const columns=Math.max(2,Math.min(6,Math.round(Math.sqrt(ids.length*aspect*1.4))));
  const rows=Math.ceil(ids.length/columns);
  return new Map(ids.map((id,i)=>{
    const row=Math.floor(i/columns),inRow=Math.min(columns,ids.length-row*columns);
    // The camera looks along (-1,-1,-1), so screen right is (1,0,-1) and nearer is (1,0,1).
    const right=(i%columns-(inRow-1)/2)*GAP/Math.SQRT2,near=(row-(rows-1)/2)*GAP*1.1/Math.SQRT2;
    return [id,{x:right+near,z:near-right,heading:Math.PI/4,speed:0}];
  }));
}
