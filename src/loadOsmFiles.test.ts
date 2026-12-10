import {describe,it,expect,vi} from 'vitest';
import {loadOsmFiles} from './loadOsmFiles';
const way=(id:number)=>({type:'Feature',geometry:{type:'LineString',coordinates:[[11,57],[12,57]]},properties:{osm_id:id,osm_node_ids:[1,2]}});
const collection=(...features:ReturnType<typeof way>[])=>({type:'FeatureCollection',features});
const response=(data:unknown)=>({ok:true,json:async()=>data}) as Response;
describe('load OSM extracts',()=>{
 it('combines files and deduplicates shared ways',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(response(collection(way(1),way(2)))).mockResolvedValueOnce(response(collection(way(2),way(3))));
 const result=await loadOsmFiles(['a.geojson','b.geojson'],fetcher);
 expect(result.features.map(f=>f.properties?.osm_id)).toEqual([1,2,3]);
 });
 it('rejects missing files instead of silently using partial data',async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(response(collection(way(1)))).mockResolvedValueOnce({ok:false,status:404});
 await expect(loadOsmFiles(['a.geojson','b.geojson'],fetcher)).rejects.toThrow('b.geojson');
 });
 it('rejects invalid collections',async()=>{
 await expect(loadOsmFiles(['a.geojson'],vi.fn().mockResolvedValue(response({features:[]})))).rejects.toThrow();
 });
 it('rejects conflicting copies of the same way',async()=>{
 const changed=way(1);changed.geometry.coordinates[0]=[10,57];
 const fetcher=vi.fn().mockResolvedValueOnce(response(collection(way(1)))).mockResolvedValueOnce(response(collection(changed)));
 await expect(loadOsmFiles(['a.geojson','b.geojson'],fetcher)).rejects.toThrow();
 });
});
