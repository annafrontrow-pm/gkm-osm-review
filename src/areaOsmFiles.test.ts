import {describe,it,expect} from 'vitest';
import {areaOsmFile} from './areaOsmFiles';

describe('areaOsmFile',()=>{
  it('resolves any valid area GID without relying on names',()=>{
    expect(areaOsmFile('9021014001004000')).toBe('osm-areas/9021014001004000.geojson');
    expect(areaOsmFile('9021014001005000')).toBe('osm-areas/9021014001005000.geojson');
  });
  it.each(['','../amhult','Amhult','123/456',' 123',null,undefined])('rejects invalid area %s',gid=>{
    expect(areaOsmFile(gid)).toBeNull();
  });
});
