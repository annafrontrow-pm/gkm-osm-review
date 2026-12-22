import {describe,it,expect} from 'vitest';
import {uniqueAreaStopPoints, stopMarkerLabel} from './areaStopPoints';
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

describe('stopMarkerLabel',()=>{
  it('uses the official designation regardless of endpoint direction',()=>{
    expect(stopMarkerLabel('K','start',false)).toBe('K');
    expect(stopMarkerLabel('K','end',false)).toBe('K');
    expect(stopMarkerLabel('A1','end',true)).toBe('A1');
  });
  it('leaves markers without designation blank',()=>{
    expect(stopMarkerLabel(undefined,'start',false)).toBe('');
    expect(stopMarkerLabel('  ','end',false)).toBe('');
    expect(stopMarkerLabel(null,'start',true)).toBe('');
  });
});
