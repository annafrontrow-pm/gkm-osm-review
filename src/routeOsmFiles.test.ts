import {describe,it,expect} from 'vitest';
import {routeOsmFiles} from './routeOsmFiles';
describe('route OSM files',()=>{
 it('uses the actual stop area rather than a hardcoded case ID',()=>expect(routeOsmFiles([{gid:'123'}])).toEqual(['osm-areas/123.geojson']));
 it('includes both areas for inter-area routes',()=>expect(routeOsmFiles([{gid:'123'},{gid:'456'}])).toEqual(['osm-areas/123.geojson','osm-areas/456.geojson']));
 it('deduplicates area membership',()=>expect(routeOsmFiles([{gid:'123'},{gid:'123'}])).toEqual(['osm-areas/123.geojson']));
 it('rejects invalid area identifiers',()=>expect(routeOsmFiles([{gid:'../bad'},{gid:''}])).toEqual([]));
 it('handles missing membership',()=>expect(routeOsmFiles(undefined)).toEqual([]));
});
