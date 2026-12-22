import {it,expect} from 'vitest';
import {cleanupChanges} from './liveAreaCleanup';
const area='99991234567890123';
const a={record_type:'area_review' as const,record_id:area,expected_version:0,payload:{}};
const q={record_type:'queue_entry' as const,record_id:'area:v2:'+area+':abc:0',
  expected_version:0,payload:{areaIdentity:{area}}};
it('deletes only confirmed versions of this synthetic area and queue',()=>{
  expect(cleanupChanges(area,[[a],[{...a,expected_version:1},q]])).toEqual([
    {record_type:a.record_type,record_id:area,expected_version:2,deleted:true},
    {record_type:q.record_type,record_id:q.record_id,expected_version:1,deleted:true}
  ]);
});
it('rejects foreign identities, pre-existing records and version gaps',()=>{
  for(const c of [{...a,record_id:'other'},{...q,payload:{}},{...q,record_id:q.record_id+'x',payload:{areaIdentity:{area:'other'}}},{...a,expected_version:1}]){
    expect(()=>cleanupChanges(area,[[c]])).toThrow();
  }
  expect(()=>cleanupChanges(area,[[a],[{...a,expected_version:2}]])).toThrow();
  expect(()=>cleanupChanges('real',[])).toThrow();
});
