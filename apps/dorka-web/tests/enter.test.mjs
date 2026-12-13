import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onInputEnter} from '../src/enter.ts';

test('enter submits once and leaves IME composition alone',()=>{
 let sent=0,prevented=0;
 const submit=()=>sent++,press=onInputEnter(submit);
 const key={key:'Enter',nativeEvent:{},preventDefault:()=>prevented++};
 press({...key,keyCode:229});press({...key,nativeEvent:{isComposing:true}});press({...key,key:'a'});
 assert.equal(prevented,0);assert.equal(sent,0);
 press({...key,repeat:true});onInputEnter(submit,true)(key);assert.equal(sent,0);
 press(key);assert.equal(sent,1);assert.equal(prevented,3);
});
