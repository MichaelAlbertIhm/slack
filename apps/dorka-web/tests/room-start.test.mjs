import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roomStart} from '../src/room-start.ts';
import {emptyDraft} from '../src/draft.ts';

const person={id:'a',name:'윤서'};
const start=(patch={},options={})=>roomStart({
  draft:{...emptyDraft(),...patch},crew:[],canPlace:true,hasCandidates:false,demo:false,interrupted:false,...options
});

test('empty rooms prioritize available profiles and never offer setup to guests',()=>{
  assert.equal(start().setup,'connect');
  assert.equal(start({},{hasCandidates:true}).setup,'place');
  assert.equal(start({},{hasCandidates:true,canPlace:false}).setup,undefined);
  assert.match(start({},{demo:true}).title,/체험판/);
  assert.equal(start({},{draft:undefined}),null);
});
test('a typed request still needs a recipient but never suggests sending twice',()=>{
  assert.equal(start({text:'초안'},{crew:[person]}).agent,'a');
  const draft={text:'초안',recipient:'a'};
  assert.equal(start(draft,{crew:[person]}),null);
  assert.equal(start({mode:false,text:'첫 메시지'},{crew:[person]}),null);
  assert.equal(start({},{interrupted:true}),null);
  assert.equal(start({},{crew:[person],interrupted:true}),null);
  assert.equal(start({},{crew:[{...person,unavailable:'배치 종료'}]}).agent,undefined);
  assert.equal(start({recipient:'b'},{crew:[person]}),null);
  assert.match(start({recipient:'a'},{crew:[{...person,tag:'1234'}]}).title,/윤서 #1234/);
  assert.equal(start({},{crew:[person,{...person,id:'b'}]}).action,'담당자 선택');
});
test('reference stays visible until sent even after typing, without implying a live session',()=>{
  const history_chat_id='archive';
  assert.match(start({history_chat_id}).title,/참조/);
  assert.match(start({history_chat_id,text:'기획',recipient:'a'},{crew:[person]}).title,/참조/);
  assert.doesNotMatch(start({history_chat_id,mode:false},{crew:[person]}).title,/참조/);
});
