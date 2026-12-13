import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ApiError} from '../src/api.ts';
import {combine,SkillDraft,putSkill,switchCommon,validateCustom,countSkills} from '../src/skills.ts';

const item={id:'skill',name:'원문',instructions:'근거를 보존',enabled:true};
const base={disabled:['browser'],deny_tools:['shell'],custom:[item]};
function fixture(){
  const profile={id:'a',owner_id:'u',revision:3,skill_config:structuredClone(base)};
  const draft=new SkillDraft(profile);const sent=[];
  const model={owner:'u',room:{members:[{profile}]},api:{request:async(m,p,b)=>{sent.push(structuredClone(b));}},refreshAfterWrite:async()=>{}};
  return {model,draft,sent,profile};
}
test('changed toggles preserve existing custom instructions and runtime blocks',async()=>{
  const {model,draft,sent,profile}=fixture();
  assert.equal(await draft.save(model),false);
  draft.data=switchCommon(draft.data,'shell');
  assert.equal(countSkills([{id:'shell'},{id:'read'}],draft.data),'공통 1/2 · 맞춤 1/1');
  model.refreshAfterWrite=async()=>{profile.skill_config=structuredClone(draft.data);profile.revision++;};
  const first=draft.save(model);assert.equal(await draft.save(model),false);
  assert.equal(await first,true);assert.equal(draft.changed,false);
  assert.deepEqual(sent,[{revision:3,...base,disabled:['browser','shell']}]);
});
test('same revision after uncertain save needs explicit retry and pending recheck never writes',async()=>{
  const {model,draft,sent}=fixture();
  draft.data=switchCommon(draft.data,'review');
  model.refreshAfterWrite=async()=>{throw Error('offline');};
  await draft.save(model);assert.equal(draft.uncertain,true);
  model.refreshAfterWrite=async()=>{};
  await draft.save(model);assert.equal(draft.uncertain,false);assert.equal(sent.length,1);
  assert.ok(draft.changed);assert.match(draft.error,/다시 저장/);
});
test('account mismatch, conflicting revisions and a lost receipt do not duplicate a change',async()=>{
  const {model,draft,profile}=fixture();
  draft.data=putSkill(draft.data,{...item,name:'수정'});
  let attempts=0;
  model.api.request=async()=>{attempts++;throw new ApiError(0,'lost');};
  model.owner='other';await draft.save(model);assert.equal(attempts,0);
  model.owner='u';profile.revision=4;await draft.save(model);assert.equal(attempts,0);
  draft.reconcile(profile,draft.data);
  model.refreshAfterWrite=async()=>{profile.skill_config=structuredClone(draft.data);profile.revision++;};
  assert.equal(await draft.save(model),true);assert.equal(attempts,1);
});
test('merging independent edits retains new denials and flags conflicting removal',()=>{
  let mine=switchCommon(base,'browser');
  mine=putSkill(mine,{...item,id:'new'});
  const fresh={disabled:['shell','browser'],custom:[{...item,enabled:false}],deny_tools:['network']};
  const {merged,conflicts}=combine(base,mine,fresh);
  assert.deepEqual(merged,{...fresh,disabled:['shell'],custom:[fresh.custom[0],mine.custom[1]]});assert.equal(conflicts.length,0);
  mine.custom=[];assert.deepEqual(combine(base,mine,fresh).conflicts,[{id:'skill',mine:undefined,other:fresh.custom[0]}]);
  const both={...base,custom:[]};assert.equal(combine(base,both,both).conflicts.length,0);
});
test('custom instructions use Unicode code points and reject blanks',()=>{
  assert.ok(validateCustom({...item,name:'   '}));
  assert.ok(validateCustom({...item,instructions:'\n'}));
  assert.equal(validateCustom({...item,instructions:'🙂'.repeat(4000)}),'');
  assert.ok(validateCustom({...item,instructions:'🙂'.repeat(4001)}));
});
