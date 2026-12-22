import {describe,it,expect,vi} from 'vitest';
import {inventoryLegacyReviews,validEntry} from './legacyReviewInventory';

const areaKey='gkm-area-review-v1:A',queueKey='gkm-osm-proposal-queue-v1',reviewsKey='gkm-osm-reviews-v1';
const coordinates=[[1,2],[3,4]];
const signature=JSON.stringify([coordinates,coordinates]);
const areaIdentity={area:'A',signature,corridor:0};
const anchors=coordinates.map((position,endpoint)=>({position,endpoint,wayId:'42'}));
const entry={areaIdentity,status:'approved',note:'',updatedAt:'2026-12-11',coordinates,anchors,highway:'footway',surface:''};
const draft={coordinates,anchors:anchors.map(a=>({coordinates:a.position,endpoint:a.endpoint,wayId:a.wayId,nodeId:'123'}))};
const state={drafts:{0:draft},decisions:{0:'keep'},hidden:{},rejected:{0:[[5,6]]}};
const review={...state,signature,history:[{...state,first:0,second:1}]};
function storage(data:Record<string,string>){
 return {length:Object.keys(data).length,key:(i:number)=>Object.keys(data)[i],getItem:(k:string)=>data[k]??null,setItem:vi.fn()};
}
const inspect=(queue:unknown,area:unknown=review)=>inventoryLegacyReviews(storage({
 [areaKey]:JSON.stringify(area),[queueKey]:JSON.stringify(queue)
}));

describe('read-only legacy review inventory',()=>{
 it('preserves node references, merge history and decisions without mutating storage',()=>{
  const s=storage({[areaKey]:JSON.stringify(review),[queueKey]:JSON.stringify({a:{...entry,anchors:[...anchors].reverse()}})});
  const result=inventoryLegacyReviews(s);
  expect(result.areas.get('A')).toEqual(review);
  expect(result.comparisons).toEqual([{entryId:'a',status:'approved',nodeIdentityVerified:false,issues:[]}]);
  expect(result.queue.get('a')?.anchors?.[0]).not.toHaveProperty('nodeId');
  expect(result.unqueuedDrafts).toEqual([]);
  expect(s.setItem).not.toHaveBeenCalled();
 });
 it('retains the saved snapshot separately from later edits',()=>{
  const edited={...draft,highway:'path',coordinates:[[0,1],[2,3]],anchors:[]};
  const r=inspect({a:entry},{...review,drafts:{0:edited}});
  expect(r.comparisons[0].issues).toEqual(['tags','geometry','anchors','incomplete-anchors']);
  expect(r.queue.get('a')).toEqual(entry);
  expect(r.areas.get('A')?.drafts[0]).toEqual(edited);
 });
 it('flags every duplicate including stale records',()=>{
  const r=inspect({a:entry,b:{...entry,status:'stale'}});
  expect(r.comparisons.map(c=>c.issues)).toEqual([['duplicate-identity'],['duplicate-identity']]);
  expect(r.comparisons[1].status).toBe('stale');
 });
 it('never pairs a draft by geometry across signatures or areas',()=>{
  const r=inspect({a:{...entry,areaIdentity:{...areaIdentity,signature:'old'}},b:{...entry,areaIdentity:{...areaIdentity,area:'B'}}});
  expect(r.comparisons.map(c=>c.issues)).toEqual([['changed-signature'],['missing-area']]);
  expect(r.unqueuedDrafts).toEqual([areaIdentity]);
 });
 it('recognises a merge into corridor zero and missing drafts',()=>{
  const r=inspect({a:{...entry,areaIdentity:{...areaIdentity,corridor:1}}},{...review,hidden:{1:0}});
  expect(r.comparisons[0].issues).toEqual(['merged','not-kept','missing-draft']);
  expect(r.unqueuedDrafts).toEqual([areaIdentity]);
 });
 it('separates route decisions from approval and ambiguous identities',()=>{
  const route={...entry,caseId:'r',areaIdentity:undefined};
  const decision={decision:'keep',reason:'',comment:'',reviewer:''};
  const r=inventoryLegacyReviews(storage({[areaKey]:JSON.stringify(review),
   [reviewsKey]:JSON.stringify({r:decision}),[queueKey]:JSON.stringify({r:route,'area:1':route,x:{...entry,caseId:'r'}})}));
  expect(r.caseReviews.get('r')).toEqual(decision);
  expect(r.comparisons.map(c=>c.issues)).toEqual([['route-only'],['missing-identity'],['mixed-identity']]);
 });
 it('reports damaged sources without discarding intact records or reading unrelated keys',()=>{
  const s=storage({[queueKey]:JSON.stringify({ok:entry,bad:{},badIndex:{...entry,areaIdentity:{...areaIdentity,corridor:-1}}}),
   [areaKey]:'{',[reviewsKey]:'[]','gkm-change-proposals':'{'});
  const r=inventoryLegacyReviews(s);
  expect(r.invalid).toEqual([{key:queueKey,entryId:'bad'},{key:queueKey,entryId:'badIndex'},{key:reviewsKey},{key:areaKey}]);
  expect(r.queue.get('ok')).toEqual(entry);
  expect(s.setItem).not.toHaveBeenCalled();
 });
 it('reports an out-of-range reference even when queue and draft agree',()=>{
  const r=inspect({a:{...entry,areaIdentity:{...areaIdentity,corridor:2}}},
   {...review,drafts:{2:draft},decisions:{2:'keep'}});
  expect(r.invalid).toEqual([{key:areaKey}]);
  expect(r.comparisons[0].issues).toEqual(['invalid-candidate-reference']);
  expect(r.areas.get('A')?.drafts[2]).toEqual(draft);
 });
 it('reports missing anchors without inferring their values from a draft',()=>{
  const r=inspect({a:{...entry,anchors:undefined}});
  expect(r.comparisons[0].issues).toEqual(['anchors','incomplete-anchors']);
 });
 it('retains a readable draft with an opaque signature for manual review',()=>{
  const r=inspect({a:{...entry,areaIdentity:{...areaIdentity,signature:'old'}}},{...review,signature:'old'});
  expect(r.invalid).toEqual([{key:areaKey}]);
  expect(r.comparisons[0].issues).toContain('invalid-candidate-reference');
  expect(r.areas.get('A')?.drafts[0]).toEqual(draft);
 });
 it('distinguishes empty storage from denied access',()=>{
  expect(inventoryLegacyReviews(storage({})).invalid).toEqual([]);
  expect(()=>inventoryLegacyReviews({...storage({}),getItem:()=>{throw Error('denied');}})).toThrow('denied');
 });
});

it('accepts absent or positive string node IDs only when loading the queue',()=>{
  const withNode=(nodeId:unknown)=>({...entry,anchors:[{...anchors[0],nodeId},anchors[1]]});
  expect(validEntry(entry)).toBe(true);
  expect(validEntry(withNode('123'))).toBe(true);
  for(const id of [null,0,123,'','0','-1','1.2','01',' 12'])expect(validEntry(withNode(id))).toBe(false);
});
