// The desktop workroom's own map: one source for layout, walkable cells and room names.
import source from '../../../../cowork-desktop/assets/office-world.json' with {type:'json'};

export type RoomId='development'|'research'|'review'|'meeting'|'lounge'|'operations';
export type OfficeMap={
  columns:number;rows:number;cell_world_size:number;image_size:number[];
  walkable:number[];points:number[][];doors:number[];spawn:number[];inaccessible:number[];
  rooms:{id:string;name:string;cells:number[];label_px:number[]}[];
  seats:{room:string;cell:number;facing:string;front?:number;use?:string}[];
  /** Places to do something at a piece of furniture, standing. `use` is the clip, `clear` a chair that would hide it, and `partner` the place of the second person it takes. */
  stations:{room:string;cell:number;facing:string;use:string;clear?:number;partner?:number}[];
  /** Walkable cells behind tall furniture or in front of a seated worker, where nobody should stop. */
  hidden:number[];
  furniture:{asset:string;cell:number[];blocked:number[][]}[];
};
export const officeMap:OfficeMap=source;
export const CELL=officeMap.cell_world_size;

// Wall rectangles [left, top, right, bottom], from scripts/build_office_world.py.
export const roomRects:{id:RoomId;rect:[number,number,number,number]}[]=[
  {id:'development',rect:[2,2,9,8]},{id:'research',rect:[12,2,19,8]},{id:'review',rect:[22,2,29,8]},
  {id:'meeting',rect:[2,12,9,19]},{id:'lounge',rect:[12,12,19,19]},{id:'operations',rect:[22,12,29,19]}
];
export const roomIndex=(id:string)=>roomRects.findIndex(r=>r.id===id);

export type Ground={x:number;z:number};
/** Metres, Y up. The grid centre is the origin; rows grow toward the default camera. */
export const gridToWorld=(column:number,row:number):Ground=>({
  x:(column-(officeMap.columns-1)/2)*CELL,z:(row-(officeMap.rows-1)/2)*CELL});
export const cellToWorld=(cell:number):Ground=>gridToWorld(cell%officeMap.columns,Math.floor(cell/officeMap.columns));
export function worldToCell({x,z}:Ground):number|null{
  const column=Math.round(x/CELL+(officeMap.columns-1)/2),row=Math.round(z/CELL+(officeMap.rows-1)/2);
  return column<0||row<0||column>=officeMap.columns||row>=officeMap.rows?null:row*officeMap.columns+column;
}
/** Outer edge of the ship's deck in cells, close around the walkable ones, and the height of its hull. */
export const deckEdge={left:.4,top:.4,right:31.15,bottom:21.15,hull:4.1};
/** `front` is the only cell a sofa seat can be entered from or left to. Chairs, with the heading (radians about Y, 0 is +Z) of whoever sits there. Lounge seats are the sofa; every other seat faces a desk.
 *  `use` marks a place to do something else, standing: 'play' is in front of the arcade machine. */
const towards=(facing:string)=>({S:0,E:Math.PI/2,N:Math.PI,W:-Math.PI/2}[facing]??0);
export const seats=officeMap.seats.map(({room,cell,facing,front,use})=>({room,cell,front,use,heading:towards(facing)}));
/** Places to stand at a piece of furniture and use it, with the clip that does so. The arcade machine is among the seats. */
export const placesOf=(map:OfficeMap)=>map.stations.map(({room,cell,facing,use,clear,partner})=>({room,cell,use,clear,partner,heading:towards(facing)}));
export const places=placesOf(officeMap);
const row=(y:number,...columns:number[])=>columns.map(x=>y*officeMap.columns+x);
/** Free floor where several people do something together. In the corridor the lanes on both sides stay free, and in the lounge nobody hides the sofa. */
export const floors:Readonly<Record<'exercise'|'dance'|'rps'|'photo'|'huddle',readonly (readonly number[])[]>>={
  exercise:[row(10,18,20,22,24),row(10,7,9,11,13)],
  dance:[[...row(16,13),...row(15,14,16)]],
  // Across the view, so that both faces show.
  rps:[[20,10],[8,10],[28,10],[2,10],[13,16]].map(([x,y])=>[...row(y,x),...row(y-1,x+1)]),
  // Two rows, with the back one between the heads of the front one.
  photo:[20,9,28].map(x=>[...row(10,x),...row(9,x),...row(9,x+1),...row(10,x-1)]),
  // One on either side and one behind, open to the viewer.
  huddle:[20,9,28].map(x=>[...row(10,x),...row(9,x),...row(9,x+1)])
};
export function roomCenter(id:string):Ground{
  const found=roomRects.find(r=>r.id===id);
  if(!found)throw new Error('Unknown room '+id);
  const [left,top,right,bottom]=found.rect;
  return gridToWorld((left+right)/2,(top+bottom)/2);
}
