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
    for(const id of ids)result.set(id,id.slice(-width));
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

export function visibleCount(width:number,compact:boolean,canAdd:boolean,people:{tag?:string;name:string}[]){
  let space=width-(compact?0:60)-(canAdd?(compact?52:68):0);
  const widths=people.map(p=>(compact?54:76)+(p.tag?48:0)+(Array.from(p.name).length>3?30:0));
  if(widths.reduce((sum,v)=>sum+v,0)<=space)return people.length;
  space-=compact?50:62;
  let n=0;
  while(n<widths.length&&space>=widths[n])space-=widths[n++];
  return Math.min(people.length,Math.max(1,n));
}
export function roomLabel(room:{members:{kind:string;profile:Identity}[]},id:string,name:string){
  if(!room.members.some(m=>m.kind==='agent'&&m.profile.id!==id&&clean(m.profile.name||'')===clean(name||'')))return name;
  return fullName({name,tag:tagsFor(room.members.filter(m=>m.kind==='agent').map(m=>m.profile)).get(id)});
}

export function filterRooms<T extends Identity>(rooms:T[],tags:Map<string,string>,query:string){
  const terms=clean(query).split(/\s+/).filter(Boolean);
  if(!terms.length)return rooms;
  return rooms.filter(room=>{
    const label=clean(fullName({...room,tag:tags.get(room.id)}));
    return terms.every(word=>label.includes(word));
  });
}
