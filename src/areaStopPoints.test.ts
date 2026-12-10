import {describe,it,expect} from 'vitest';
import {uniqueAreaStopPoints} from './areaStopPoints';
const point=(id:string,designation:string,role:string)=>({stop_point_id:id,designation,role});
describe('uniqueAreaStopPoints',()=>{
  it('deduplicates directed endpoints by GID',()=>{
    const a=point('123','C','start');
    expect(uniqueAreaStopPoints([a,point('123','C','end'),point('456','D','end')])).toEqual([a,point('456','D','end')]);
  });
  it('preserves different GIDs with identical official designations',()=>{
    expect(uniqueAreaStopPoints([point('123','A','start'),point('456','A','end')])).toHaveLength(2);
  });
  it('does not invent labels or merge unidentified points',()=>{
    const points=[point('','','start'),point('','','end')];
    expect(uniqueAreaStopPoints(points)).toEqual(points);
  });
});
