import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commandReport,changeLabel,filterFiles,foldersFor,diffGroups} from '../src/review.ts';

test('missing command fields never become success and zero durations are real',()=>{
 const {failed,unknown,rows}=commandReport([
  {status:'completed',exitCode:0,durationMs:0},{status:'failed',exitCode:0},{status:'completed',exitCode:3},
  null,{exitCode:null,status:'completed'},{exitCode:0,status:'declined'},{exitCode:'0'}]);
 assert.equal(failed,2);assert.equal(unknown,4);
 assert.equal(rows.at(-1).duration,0);assert.equal(rows.at(-1).label,'정상 종료');
 assert.deepEqual(rows.map(r=>r.n),[2,3,4,5,6,7,1]);
 assert.equal(commandReport([{exitCode:1},...Array(100)]).failed,0);
});
test('search includes previous path and duplicate basenames retain the distinguishing folder',()=>{
 const files=['a/pages/index.ts','b/pages/index.ts','a/other/index.ts','doc.md','index.ts'].map(path=>({path}));
 files[2].original_path='before.ts';
 assert.deepEqual(filterFiles(files,' BEFORE.'),[files[2]]);
 const map=foldersFor(files);
 assert.deepEqual(files.map(f=>map.get(f.path)),['a/pages/','b/pages/','…/other/','','./']);
 assert.equal(changeLabel({status:'RM'},true),'이름 변경');
 assert.equal(changeLabel({status:'RM'},false),'수정');
 assert.equal(changeLabel({status:'??'},false),'미추적');
});
test('visible patch remains verbatim, including markers in added content and missing final LF',()=>{
 const text='--- before\n+++ after\n@@ -1 +1 @@\n--- old\n+++ new\n Same\n no lf';
 const groups=diffGroups(text);
 assert.deepEqual(groups.map(r=>r.kind),['path','range','remove','add','line']);
 assert.equal(groups.map(r=>r.text).join(''),text);
 const huge='@@\n'+'-x\n+y\n'.repeat(10000);
 assert.deepEqual(diffGroups(huge),[{kind:'line',text:huge}]);
});
