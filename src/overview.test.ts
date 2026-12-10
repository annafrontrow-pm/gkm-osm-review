import { describe, expect, it } from 'vitest';
import { populationStats } from './overview';
const high='HIGH_GEOMETRY_AGREEMENT', partial='PARTIAL_GEOMETRY_AGREEMENT', low='LOW_GEOMETRY_AGREEMENT';
const excluded=['TIME_ONLY_NO_GKM_GEOMETRY','NO_CURRENT_ENDPOINTS','NO_OSM_ROUTE','GEOMETRY_NOT_COMPARABLE'];
const cases=[
  {quality_category:high,contains_add:true},
  {quality_category:partial,contains_add:true},
  {quality_category:low,contains_add:true},
  {quality_category:low,contains_add:false},
  {quality_category:high,contains_add:null},
  ...excluded.map(quality_category=>({quality_category,contains_add:false})),
  {}
];
describe('population overview',()=>{
  it('counts all directed cases',()=>expect(populationStats(cases).total).toBe(10));
  it('counts comparable geometry only',()=>expect(populationStats(cases).comparable).toBe(5));
  it('counts all three ADD states',()=>expect(populationStats(cases).addCounts).toEqual({yes:3,no:5,unknown:2}));
  it('partitions the population by ADD',()=>{
    const s=populationStats(cases);
    expect(s.addCounts.yes+s.addCounts.no+s.addCounts.unknown).toBe(s.total);
  });
  it('counts geometry agreement with ADD',()=>expect(populationStats(cases).withAdd).toEqual({high:1,partial:1,low:1,total:3}));
  it('counts geometry agreement without ADD',()=>expect(populationStats(cases).withoutAdd).toEqual({high:0,partial:0,low:1,total:1}));
  it('counts all geometry categories',()=>expect([high,partial,low].map(k=>populationStats(cases).counts[k])).toEqual([2,1,2]));
  it.each(excluded)('counts excluded category %s',quality_category=>expect(populationStats(cases).counts[quality_category]).toBe(1));
  it('handles empty population',()=>{
    const s=populationStats([]);
    expect(s.total).toBe(0);
    expect(s.comparable).toBe(0);
    expect(s.addCounts).toEqual({yes:0,no:0,unknown:0});
    expect(s.withAdd.total).toBe(0);
    expect(s.withoutAdd.total).toBe(0);
    expect(Object.values(s.counts).every(n=>n===0)).toBe(true);
  });
  it('keeps unclassified cases in the total',()=>{
    const s=populationStats([{quality_category:'UNRECOGNIZED'},{}]);
    expect(s.total).toBe(2);
    expect(s.comparable).toBe(0);
    expect(Object.values(s.counts).reduce((a,b)=>a+b,0)).toBe(0);
  });
});
