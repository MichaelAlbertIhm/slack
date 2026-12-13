import test from 'node:test';
import assert from 'node:assert/strict';
import {excerpts,adjust,addImprovement,PeerDesk} from '../src/feedback.ts';
import {ApiError} from '../src/api.ts';

test('literal excerpt slices preserve punctuation, Korean, newlines and surrogate pairs',()=>{
 const long='한'.repeat(219)+'🙂'+'기록'.repeat(250)+'\n둘째 줄\r\n오류 해결!';
 const chunks=excerpts(long,'');
 assert.equal(chunks.found[0].end,221);
 assert.equal(adjust(long,219,1),221);assert.equal(adjust(long,221,-1),219);
 const {start,end}=excerpts(long,'둘째').found[0];
 assert.equal(long.slice(start,end),'둘째 줄');
 assert.equal(excerpts(long,'없는 결과').found.length,0);
 const lines=Array.from({length:101},(_,i)=>'행 '+i).join('\n');
 let offset=0,all=[];
 do{
   const {found,next}=excerpts(lines,'행',offset);offset=next;
   all.push(...found.map(s=>lines.slice(s.start,s.end)));
 }while(offset&&all.length<110);
 assert.deepEqual(all,lines.split('\n'));
});
function setup(){
 const data={task_id:'t',room_id:'r',owner_id:'u',requester_id:'person',agent_id:'agent',items:[],request:'목표 정의',result:'작업 결과',next_cursor:''};
 const writes=[];
 const desk=new PeerDesk('t','r','u');
 const api={request:async(m,p,b)=>{
   if(m==='GET')return structuredClone(data);
   writes.push([p,structuredClone(b)]);
   if(writes.length%2===1)throw new ApiError(0,'lost');
   return {id:'receipt'};
 }};
 const model={api,owner:'u',selected:'r',room:{room:{id:'r'}}};
 return {model,desk,data,writes};
}
test('feedback and disputes lock identical requests on receipt loss and require a public quote',async()=>{
 const {model,desk,writes}=setup();
 await desk.read(model);desk.mode='give';desk.subject='human';desk.dimension='delegation';
 desk.rating=4;desk.quote='목표 정의';desk.suggestion='범위 명시';
 await desk.submit(model);assert.equal(writes.length,0);
 desk.source='request';await desk.submit(model);assert.ok(desk.locked);
 await desk.submit(model);assert.equal(desk.mode,'list');
 assert.deepEqual(writes[0],writes[1]);assert.equal(writes[0][1].subject_id,'person');
 desk.mode='dispute';desk.dispute={id:'f'};desk.response='이견';
 await desk.submit(model);await desk.submit(model);
 assert.deepEqual(writes[2],writes[3]);assert.equal(writes[3][0],'/api/feedback/f/disputes');
 assert.notEqual(writes[0][1].client_id,writes[2][1].client_id);
});
test('mismatched account, task and room prevent feedback loading',async()=>{
 const {model,desk,data}=setup();
 data.owner_id='wrong';assert.equal(await desk.read(model),false);
 data.owner_id='u';data.task_id='x';assert.equal(await desk.read(model),false);
 data.task_id='t';model.selected='x';assert.equal(await desk.read(model),false);
 assert.equal(desk.page,null);
});
test('appending an improvement preserves recipient, refs and text, never submits',async()=>{
 const {model,desk,writes}=setup();
 const draft={loaded:true,content:{text:'계속🙂',mode:true,recipient:'b',reviewer:'a',source_task:'original'},edit(v){Object.assign(this.content,v);},flush:async()=>true};
 Object.assign(model,{draft,submissions:new Map()});
 const item={improvement:'검증 절차'};
 await addImprovement(model,desk,item);
 assert.equal(draft.content.text,'계속🙂\n[이전 작업 개선안] 검증 절차');
 assert.equal(draft.content.selection_start,Buffer.byteLength(draft.content.text));
 assert.equal(draft.content.source_task,'original');assert.equal(draft.content.recipient,'b');assert.equal(draft.content.reviewer,'a');
 await assert.rejects(addImprovement(model,desk,item),/이미/);
 model.selected='x';await assert.rejects(addImprovement(model,desk,item),/초안/);
 assert.equal(writes.length,0);
});
