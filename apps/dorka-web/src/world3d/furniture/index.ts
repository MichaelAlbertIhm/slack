import {storage} from './storage.ts';
import type {Piece} from './piece.ts';

export type {Look,Mount,Piece} from './piece.ts';
export const pieces:readonly Piece[]=[...storage];
const byId=new Map(pieces.map(p=>[p.id,p]));
export const piece=(id:string)=>byId.get(id);
