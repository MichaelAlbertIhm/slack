type Identity={id:string;name:string};
const clean=(s:string)=>s.normalize('NFC').trim().toLowerCase();

// Stable within the roster, regardless of sort order, grouping and filters.
export function tagsFor(people:Identity[]){
  const groups=new Map<string,Set<string>>();
  for(const person of people){
    const key=clean(person.name||'');
    const ids=groups.get(key)??new Set<string>();
    ids.add(person.id);groups.set(key,ids);
  }
  const result=new Map<string,string>();
  for(const ids of groups.values()){
    if(ids.size<2)continue;
    let width=4;
    while(new Set([...ids].map(id=>id.slice(-width))).size<ids.size)width++;
    for(const id of ids){
      const tag=id.slice(-width);
      if(tag.length>(result.get(id)?.length??0))result.set(id,tag);
    }
  }
  return result;
}

export function fullName(p:{name:string;tag?:string}){
  return p.tag?p.name+' #'+p.tag:p.name;
}
export function searchRoster<T extends Identity&{role:string;provider:string;tag?:string;ownerLabel?:string}>(list:T[],query:string){
  const terms=clean(query).split(/\s+/).filter(Boolean);
  if(!terms.length)return list;
  return list.filter(p=>{
    const bag=clean([fullName(p),p.role,p.provider,p.ownerLabel,p.id].join(' '));
    return terms.every(t=>bag.includes(t));
  });
}

// All widths are measured in the current UI font, with the portrait and tag.
// Keep the original order unless the chosen recipient would otherwise disappear.
export function fitParticipants(space:number,widths:number[],gap:number,overflow:number,priority:number){
 const ids=widths.map((_,i)=>i);
 const total=widths.reduce((sum,x)=>sum+x+gap,0)-gap;
 if(total<=space)return {shown:ids,spare:space-total};
 let left=space-overflow;
 const pin=priority>=0&&priority<ids.length?priority:0;
 if(left<widths[pin])return {shown:[],spare:0};
 left-=widths[pin];
 const shown=[pin];
 for(const i of ids){
   if(i===pin)continue;
   const size=widths[i]+gap;
   if(left<size)break;
   shown.push(i);left-=size;
 }
 return {shown:shown.sort((a,b)=>a-b),spare:left};
}
type Owner={agent_id:string;agent_name?:string};
type RosterSnapshot={members:{kind:string;profile:Identity}[];tasks?:Owner[];scoreboard?:{agents:Identity[]}};
// Workspace publishes a new snapshot on each refresh. Include former workers
// and historical spellings without rebuilding the index for every card.
const bySnapshot=new WeakMap<RosterSnapshot,Map<string,string>>();
export function roomTags(room:RosterSnapshot,archive:Owner[]=[],board=room.scoreboard){
  const cached=bySnapshot.get(room);
  const local=!archive.length&&board===room.scoreboard;
  if(local&&cached)return cached;
  const tags=tagsFor([
    ...room.members.filter(m=>m.kind==='agent').map(m=>m.profile),
    ...(board?.agents??[]),
    ...[...(room.tasks??[]),...archive].flatMap(t=>t.agent_name?[{id:t.agent_id,name:t.agent_name}]:[])
  ]);
  if(local)bySnapshot.set(room,tags);
  return tags;
}
export function roomLabel(room:RosterSnapshot,id:string,name:string){
  return fullName({name,tag:roomTags(room).get(id)});
}

export function filterRooms<T extends Identity>(rooms:T[],tags:Map<string,string>,query:string){
  const terms=clean(query).split(/\s+/).filter(Boolean);
  if(!terms.length)return rooms;
  return rooms.filter(room=>{
    const label=clean(fullName({...room,tag:tags.get(room.id)}));
    return terms.every(word=>label.includes(word));
  });
}
