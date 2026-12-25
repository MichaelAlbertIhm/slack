import {storage} from './storage.ts';
import {seating} from './seating.ts';
import {tables} from './tables.ts';
import {kitchen} from './kitchen.ts';
import {wall} from './wall.ts';
import type {Piece} from './piece.ts';

export type {Look,Mount,Piece} from './piece.ts';
export const pieces:readonly Piece[]=[...storage,...seating,...tables,...kitchen,...wall];
const byId=new Map(pieces.map(p=>[p.id,p]));
export const piece=(id:string)=>byId.get(id);
