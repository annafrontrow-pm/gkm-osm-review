import type {ReviewChange} from './reviewStore';

// Only accept a continuous chain created by this run, never a version
// discovered by scanning the shared table after a test.
export function cleanupChanges(area:string,batches:readonly ReviewChange[][]):ReviewChange[]{
  if(!/^9999\d{13}$/.test(area))throw Error('Not a synthetic area');
  const owned=new Map<string,ReviewChange>();
  for(const batch of batches){
    for(const c of batch){
      const inScope=c.record_type==='area_review'
        ? c.record_id===area
        : c.record_type==='queue_entry' && c.record_id.startsWith('area:v2:'+area+':')
          && (c.payload?.areaIdentity as {area?:string})?.area===area;
      if(!inScope || c.deleted || (owned.get(c.record_id)?.expected_version??0)!==c.expected_version){
        throw Error('Unexpected identity or version. Inspect synthetic area '+area);
      }
      owned.set(c.record_id,{record_type:c.record_type,record_id:c.record_id,
        expected_version:c.expected_version+1,deleted:true});
    }
  }
  return [...owned.values()];
}
