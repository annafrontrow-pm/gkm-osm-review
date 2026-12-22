import {describe,it,expect} from 'vitest';
import {areaApprovalId,approveArea,invalidateAreaApprovals,invalidateChangedGeometry,corridorTags,invalidateChangedTags,migrateLegacyApprovals,isExportable,selectedApprovals,exportSnapshotIsCurrent,reopenAreaApproval,type AreaIdentity,type QueueEntry} from './reviewQueue';
const identity:AreaIdentity={area:'Amhult',signature:'[[[0,0],[10,0]]]',corridor:0};
const entry=()=>({note:'Korridor 1',updatedAt:'2026-12-03',coordinates:[[0,0],[10,0]],highway:'footway',surface:'',anchors:[{endpoint:0,wayId:'1',position:[0,0]}]});
describe('area approval queue',()=>{
 it('generates stable identity',()=>expect(areaApprovalId({...identity})).toBe(areaApprovalId(identity)));
 it('separates areas',()=>expect(areaApprovalId({...identity,area:'Other'})).not.toBe(areaApprovalId(identity)));
 it('separates corridors',()=>expect(areaApprovalId({...identity,corridor:1})).not.toBe(areaApprovalId(identity)));
 it('separates candidate signatures',()=>expect(areaApprovalId({...identity,signature:'new'})).not.toBe(areaApprovalId(identity)));
 it('creates approved snapshot',()=>expect(Object.values(approveArea({},identity,entry()))[0]).toMatchObject({status:'approved',areaIdentity:identity}));
 it('updates rather than duplicates approval',()=>{const q=approveArea({},identity,entry());const next=approveArea(q,identity,{...entry(),surface:'asphalt'});expect(Object.keys(next)).toEqual(Object.keys(q));expect(Object.values(next)[0].surface).toBe('asphalt');});
 it('preserves unrelated approvals',()=>{const q=approveArea({},identity,entry());expect(Object.keys(approveArea(q,{...identity,corridor:1},entry()))).toHaveLength(2);});
 it('preserves legacy entries',()=>{const legacy:QueueEntry={...entry(),status:'approved'};expect(approveArea({'area:old:uuid':legacy},identity,entry())['area:old:uuid']).toEqual(legacy);});
 it('does not mutate previous queue',()=>{const q=approveArea({},identity,entry());approveArea(q,identity,{...entry(),surface:'gravel'});expect(Object.values(q)[0].surface).toBe('');});
 it('isolates approved geometry and anchors',()=>{const e=entry();const q=approveArea({},identity,e);e.coordinates[0][0]=99;e.anchors[0].position[0]=99;expect(Object.values(q)[0].coordinates[0][0]).toBe(0);expect(Object.values(q)[0].anchors![0].position[0]).toBe(0);});
 it('handles occupied key without overwriting different identity',()=>{const id=areaApprovalId(identity);const old:QueueEntry={...entry(),status:'approved',areaIdentity:{...identity,signature:'other'}};const q=approveArea({[id]:old},identity,entry());expect(q[id]).toEqual(old);expect(Object.keys(q)).toHaveLength(2);expect(Object.keys(approveArea(q,identity,entry()))).toHaveLength(2);});
});

describe('approval invalidation',()=>{
 it('preserves snapshot when invalidated',()=>{const q=approveArea({},identity,entry());const id=areaApprovalId(identity);expect(invalidateAreaApprovals(q,'Amhult',()=>true)[id]).toEqual({...q[id],status:'stale'});expect(q[id].status).toBe('approved');});
 it('leaves other areas untouched',()=>{const q=approveArea({},identity,entry());expect(invalidateAreaApprovals(q,'Other',()=>true)).toBe(q);});
 it('leaves unaffected corridors untouched',()=>{const q=approveArea({},identity,entry());expect(invalidateAreaApprovals(q,'Amhult',i=>i.corridor===1)).toBe(q);});
 it('invalidates both merged corridors only',()=>{let q=approveArea({},identity,entry());for(const corridor of [1,2])q=approveArea(q,{...identity,corridor},entry());expect(Object.values(invalidateAreaApprovals(q,'Amhult',i=>i.corridor<2)).map(e=>e.status)).toEqual(['stale','stale','approved']);});
 it('invalidates changed signatures',()=>{const q=approveArea({},identity,entry());expect(Object.values(invalidateAreaApprovals(q,'Amhult',i=>i.signature!=='new'))[0].status).toBe('stale');});
 it('keeps unchanged signatures',()=>{const q=approveArea({},identity,entry());expect(invalidateAreaApprovals(q,'Amhult',i=>i.signature!==identity.signature)).toBe(q);});
 it('is idempotent',()=>{const q=invalidateAreaApprovals(approveArea({},identity,entry()),'Amhult',()=>true);expect(invalidateAreaApprovals(q,'Amhult',()=>true)).toBe(q);});
 it('allows explicit reapproval without duplicate',()=>{const q=invalidateAreaApprovals(approveArea({},identity,entry()),'Amhult',()=>true);const next=approveArea(q,identity,entry());expect(Object.keys(next)).toEqual(Object.keys(q));expect(Object.values(next)[0].status).toBe('approved');});
 it('does not alter legacy entries',()=>{const q:Record<string,QueueEntry>={legacy:{...entry(),status:'approved'}};expect(invalidateAreaApprovals(q,'Amhult',()=>true)).toBe(q);});
 it.each(['draft','rejected'] as const)('does not invalidate %s',status=>{const q:Record<string,QueueEntry>={a:{...entry(),status,areaIdentity:identity}};expect(invalidateAreaApprovals(q,'Amhult',()=>true)).toBe(q);});
});

describe('geometry snapshot invalidation',()=>{
 const approved=()=>approveArea({},identity,entry());
 it('keeps unchanged draft',()=>{const q=approved();expect(invalidateChangedGeometry(q,identity,entry())).toBe(q);});
 it('invalidates moved vertex',()=>expect(Object.values(invalidateChangedGeometry(approved(),identity,{...entry(),coordinates:[[0,0],[11,0]]}))[0].status).toBe('stale'));
 it('invalidates moved anchor',()=>expect(Object.values(invalidateChangedGeometry(approved(),identity,{...entry(),anchors:[{endpoint:0,wayId:'1',position:[1,0]}]}))[0].status).toBe('stale'));
 it('invalidates changed way',()=>expect(Object.values(invalidateChangedGeometry(approved(),identity,{...entry(),anchors:[{endpoint:0,wayId:'2',position:[0,0]}]}))[0].status).toBe('stale'));
 it('invalidates removed anchor',()=>expect(Object.values(invalidateChangedGeometry(approved(),identity,{...entry(),anchors:[]}))[0].status).toBe('stale'));
 it('invalidates added anchor',()=>expect(Object.values(invalidateChangedGeometry(approved(),identity,{...entry(),anchors:[...entry().anchors,{endpoint:1,wayId:'2',position:[10,0]}]}))[0].status).toBe('stale'));
 it('ignores anchor ordering',()=>{const e={...entry(),anchors:[...entry().anchors,{endpoint:1,wayId:'2',position:[10,0]}]};const q=approveArea({},identity,e);expect(invalidateChangedGeometry(q,identity,{...e,anchors:[...e.anchors].reverse()})).toBe(q);});
 it.each([{area:'Other'},{signature:'new'},{corridor:1}])('ignores different identity %j',change=>{const q=approved();expect(invalidateChangedGeometry(q,{...identity,...change},{coordinates:[]})).toBe(q);});
 it('does not automatically restore approval',()=>{const q=invalidateChangedGeometry(approved(),identity,{coordinates:[]});expect(invalidateChangedGeometry(q,identity,entry())).toBe(q);});
});

describe('corridor tags',()=>{
 it('defaults legacy drafts',()=>expect(corridorTags()).toEqual({highway:'footway',surface:''}));
 it('preserves explicit tags',()=>expect(corridorTags({highway:'steps',surface:'asphalt'})).toEqual({highway:'steps',surface:'asphalt'}));
 it('defaults missing surface',()=>expect(corridorTags({highway:'path'})).toEqual({highway:'path',surface:''}));
 it('defaults missing highway',()=>expect(corridorTags({surface:'gravel'})).toEqual({highway:'footway',surface:'gravel'}));
 it('keeps unchanged tags',()=>{const q=approveArea({},identity,entry());expect(invalidateChangedTags(q,identity,corridorTags())).toBe(q);});
 it.each([{highway:'steps',surface:''},{highway:'footway',surface:'asphalt'}])('invalidates changed tags %j',tags=>{const q=approveArea({},identity,entry());expect(Object.values(invalidateChangedTags(q,identity,tags))[0]).toEqual({...Object.values(q)[0],status:'stale'});});
 it.each([{area:'Other'},{signature:'new'},{corridor:1}])('isolates other identities %j',change=>{const q=approveArea({},identity,entry());expect(invalidateChangedTags(q,{...identity,...change},{highway:'steps',surface:''})).toBe(q);});
 it('requires explicit reapproval after reverting tags',()=>{const q=invalidateChangedTags(approveArea({},identity,entry()),identity,{highway:'steps',surface:''});expect(invalidateChangedTags(q,identity,corridorTags())).toBe(q);});
});

describe('safe export selection',()=>{
 const legacy:QueueEntry={...entry(),status:'approved'};
 it('preserves legacy history but marks approval stale',()=>{const q={'area:old:uuid':legacy};expect(migrateLegacyApprovals(q)).toEqual({'area:old:uuid':{...legacy,status:'stale'}});expect(q['area:old:uuid'].status).toBe('approved');});
 it('leaves route approvals unchanged',()=>{const q={route:legacy};expect(migrateLegacyApprovals(q)).toBe(q);});
 it('leaves identified area approvals unchanged',()=>{const q=approveArea({},identity,entry());expect(migrateLegacyApprovals(q)).toBe(q);});
 it('rejects legacy approval even before migration',()=>expect(isExportable('area:old:uuid',legacy)).toBe(false));
 it('allows route approval',()=>expect(isExportable('route',legacy)).toBe(true));
 it.each(['draft','rejected','stale'] as const)('excludes %s',status=>expect(isExportable('route',{...legacy,status})).toBe(false));
 it('excludes missing entries',()=>expect(isExportable('missing',undefined)).toBe(false));
 it('deduplicates and excludes unsafe selection',()=>{const q=approveArea({route:legacy,'area:old:uuid':legacy,stale:{...legacy,status:'stale'}},identity,entry());const id=areaApprovalId(identity);expect(selectedApprovals(q,[id,id,'route','missing','area:old:uuid','stale']).map(e=>e.id)).toEqual([id,'route']);});
});

describe('export snapshot consistency',()=>{
 const setup=()=>{const q=approveArea({},identity,entry());const id=areaApprovalId(identity);return {q,id,snapshot:selectedApprovals(q,[id])};};
 it('accepts unchanged approval',()=>{const {q,snapshot}=setup();expect(exportSnapshotIsCurrent(q,snapshot)).toBe(true);});
 it('accepts unrelated queue changes',()=>{const {q,snapshot}=setup();expect(exportSnapshotIsCurrent(approveArea(q,{...identity,corridor:1},entry()),snapshot)).toBe(true);});
 it('rejects invalidated approval',()=>{const {q,snapshot}=setup();expect(exportSnapshotIsCurrent(invalidateAreaApprovals(q,identity.area,()=>true),snapshot)).toBe(false);});
 it('rejects removed approval',()=>{const {snapshot}=setup();expect(exportSnapshotIsCurrent({},snapshot)).toBe(false);});
 it('rejects replacement approval',()=>{const {q,snapshot}=setup();expect(exportSnapshotIsCurrent(approveArea(q,identity,{...entry(),surface:'gravel'}),snapshot)).toBe(false);});
 it('rejects reapproval even with identical content',()=>{const {q,snapshot}=setup();expect(exportSnapshotIsCurrent(approveArea(q,identity,entry()),snapshot)).toBe(false);});
});

describe('reopen area queue entry',()=>{
 const approved=()=>Object.values(approveArea({},identity,entry()))[0];
 it('restores geometry anchors and tags',()=>expect(reopenAreaApproval(approved(),identity.area,identity.signature,2,{},{})).toEqual({ok:true,corridor:0,draft:{coordinates:entry().coordinates,anchors:[{coordinates:[0,0],endpoint:0,wayId:'1',nodeId:null}],highway:'footway',surface:''}}));
 it('prefers newer draft',()=>{const draft={coordinates:[[0,0],[20,0]],anchors:[],highway:'steps',surface:'gravel'};expect(reopenAreaApproval(approved(),identity.area,identity.signature,2,{},{0:draft})).toEqual({ok:true,corridor:0,draft});});
 it('rejects merged corridor',()=>expect(reopenAreaApproval(approved(),identity.area,identity.signature,2,{0:1},{}).ok).toBe(false));
 it('rejects changed signature',()=>expect(reopenAreaApproval(approved(),identity.area,'new',2,{},{}).ok).toBe(false));
 it('rejects wrong area',()=>expect(reopenAreaApproval(approved(),'Other',identity.signature,2,{},{}).ok).toBe(false));
 it('rejects missing corridor',()=>expect(reopenAreaApproval(approved(),identity.area,identity.signature,0,{},{}).ok).toBe(false));
 it('rejects legacy entry',()=>expect(reopenAreaApproval({...approved(),areaIdentity:undefined},identity.area,identity.signature,2,{},{}).ok).toBe(false));
 it('does not change stale status',()=>{const e={...approved(),status:'stale' as const};expect(reopenAreaApproval(e,identity.area,identity.signature,2,{},{}).ok).toBe(true);expect(e.status).toBe('stale');});
});

describe('OSM node identity in approval queue',()=>{
 const withNode=(nodeId:string)=>({
  ...entry(),
  anchors:[{endpoint:0,wayId:'1',position:[0,0],nodeId}]
 });

 it('preserves node identity in approved snapshot',()=>{
  const q=approveArea({},identity,withNode('123'));
  expect(Object.values(q)[0].anchors?.[0])
   .toMatchObject({nodeId:'123'});
 });

 it('restores node identity when reopening approval',()=>{
  const q=approveArea({},identity,withNode('123'));
  const result=reopenAreaApproval(
   Object.values(q)[0],identity.area,
   identity.signature,2,{},{});
  expect(result).toMatchObject({
   ok:true,
   draft:{anchors:[{nodeId:'123'}]}
  });
 });

 it('invalidates changed node identity',()=>{
  const q=approveArea({},identity,withNode('123'));
  const next=invalidateChangedGeometry(
   q,identity,withNode('456'));
  expect(Object.values(next)[0].status).toBe('stale');
 });

 it('invalidates removed node identity',()=>{
  const q=approveArea({},identity,withNode('123'));
  const next=invalidateChangedGeometry(q,identity,entry());
  expect(Object.values(next)[0].status).toBe('stale');
 });

 it('invalidates newly assigned node identity',()=>{
  const q=approveArea({},identity,entry());
  const next=invalidateChangedGeometry(
   q,identity,withNode('123'));
  expect(Object.values(next)[0].status).toBe('stale');
 });

 it('keeps unchanged node identity',()=>{
  const q=approveArea({},identity,withNode('123'));
  expect(invalidateChangedGeometry(
   q,identity,withNode('123'))).toBe(q);
 });
});
