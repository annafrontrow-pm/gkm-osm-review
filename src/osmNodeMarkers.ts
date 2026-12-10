type Way={wayId:string;coordinates:number[][];nodeIds:unknown};
type Marker={id:string;coordinates:number[];wayIds:string[]};
export function osmNodeMarkers(ways:Way[]):Marker[]{
 const nodes=new Map<string,Marker>();
 const conflicts=new Set<string>();
 for(const way of ways){
  if(!Array.isArray(way.nodeIds)||way.nodeIds.length!==way.coordinates.length)continue;
  for(let i=0;i<way.coordinates.length;i++){
   const raw=way.nodeIds[i],p=way.coordinates[i];
   if(!((typeof raw==='number'&&Number.isSafeInteger(raw)&&raw>0)||(typeof raw==='string'&&/^[1-9][0-9]*$/.test(raw)))||p.length<2||!p.every(Number.isFinite))continue;
   const id=String(raw);
   if(conflicts.has(id))continue;
   const existing=nodes.get(id);
   if(existing){
    if(existing.coordinates[0]!==p[0]||existing.coordinates[1]!==p[1]){nodes.delete(id);conflicts.add(id);continue;}
    if(!existing.wayIds.includes(way.wayId))existing.wayIds.push(way.wayId);
   }else nodes.set(id,{id,coordinates:[...p],wayIds:[way.wayId]});
  }
 }
 return [...nodes.values()];
}
