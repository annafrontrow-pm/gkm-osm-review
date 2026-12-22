export type AreaIdentity={area:string;signature:string;corridor:number};
export type QueueEntry={status:'draft'|'approved'|'rejected'|'stale';caseId?:string;note:string;updatedAt:string;coordinates:number[][];highway:string;surface:string;anchors?:Array<{endpoint:number;wayId:string;position:number[];nodeId?:string}>;areaIdentity?:AreaIdentity};
export function areaApprovalId(identity:AreaIdentity):string{
 let hash=2166136261;
 for(let i=0;i<identity.signature.length;i++)hash=Math.imul(hash^identity.signature.charCodeAt(i),16777619);
 return 'area:v2:'+encodeURIComponent(identity.area)+':'+(hash>>>0).toString(16)+':'+identity.corridor;
}
export function approveArea(queue:Record<string,QueueEntry>,identity:AreaIdentity,entry:Omit<QueueEntry,'status'|'areaIdentity'>):Record<string,QueueEntry>{
 const base=areaApprovalId(identity);
 let id=base,suffix=0;
 while(queue[id]&&JSON.stringify(queue[id].areaIdentity)!==JSON.stringify(identity))id=base+':'+(++suffix);
 return {...queue,[id]:structuredClone({...entry,status:'approved' as const,areaIdentity:identity})};
}

export function invalidateAreaApprovals(queue:Record<string,QueueEntry>,area:string,affected:(identity:AreaIdentity)=>boolean):Record<string,QueueEntry>{
 let next=queue;
 for(const [id,entry] of Object.entries(queue)){
  if(entry.status!=='approved'||entry.areaIdentity?.area!==area||!affected(entry.areaIdentity))continue;
  if(next===queue)next={...queue};
  next[id]={...entry,status:'stale'};
 }
 return next;
}

type ReviewGeometry=Pick<QueueEntry,'coordinates'|'anchors'>;
export function invalidateChangedGeometry(queue:Record<string,QueueEntry>,identity:AreaIdentity,draft:ReviewGeometry):Record<string,QueueEntry>{
 const canonical=(anchors:QueueEntry['anchors'])=>(anchors??[]).map(a=>JSON.stringify([a.endpoint,a.wayId,a.position,a.nodeId??null])).sort();
 let next=queue;
 for(const [id,e] of Object.entries(queue)){
  const i=e.areaIdentity;
  if(e.status!=='approved'||!i||i.area!==identity.area||i.signature!==identity.signature||i.corridor!==identity.corridor)continue;
  if(JSON.stringify(e.coordinates)===JSON.stringify(draft.coordinates)&&JSON.stringify(canonical(e.anchors))===JSON.stringify(canonical(draft.anchors)))continue;
  if(next===queue)next={...queue};
  next[id]={...e,status:'stale'};
 }
 return next;
}

export type CorridorTags=Pick<QueueEntry,'highway'|'surface'>;
export function corridorTags(draft?:Partial<CorridorTags>):CorridorTags{
 return {highway:draft?.highway??'footway',surface:draft?.surface??''};
}
export function invalidateChangedTags(queue:Record<string,QueueEntry>,identity:AreaIdentity,tags:CorridorTags):Record<string,QueueEntry>{
 let next=queue;
 for(const [id,e] of Object.entries(queue)){
  const i=e.areaIdentity;
  if(e.status!=='approved'||!i||i.area!==identity.area||i.signature!==identity.signature||i.corridor!==identity.corridor)continue;
  if(e.highway===tags.highway&&e.surface===tags.surface)continue;
  if(next===queue)next={...queue};
  next[id]={...e,status:'stale'};
 }
 return next;
}

export function migrateLegacyApprovals(queue:Record<string,QueueEntry>):Record<string,QueueEntry>{
 let next=queue;
 for(const [id,e] of Object.entries(queue)){
  if(!id.startsWith('area:')||e.status!=='approved'||e.areaIdentity)continue;
  if(next===queue)next={...queue};
  next[id]={...e,status:'stale'};
 }
 return next;
}
export function isExportable(id:string,entry:QueueEntry|undefined):boolean{
 return entry?.status==='approved'&&(!id.startsWith('area:')||!!entry.areaIdentity);
}
export function selectedApprovals(queue:Record<string,QueueEntry>,ids:string[]){
 return [...new Set(ids)].filter(id=>isExportable(id,queue[id])).map(id=>({id,entry:queue[id]}));
}

export function exportSnapshotIsCurrent(queue:Record<string,QueueEntry>,snapshot:ReturnType<typeof selectedApprovals>):boolean{
 return snapshot.every(({id,entry})=>isExportable(id,queue[id])&&queue[id]===entry);
}

export function reopenAreaApproval(entry:QueueEntry,area:string,signature:string,candidateCount:number,hidden:Record<number,number>,drafts:import('./reviewMerge').MergeReviewState['drafts']){
 const i=entry.areaIdentity;
 if(!i||i.area!==area||i.signature!==signature||!Number.isSafeInteger(i.corridor)||i.corridor<0||i.corridor>=candidateCount)return {ok:false as const,reason:'Korridoridentiteten matchar inte aktuellt kandidatunderlag.'};
 if(Object.prototype.hasOwnProperty.call(hidden,i.corridor))return {ok:false as const,reason:'Korridoren har sammanfogats med en annan korridor.'};
 const existing=drafts[i.corridor];
 if(existing)return {ok:true as const,corridor:i.corridor,draft:structuredClone(existing)};
 return {ok:true as const,corridor:i.corridor,draft:{coordinates:structuredClone(entry.coordinates),anchors:(entry.anchors??[]).map(a=>({coordinates:[...a.position],endpoint:a.endpoint,wayId:a.wayId,nodeId:a.nodeId??null})),...corridorTags(entry)}};
}
