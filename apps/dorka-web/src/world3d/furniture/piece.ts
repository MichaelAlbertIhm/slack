import type {Kit} from '../room/kit.ts';
import type {RoomId} from '../room/map.ts';

/**
 * Where a piece goes. Its front is always +Z.
 * stand: on the floor with its back on a wall at z = 0. hang: on a wall, back at z = 0, y = 0 is its bottom edge.
 * top: on a cabinet, centred. floor: free-standing, centred. rug: flat on the floor, centred.
 */
export type Mount='stand'|'hang'|'top'|'floor'|'rug';
/** Colours of the room a piece is built for. */
export type Look={accent:number;glow:number};
export type Piece={
  /** Stable: `kind-design-size`. */
  id:string;name:string;kind:string;kindName:string;design:string;mount:Mount;
  /** Width, height and depth in metres. Everything but the soft shadow stays inside. */
  size:readonly [number,number,number];
  /** Rooms it suits; left out, it suits all. */
  rooms?:readonly RoomId[];
  /** Height, width and depth of a free flat top that can carry a `top` piece. */
  top?:readonly [number,number,number];
  build(k:Kit,look:Look):void;
};
