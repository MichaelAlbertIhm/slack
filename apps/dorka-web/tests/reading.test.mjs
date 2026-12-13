import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstVisible,markText,textShift,detailReading} from '../src/reading.ts';

test('skip clipped lines in logarithmic time, including empty and fully clipped blocks',()=>{
 let measurements=0;
 assert.equal(firstVisible(0,()=>{throw Error('empty');}),0);
 assert.equal(firstVisible(200000,i=>{measurements++;return i<157912;}),157912);
 assert.ok(measurements<=18);
 assert.equal(firstVisible(16,()=>true),16);
});

function layout(t){
 const restore=(key,value)=>{
   const previous=globalThis[key];
   globalThis[key]=value;
   t.after(()=>{if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;});
 };
 let resize,scroll,columns=20;
 restore('ResizeObserver',class {constructor(fn){resize=fn;}observe(){}disconnect(){resize=null;}});
 restore('Text',class {});
 const area={clientHeight:200,clientWidth:400,scrollHeight:1000,position:260,
   set scrollTop(v){this.position=Math.max(0,Math.min(v,this.scrollHeight-this.clientHeight));},
   get scrollTop(){return this.position;},
   getBoundingClientRect:()=>({top:60}),
   addEventListener:(_,fn)=>scroll=fn,removeEventListener:()=>scroll=null,
   querySelector:()=>null,querySelectorAll:()=>[block]};
 const top=()=>60-area.scrollTop;
 const block={firstChild:new Text(),getBoundingClientRect:()=>({top:top(),bottom:top()+area.scrollHeight})};
 block.firstChild.length=1000;
 block.firstChild.ownerDocument={createRange:()=>{
   let idx;
   return {setStart:(_,i)=>idx=i,setEnd:()=>{},getBoundingClientRect:()=>({top:top()+20*Math.floor(idx/columns)})};
 }};
 return {area,move(y){area.scrollTop=y;scroll();},columns(n){columns=n;area.clientWidth=n*20;},
  resize(){resize();scroll();},disconnected:()=>!resize&&!scroll};
}

test('repeated prose maps to the same character after line wrapping changes',t=>{
 const env=layout(t);
 const mark=markText(env.area,60);
 assert.deepEqual(mark,{block:0,character:260,offset:0});
 env.columns(40);
 assert.equal(textShift(env.area,60,mark),-140);
 env.area.querySelectorAll=()=>[];
 assert.equal(textShift(env.area,60,mark),undefined);
});

test('temporary fit preserves a reading location and deliberate scroll replaces it',t=>{
 const env=layout(t),dispose=detailReading(env.area);
 env.columns(40);env.resize();
 assert.equal(env.area.scrollTop,120);
 env.move(200);
 env.columns(20);env.resize();
 assert.equal(env.area.scrollTop,400);
 env.columns(100);env.area.scrollTop=0;env.area.scrollHeight=200;
 env.resize();
 assert.equal(env.area.scrollTop,0);
 env.columns(20);env.area.scrollHeight=1000;env.resize();
 assert.equal(env.area.scrollTop,400);
 dispose();
 assert.ok(env.disconnected());
});

test('only a deliberate end position follows the last line while resizing',t=>{
 const env=layout(t);
 env.area.scrollTop=800;
 const dispose=detailReading(env.area);
 env.columns(40);env.area.scrollHeight=500;env.resize();
 assert.equal(env.area.scrollTop,300);
 env.columns(20);env.area.scrollHeight=1000;env.resize();
 assert.equal(env.area.scrollTop,800);
 dispose();
});
test('an expanded request and answer retain independent character positions',t=>{
 const env=layout(t),[block]=env.area.querySelectorAll();
 env.area.querySelector=()=>block;
 const mark=markText(env.area,60);
 assert.deepEqual(mark,{block:-1,character:260,offset:0});
 env.columns(40);
 assert.equal(textShift(env.area,60,mark),-140);
 env.area.querySelector=()=>null;
 assert.equal(textShift(env.area,60,mark),undefined);
 const answer=markText(env.area,60);
 assert.equal(answer.block,0);
 env.area.querySelector=()=>block;
 assert.equal(textShift(env.area,60,answer),0);
});
test('temporarily showing an attachment cannot reset the original character on a wider line',t=>{
 const env=layout(t),bookmark={current:null};
 const release=detailReading(env.area,bookmark);
 env.columns(40);env.resize();release();
 assert.equal(bookmark.current.mark.character,260);
 env.area.scrollTop=0;
 const finish=detailReading(env.area,bookmark);
 assert.equal(env.area.scrollTop,120);
 env.columns(20);env.resize();
 assert.equal(env.area.scrollTop,260);
 finish();
});
