import {storage} from './storage.ts';
import {seating} from './seating.ts';
import {tables} from './tables.ts';
import {kitchen} from './kitchen.ts';
import {wall} from './wall.ts';
import {festive} from './festive.ts';
import {greenery} from './greenery.ts';
import {lighting} from './lighting.ts';
import {machines} from './machines.ts';
import {play} from './play.ts';
import {rugs} from './rugs.ts';
import {sideboards} from './sideboard.ts';
import {tabletop} from './tabletop.ts';
import type {Piece} from './piece.ts';

export type {Look,Mount,Piece} from './piece.ts';
export const pieces:readonly Piece[]=[...storage,...seating,...tables,...kitchen,...wall,...tabletop,...lighting,...greenery,...machines,...play,...rugs,...sideboards,...festive];
const byId=new Map(pieces.map(p=>[p.id,p]));
export const piece=(id:string)=>byId.get(id);
