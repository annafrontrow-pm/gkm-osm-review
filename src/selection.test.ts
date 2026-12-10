import { describe, expect, it } from 'vitest';
import { matchesCase, lengthMatches, type CaseFilters } from './filters';
const c = {case_id:'ABC',start_gid:'Start',end_gid:'Slut',severity_band:'LONGER',otp_60_length_ratio:1.5,details:{duration_seconds:100,otp_duration_s:80},contains_add:true,quality_category:'HIGH_GEOMETRY_AGREEMENT',municipalities:[{number:'1480'}],stop_areas:[{gid:'A'}]};
const defaults:CaseFilters = {clusterId:'',clusterIds:new Set(),municipalitiesSelected:[],stopAreaSelected:'',deviationsOnly:false,addFilter:'all',qualityFilter:'ALL',lengthRange:null,comparableOnly:false,filter:'ALL',comparisonMode:'distance',caseQuery:''};
describe('combined selection',()=>{
  const combined:CaseFilters={...defaults,clusterId:'C',clusterIds:new Set(['ABC']),municipalitiesSelected:['1480'],stopAreaSelected:'A',deviationsOnly:true,addFilter:'yes',qualityFilter:'HIGH_GEOMETRY_AGREEMENT',lengthRange:5,comparableOnly:true,filter:'LONGER',caseQuery:' abc '};
  it('accepts unrestricted selection',()=>expect(matchesCase(c,defaults)).toBe(true));
  it('accepts a case matching every condition',()=>expect(matchesCase(c,combined)).toBe(true));
  const failures:Partial<CaseFilters>[]=[{clusterIds:new Set()},{municipalitiesSelected:['1481']},{stopAreaSelected:'B'},{addFilter:'no'},{qualityFilter:'LOW_GEOMETRY_AGREEMENT'},{lengthRange:4},{filter:'SIMILAR'},{caseQuery:'missing'},{comparisonMode:'time'}];
  it.each(failures)('rejects a case failing a condition %j',change=>expect(matchesCase(c,{...combined,...change})).toBe(false));
  it('uses the active comparison mode for deviations',()=>{
    expect(matchesCase(c,{...defaults,deviationsOnly:true})).toBe(true);
    expect(matchesCase(c,{...defaults,deviationsOnly:true,comparisonMode:'time'})).toBe(false);
  });
  it('excludes noncomparable cases when requested',()=>expect(matchesCase({...c,quality_category:'NO_OSM_ROUTE'},{...defaults,comparableOnly:true})).toBe(false));
  it.each([' start ','SLUT','abc','   '])('matches search %s',caseQuery=>expect(matchesCase(c,{...defaults,caseQuery})).toBe(true));
});
describe('ratio ranges',()=>{
  it.each([[0.01,0],[0.8,1],[0.95,2],[1.05,3],[1.2,4],[1.5,5],[2,6],[3,7],[10,7]])('assigns ratio %s to range %s',(ratio,index)=>{
    const item={...c,otp_60_length_ratio:ratio};
    expect(Array.from({length:8},(_,i)=>lengthMatches(item,i,'distance')).filter(Boolean)).toHaveLength(1);
    expect(lengthMatches(item,index,'distance')).toBe(true);
  });
  it.each([null,0,-1,NaN,Infinity])('rejects invalid ratio %s when range selected',ratio=>{
    expect(lengthMatches({...c,otp_60_length_ratio:ratio},0,'distance')).toBe(false);
    expect(lengthMatches({...c,otp_60_length_ratio:ratio},null,'distance')).toBe(true);
  });
  it('rejects invalid range index',()=>expect(lengthMatches(c,99,'distance')).toBe(false));
  it('uses duration ratio in time mode',()=>{
    expect(lengthMatches(c,1,'time')).toBe(true);
    expect(lengthMatches(c,5,'time')).toBe(false);
    expect(lengthMatches(c,5,'distance')).toBe(true);
  });
});
