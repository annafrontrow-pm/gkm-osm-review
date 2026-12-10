import type {MergeReviewState,MergeSnapshot} from './reviewMerge';
export type AreaReview=MergeReviewState&{signature:string;history:MergeSnapshot[]};
type StorageAccess=Pick<Storage,'getItem'|'setItem'>;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const point=(v:unknown):boolean=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n));
const index=(v:unknown):boolean=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const indexed=(v:unknown,check:(x:unknown)=>boolean):boolean=>record(v)&&Object.entries(v).every(([k,x])=>/^\d+$/.test(k)&&index(Number(k))&&check(x));
const anchor=(v:unknown):boolean=>record(v)&&point(v.coordinates)&&index(v.endpoint)&&typeof v.wayId==='string'&&(v.nodeId===null||typeof v.nodeId==='string')&&(v.suggestedWayId===undefined||typeof v.suggestedWayId==='string');
const draft=(v:unknown):boolean=>record(v)&&Array.isArray(v.coordinates)&&v.coordinates.length>=2&&v.coordinates.every(point)&&Array.isArray(v.anchors)&&v.anchors.every(anchor)&&(v.highway===undefined||typeof v.highway==='string')&&(v.surface===undefined||typeof v.surface==='string');
function validState(v:Record<string,unknown>):boolean{
 return indexed(v.drafts,draft)&&indexed(v.decisions,x=>x==='keep'||x==='reject')&&indexed(v.hidden,index)&&indexed(v.rejected,x=>Array.isArray(x)&&x.every(point));
}
export function readAreaReview(storage:StorageAccess,area:string,signature:string):AreaReview|null{
 const raw=storage.getItem('gkm-area-review-v1:'+area);
 if(raw===null)return null;
 const saved:unknown=JSON.parse(raw);
 if(!record(saved)||typeof saved.signature!=='string')throw new Error('Ogiltig sparad områdesgranskning.');
 if(saved.signature!==signature)throw new Error('Tidigare granskning finns sparad men kandidatunderlaget har ändrats. Automatisk återställning stoppad.');
 const normalized={...saved,drafts:saved.drafts??{},decisions:saved.decisions??{},hidden:saved.hidden??{},rejected:saved.rejected??{},history:saved.history??[]};
 if(!validState(normalized)||!Array.isArray(normalized.history)||!normalized.history.every(h=>record(h)&&index(h.first)&&index(h.second)&&validState(h)))throw new Error('Ogiltig sparad områdesgranskning.');
 return normalized as AreaReview;
}
export function saveAreaReview(storage:StorageAccess,area:string,review:AreaReview):void{
 storage.setItem('gkm-area-review-v1:'+area,JSON.stringify(review));
}
