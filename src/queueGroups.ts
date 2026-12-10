import type {QueueEntry} from './reviewQueue';
type Group={key:string;name:string;items:{id:string;label:string;entry:QueueEntry}[]};
export function groupQueue(queue:Record<string,QueueEntry>,names:Record<string,string>,caseAreas:Record<string,string[]>):Group[]{
 const groups=new Map<string,Group>();
 for(const [id,entry] of Object.entries(queue)){
  const identity=entry.areaIdentity;
  const legacy=!identity&&id.startsWith('area:');
  const areas=[...new Set(caseAreas[entry.caseId??'']??[])];
  const area=identity?.area??(!legacy&&areas.length===1?areas[0]:null);
  const key=area?'area:'+area:legacy?'legacy':'routes';
  const name=area?(names[area]??area):legacy?'Äldre områdesförslag':'Övriga sträckförslag';
  const group=groups.get(key)??{key,name,items:[]};
  group.items.push({id,entry,label:identity?'Korridor '+(identity.corridor+1):legacy?'Äldre korridor':'Sträckförslag'});
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'sv'));
}
