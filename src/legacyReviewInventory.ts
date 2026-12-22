import {readAreaReview,type AreaReview} from './areaReviewStorage';
import {corridorTags,type QueueEntry,type AreaIdentity} from './reviewQueue';

const areaPrefix='gkm-area-review-v1:';
export const queueKey='gkm-osm-proposal-queue-v1';
export const reviewsKey='gkm-osm-reviews-v1';
type Reader=Pick<Storage,'length'|'key'|'getItem'>;
const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v);
const id=(v:unknown):v is string=>typeof v==='string' && !!v.trim();
const index=(v:unknown):v is number=>typeof v==='number' && Number.isSafeInteger(v) && v>=0;
const point=(v:unknown)=>Array.isArray(v) && v.length===2 && v.every(Number.isFinite);

export function validEntry(v:unknown):v is QueueEntry{
 if(!record(v) || !['approved','rejected','draft','stale'].some(s=>s===v.status) ||
    ![v.highway,v.surface,v.updatedAt,v.note].every(x=>typeof x==='string') ||
    !Array.isArray(v.coordinates) || v.coordinates.length<2 || !v.coordinates.every(point))return false;
 const i=v.areaIdentity;
 if(i!==undefined && !(record(i) && id(i.area) && id(i.signature) && index(i.corridor)))return false;
 if(v.caseId!==undefined && !id(v.caseId))return false;
 return v.anchors===undefined || (Array.isArray(v.anchors) && v.anchors.every(a=>
  record(a) && index(a.endpoint) && typeof a.wayId==='string' && point(a.position) &&
  (a.nodeId===undefined || (typeof a.nodeId==='string' && /^[1-9]\d*$/.test(a.nodeId)))));
}

export function validCaseReview(item:unknown):item is Record<'decision'|'reason'|'comment'|'reviewer',string>{
 return record(item) && ['decision','reason','comment','reviewer'].every(k=>typeof item[k]==='string');
}

type Draft=AreaReview['drafts'][number];
function compare(entry:QueueEntry,draft:Draft){
 const tags=corridorTags(draft);
 const differences:string[]=[];
 if(tags.highway!==entry.highway || tags.surface!==entry.surface)differences.push('tags');
 if(JSON.stringify(entry.coordinates)!==JSON.stringify(draft.coordinates))differences.push('geometry');
 // Queue snapshots omit node IDs. Compare only the fields recorded on both sides.
 const saved=entry.anchors??[];
 const anchors=draft.anchors.map(a=>({endpoint:a.endpoint,wayId:a.wayId,position:a.coordinates}));
 const canonical=(list:typeof saved)=>list.map(a=>JSON.stringify([a.endpoint,a.wayId,a.position])).sort();
 if(JSON.stringify(canonical(saved))!==JSON.stringify(canonical(anchors)))differences.push('anchors');
 if([saved,anchors].some(list=>!list.some(a=>a.endpoint===0) || !list.some(a=>a.endpoint===1) ||
    list.some(a=>!id(a.wayId)) || new Set(list.map(a=>a.endpoint)).size!==list.length)){
  differences.push('incomplete-anchors');
 }
 return differences;
}

const identityKey=(i:AreaIdentity)=>JSON.stringify([i.area,i.signature,i.corridor]);

// A comparison of saved sources only. Never infer approval or a link from geometry alone.
export function inventoryLegacyReviews(storage:Reader){
 const areas=new Map<string,AreaReview>();
 const candidateCounts=new Map<string,number>();
 const queue=new Map<string,QueueEntry>();
 const caseReviews=new Map<string,Record<string,unknown>>();
 const invalid:Array<{key:string;entryId?:string}>=[];
 const groups=new Map<string,string[]>();
 const keys=new Set<string>([queueKey,reviewsKey]);
 for(let n=0;n<storage.length;n++){
  const key=storage.key(n);
  if(key?.startsWith(areaPrefix))keys.add(key);
 }
 for(const key of keys){
  const raw=storage.getItem(key); // Access errors must not look like missing data.
  if(raw===null)continue;
  try{
   const value:unknown=JSON.parse(raw);
   if(!record(value))throw Error();
   if(key.startsWith(areaPrefix)){
    const area=key.slice(areaPrefix.length);
    if(!id(area) || !id(value.signature))throw Error();
    const source={getItem:()=>raw,setItem:()=>{throw Error('Read only');}};
    const review=readAreaReview(source,area,value.signature);
    if(!review)throw Error();
    areas.set(area,review);
    // App.tsx stores the ordered list of candidate lines as the signature.
    const lines:unknown=JSON.parse(review.signature);
    if(!Array.isArray(lines) || !lines.every(line=>Array.isArray(line) && line.length>=2 && line.every(point)))throw Error();
    const indices=[...Object.keys(review.drafts),...Object.keys(review.decisions),
     ...Object.keys(review.hidden),...Object.keys(review.rejected)];
    if(indices.some(k=>String(Number(k))!==k || Number(k)>=lines.length) ||
       Object.values(review.hidden).some(n=>n>=lines.length) ||
       review.history.some(h=>h.first>=lines.length || h.second>=lines.length))throw Error();
    candidateCounts.set(area,lines.length);
    continue;
   }
   for(const [entryId,item] of Object.entries(value)){
    if(key===reviewsKey && id(entryId) && validCaseReview(item)){
     caseReviews.set(entryId,item);
    }else if(key===queueKey && id(entryId) && validEntry(item)){
     queue.set(entryId,item);
     if(item.areaIdentity){
      const k=identityKey(item.areaIdentity);
      const group=groups.get(k)??[];
      group.push(entryId);
      groups.set(k,group);
     }
    }else invalid.push({key,entryId});
   }
  }catch{invalid.push({key});}
 }
 const comparisons=Array.from(queue,([entryId,entry])=>{
  const issues:string[]=[];
  const i=entry.areaIdentity;
  if(!i){
   issues.push(entryId.startsWith('area:') || !entry.caseId?'missing-identity':'route-only');
  }else{
   if(entry.caseId)issues.push('mixed-identity');
   if(groups.get(identityKey(i))!.length>1)issues.push('duplicate-identity');
   const review=areas.get(i.area);
   if(!review)issues.push('missing-area');
   else if(review.signature!==i.signature)issues.push('changed-signature');
   else{
    const count=candidateCounts.get(i.area);
    if(count===undefined || i.corridor>=count)issues.push('invalid-candidate-reference');
    if(Object.hasOwn(review.hidden,i.corridor))issues.push('merged');
    if(review.decisions[i.corridor]!=='keep')issues.push('not-kept');
    const draft=review.drafts[i.corridor];
    if(!draft)issues.push('missing-draft');
    else issues.push(...compare(entry,draft));
   }
  }
  return {entryId,status:entry.status,nodeIdentityVerified:false as const,issues};
 });
 const unqueuedDrafts=Array.from(areas).flatMap(([area,review])=>
  Object.keys(review.drafts).map(key=>({area,signature:review.signature,corridor:Number(key)}))
   .filter(i=>!groups.has(identityKey(i))));
 return {areas,queue,caseReviews,invalid,comparisons,unqueuedDrafts};
}
