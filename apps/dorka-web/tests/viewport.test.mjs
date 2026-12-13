import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keyboardFrame,adjustedScroll} from '../src/viewport.ts';
import {sendShortcut} from '../src/enter.ts';
test('normal resizing, pinch zoom and address bar motion must not shrink a second time',()=>{
 const cover={layoutHeight:657,height:306,offsetTop:48,scale:1,editing:true};
 assert.deepEqual(keyboardFrame(cover),{height:306,top:48});
 assert.deepEqual(keyboardFrame({...cover,layoutHeight:616,offsetTop:560}),{height:306,top:310});
 for(const sample of [{height:657},{height:590},{height:NaN},{height:0},{layoutHeight:306},{editing:false},{scale:1.5},{scale:0.7}])
   assert.equal(keyboardFrame({...cover,...sample}),null);
});
test('cursor scrolling keeps the active line visible and leaves a visible range alone',()=>{
 assert.equal(adjustedScroll(80,60,320,104,122),80);
 assert.equal(adjustedScroll(120,60,320,104,122),104);
 assert.equal(adjustedScroll(40,60,320,104,122),62);
 assert.equal(adjustedScroll(40,60,320,305,323),260);
 assert.equal(adjustedScroll(40,60,48,5,20),0);
});
test('composer sends only on explicit non-repeated Ctrl or Meta Enter outside composition',()=>{
 let sent=0,prevented=0;
 const press=(opts,composing=false)=>sendShortcut({key:'Enter',ctrlKey:true,nativeEvent:{},preventDefault(){prevented++;},...opts},composing,()=>sent++);
 press({ctrlKey:false});press({keyCode:229});press({},true);press({nativeEvent:{isComposing:true}});press({key:'Space'});
 assert.equal(prevented,0);assert.equal(sent,0);
 press({repeat:true});assert.equal(sent,0);assert.equal(prevented,1);
 press({});press({ctrlKey:false,metaKey:true});assert.equal(sent,2);assert.equal(prevented,3);
});
