import test from 'node:test';
import assert from 'node:assert/strict';
import {answerTitleParts,foldAnswer,answerPreview,copyResult,resultBlocks,collapsedText,resultPlan,attachResult} from '../src/results.ts';
import {DraftSession,emptyDraft} from '../src/draft.ts';
const task={id:'t',room_id:'r',state:'completed',result:{text:'검토 결과'}};
function fixture(){
 const saves=[];
 const draft=new DraftSession({request:async(m,path,b)=>{saves.push(b);return {revision:1};}},'u','r',()=>{});
 draft.loaded=true;draft.content=emptyDraft();
 return {draft,selected:'r',room:{room:{id:'r'}},submissions:new Map(),saves};
}
test('result code preserves original whitespace, line endings and literal markup',()=>{
 const sample='### 결과\n```ts\r\n\tconst a = 0;  \r\n\r\n```\r\n<img src="x">\n![sample](https://example.test)';
 const blocks=resultBlocks(sample);
 assert.equal(blocks.length,3);assert.equal(blocks[0].kind,'heading');
 assert.deepEqual(blocks[1],{kind:'code',language:'ts',value:'\tconst a = 0;  \r\n\r\n'});
 assert.equal(blocks[2].kind,'text');assert.ok(blocks[2].value.includes('<img'));
 const open='```\nabc\n# still code';assert.deepEqual(resultBlocks(open),[{kind:'text',value:open}]);
});
test('only complete bounded tables are parsed and long plain replies stay intact',()=>{
 const blocks=resultBlocks('| 항목 | 값 |\n| :--- | ---: |\n| 폴드 | 2 |\n다음 줄');
 assert.equal(blocks[0].kind,'table');assert.deepEqual(blocks[0].align,['left','right']);assert.deepEqual(blocks[0].rows,[['폴드','2']]);
 assert.equal(blocks[1].value,'다음 줄');
 assert.equal(resultBlocks('a|b\n---|---|---\n1|2')[0].kind,'text');
 const long='🙂'.repeat(100000);
 assert.equal(resultBlocks(long)[0].value,long);assert.equal(collapsedText(long,5),'🙂🙂…');
 assert.equal(collapsedText('a\n'.repeat(1000)).split('\n').length,10);
});
test('completed task reference preserves text, selection, roles and previous mode addressee',async()=>{
 const w=fixture();w.draft.edit({text:'초안',selection_start:1,selection_end:2,recipient:'a',reviewer:'b',moderator:'c'});
 w.draft.edit({mode:false,recipient:'all-chat',history_chat_id:'old'});
 await assert.rejects(attachResult(w,task),/변경/);assert.equal(w.saves.length,0);
 const plan=resultPlan(w,task);assert.equal(plan.switchMode,true);assert.equal(plan.previous,'지난 대화');
 w.draft.edit({history_chat_id:'new'});await assert.rejects(attachResult(w,task,plan.key),/변경/);
 assert.ok(await attachResult(w,task,resultPlan(w,task).key));
 assert.deepEqual(w.saves[0].content,{...emptyDraft(),text:'초안',selection_start:1,selection_end:2,recipient:'a',reviewer:'b',moderator:'c',source_task:'t'});
 w.draft.edit({mode:false});assert.equal(w.draft.content.recipient,'all-chat');
});
test('reference limit counts Unicode characters and fails closed across rooms and unresolved requests',async()=>{
 const w=fixture();const result={text:'🙂'.repeat(12000)};
 assert.equal(resultPlan(w,{...task,result}).long,false);
 result.text+='a';await assert.rejects(attachResult(w,{...task,result}),/12,000/);
 await assert.rejects(attachResult(w,{...task,state:'failed'}),/완료/);
 await assert.rejects(attachResult(w,{...task,room_id:'other'}),/작업실/);
 w.submissions.set('r',{});await assert.rejects(attachResult(w,task),/전송/);w.submissions.clear();
 w.draft.conflict=true;await assert.rejects(attachResult(w,task),/충돌/);assert.equal(w.saves.length,0);
});
test('preview skips table markup and code and denied clipboard access cannot report success',async()=>{
 assert.equal(answerPreview('## 결과\n설명\n| a | b |\n|---|---|'),'결과\n설명');
 assert.equal(answerPreview('```js\nalert(1)\n```'),'코드가 포함된 결과');
 const value='\t\trow \r\n    a\n';let stored;
 assert.equal(await copyResult(value,{writeText:async v=>{stored=v;}}),true);
 assert.equal(stored,value);
 assert.equal(await copyResult(value,{writeText:async()=>{throw new Error('blocked');}}),false);
 assert.equal(await copyResult(value,undefined),false);
 assert.equal(await copyResult(value,()=>{throw new Error('no access');}),false);
 assert.equal(answerPreview('\n\n|열1|열2|'),'표가 포함된 결과');
});
test('answer fold threshold and preview never replace literal content',()=>{
 for(const n of [239,240,241,720,721]){
  const text='가'.repeat(n);
  assert.equal(foldAnswer(text),n>240);
 }
 for(const n of [4,5,10,11])assert.equal(foldAnswer(Array(n).fill('줄').join('\r\n')),n>4);
 const text='\u0060\u0060\u0060ts\r\nconst name = "아리🙂"\r\n\u0060\u0060\u0060\r\n'+'긴 문장'.repeat(500);
 assert.equal(answerPreview(text),'코드가 포함된 결과');
 assert.ok(resultBlocks(text)[0].value.includes('아리🙂'));
});
test('answer title suffix stays distinct for repeated reports or versions',()=>{
 assert.deepEqual(answerTitleParts('검토서 128'),['검토서',' 128']);
 assert.deepEqual(answerTitleParts('검토서 · v2.03'),['검토서',' · v2.03']);
 assert.deepEqual(answerTitleParts('전체\n요청 내용'),['전체 요청 내용','']);
});
test('a reference waits for the current submission and checks the destination again before changing a draft',async()=>{
 const w=fixture(),source={...task,agent_id:'writer',agent_name:'소라'};
 w.room.members=[{kind:'agent',profile:{id:'worker',name:'아리',revision:1}}];
 w.draft.edit({mode:true,text:'다음 질문',recipient:'worker',files:[{id:'example'}]});
 w.isSending=()=>true;
 await assert.rejects(attachResult(w,source),/전송/);
 assert.equal(w.draft.content.source_task,'');
 w.isSending=()=>false;
 const before=resultPlan(w,source);
 assert.match(before.changes,/소라의 답변 → 아리/);
 w.room.members[0].profile.revision++;
 await assert.rejects(attachResult(w,source,before.key),/변경/);
 assert.equal(w.saves.length,0);
 assert.ok(await attachResult(w,source,resultPlan(w,source).key));
 assert.equal(w.draft.content.recipient,'worker');
 assert.equal(w.draft.content.files[0].id,'example');
 assert.equal(w.draft.content.text,'다음 질문');
 assert.equal(w.draft.content.source_task,source.id);
});
