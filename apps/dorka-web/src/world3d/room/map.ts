// The desktop workroom's own map: one source for layout, walkable cells and room names.
import source from '../../../../cowork-desktop/assets/office-world.json' with {type:'json'};

export type RoomId='development'|'research'|'review'|'meeting'|'lounge'|'operations';
export type OfficeMap={
  columns:number;rows:number;cell_world_size:number;image_size:number[];
  walkable:number[];points:number[][];doors:number[];spawn:number[];inaccessible:number[];
  rooms:{id:string;name:string;cells:number[];label_px:number[]}[];
  seats:{room:string;cell:number;facing:string;front?:number;use?:string}[];
  /** Walkable cells behind tall furniture or in front of a seated worker, where nobody should stop. */
  hidden:number[];
  furniture:{asset:string;cell:number[];blocked:number[][]}[];
};
export const officeMap:OfficeMap=source;
export const CELL=officeMap.cell_world_size;

// Wall rectangles [left, top, right, bottom], from scripts/build_office_world.py.
export const roomRects:{id:RoomId;rect:[number,number,number,number]}[]=[
  {id:'development',rect:[2,2,9,8]},{id:'research',rect:[12,2,19,8]},{id:'review',rect:[22,2,29,8]},
  {id:'meeting',rect:[2,14,9,21]},{id:'lounge',rect:[12,14,19,21]},{id:'operations',rect:[22,14,29,21]}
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
export const deckEdge={left:.4,top:.4,right:31.15,bottom:23.15,hull:4.1};
/** `front` is the only cell a sofa seat can be entered from or left to. Chairs, with the heading (radians about Y, 0 is +Z) of whoever sits there. Lounge seats are the sofa; every other seat faces a desk.
 *  `use` marks a place to do something else, standing: 'play' is in front of the arcade machine. */
export const seats=officeMap.seats.map(({room,cell,facing,front,use})=>({room,cell,front,use,heading:{S:0,E:Math.PI/2,N:Math.PI}[facing]??0}));
export function roomCenter(id:string):Ground{
  const found=roomRects.find(r=>r.id===id);
  if(!found)throw new Error('Unknown room '+id);
  const [left,top,right,bottom]=found.rect;
  return gridToWorld((left+right)/2,(top+bottom)/2);
}
