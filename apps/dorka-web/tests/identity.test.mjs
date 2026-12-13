import test from 'node:test';
import assert from 'node:assert/strict';
import {roomTags,filterRooms,tagsFor,fullName,roomLabel,visibleCount,searchRoster} from '../src/identity.ts';
import {moderatorLimit} from '../src/crew.ts';
const people=['A0001','B0001','C0002'].map((id,i)=>({id,name:i===2?'해':'한별',role:'개발',provider:'Codex',ownerLabel:i?'협업 계정':'나'}));
test('duplicate ids and suffix collisions are disambiguated independently of sort or filtering',()=>{
 const tags=tagsFor([...people,people[1]]);
 assert.deepEqual(tags,tagsFor(people.toReversed()));assert.equal(tags.size,2);
 const list=people.map(p=>({...p,tag:tags.get(p.id)}));
 assert.equal(fullName(list[0]),'한별 #A0001');assert.equal(fullName(list[2]),'해');
 assert.deepEqual(searchRoster(list,'개발 한별  coDEX 협업'),[list[1]]);
 assert.deepEqual(searchRoster(list,'#a0001'),[list[0]]);
 assert.deepEqual(searchRoster(list,'  '),list);
 const room={members:people.map(profile=>({kind:'agent',profile}))};
 assert.equal(roomLabel(room,'B0001','한별'),'한별 #B0001');
 assert.equal(roomLabel(room,'C0002','해'),'해');
});
test('participants reserve overflow and placement when the cover has limited width',()=>{
 const members=Array.from({length:60},(_,i)=>({name:'한별',tag:i<2?'000'+i:''}));
 assert.equal(visibleCount(400,true,true,members),3);
 assert.equal(visibleCount(320,true,true,members),2);
 assert.equal(visibleCount(320,true,false,members.slice(0,3)),3);
 assert.equal(visibleCount(112,true,true,[]),0);
});
test('moderator restrictions respect sharing, service ownership and a draining worker',()=>{
 const profile={id:'agent',owner_id:'bob',capability_status:'codex',shared:true};
 assert.equal(moderatorLimit({profile},'alice'),'연결 소유자 전용');
 assert.equal(moderatorLimit({profile},'bob'),'');
 profile.capability_status='local_api';assert.equal(moderatorLimit({profile},'alice'),'');
 profile.shared=false;assert.equal(moderatorLimit({profile},'alice'),'공유 중지');
 assert.equal(moderatorLimit({profile,draining:true},'bob'),'작업 수신 중지');
 profile.capability_status='configured_only';assert.equal(moderatorLimit({profile},'bob'),'모델 연결 필요');
});
test('room name search preserves original ids and tags while narrowing similar names',()=>{
 const rooms=[{name:'모바일 검수',id:'site-0049'},{name:'모바일 검수',id:'site-0050'},{name:'Dorka 편집',id:'mobile'}];
 const tags=tagsFor(rooms);
 assert.deepEqual(filterRooms(rooms,tags,'  '),rooms);
 assert.deepEqual(filterRooms(rooms,tags,'검수 모바일'.normalize('NFD')),rooms.slice(0,2));
 assert.deepEqual(filterRooms(rooms,tags,'검수  #0050'),[rooms[1]]);
 assert.deepEqual(filterRooms(rooms,tags,'dorka'),[rooms[2]]);
 assert.deepEqual(filterRooms(rooms,tags,'mobile'),[]);
});
test('one room identity follows tasks, former participants and renamed profiles',()=>{
 const current={id:'a14f2b',name:'한별'};
 const members=[{kind:'agent',profile:current}];
 const tasks=[{agent_id:current.id,agent_name:'한별'},{agent_id:current.id,agent_name:'다른 이름'}];
 const room={members,tasks,scoreboard:{agents:[current,{id:'b14f2b',name:'한별'.normalize('NFD')},{id:'c20000',name:'다른 이름'}]}};
 assert.equal(roomLabel(room,current.id,current.name),'한별 #a14f2b');
 assert.equal(roomLabel(room,'b14f2b','한별'),'한별 #b14f2b');
 assert.equal(roomTags(room),roomTags(room));
 assert.deepEqual(roomTags(room),roomTags({...room,tasks:tasks.toReversed()}));
 assert.equal(roomTags(room,[{agent_id:'d34f2b',agent_name:'한별'}]).get('d34f2b'),'d34f2b');
 assert.equal(roomTags(room).has('d34f2b'),false);
 assert.equal(roomTags({members,tasks}).size,0);
});
