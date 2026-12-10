import { describe, expect, it } from 'vitest';
import { ratioOverview } from './overview';
import { lengthMatches } from './filters';
const categories=['HIGH_GEOMETRY_AGREEMENT','PARTIAL_GEOMETRY_AGREEMENT','LOW_GEOMETRY_AGREEMENT'].map(key=>({key,label:key,color:''}));
const item=(ratio:number|null,quality_category=categories[0].key)=>({case_id:'A',start_gid:'S',end_gid:'E',severity_band:'SIMILAR',otp_60_length_ratio:ratio,quality_category,details:{duration_seconds:100,otp_duration_s:80}});
const ratios=[0.1,0.8,0.95,1.05,1.2,1.5,2,3];
describe('ratio overview',()=>{
 it.each(ratios.map((ratio,index)=>({ratio,index})))('assigns $ratio to bin $index',({ratio,index})=>{
   const c=item(ratio),s=ratioOverview([c],'distance',categories);
   expect(s.lengthBins.map(b=>b.total)).toEqual(ratios.map((_,i)=>i===index?1:0));
   expect(lengthMatches(c,index,'distance')).toBe(true);
 });
 it.each([null,0,-1,NaN,Infinity])('excludes invalid ratio %s',ratio=>expect(ratioOverview([item(ratio)],'distance',categories).lengthValues).toEqual([]));
 it('excludes noncomparable geometry',()=>expect(ratioOverview([item(1,'NO_OSM_ROUTE')],'distance',categories).lengthCases).toHaveLength(0));
 it('counts each quality category separately',()=>{
   const s=ratioOverview(categories.map(c=>item(1,c.key)),'distance',categories);
   expect(s.lengthBins[2].counts.map(c=>c.count)).toEqual([1,1,1]);
   expect(s.maxLengthBin).toBe(3);
 });
 it('sorts ratios and preserves the existing rounded-index percentile rule',()=>{
   const s=ratioOverview([3,1,2,4].map(r=>item(r)),'distance',categories);
   expect(s.lengthValues).toEqual([1,2,3,4]);
   expect([0,.25,.5,.75,1].map(p=>s.lengthPercentile(p))).toEqual([1,2,3,3,4]);
 });
 it('handles empty distribution',()=>{
   const s=ratioOverview([],'distance',categories);
   expect(s.lengthPercentile(.5)).toBeNull();
   expect(s.maxLengthBin).toBe(1);
   expect(s.lengthBins.every(b=>b.total===0)).toBe(true);
 });
 it('uses time ratios and time labels in time mode',()=>{
   const s=ratioOverview([item(3)],'time',categories);
   expect(s.lengthValues).toEqual([.8]);
   expect(s.lengthBins[1].total).toBe(1);
   expect(s.lengthBins[1].label).toContain('snabbare');
   expect(s.lengthBins[7].label).toContain('långsam');
 });
 it('excludes missing duration in time mode',()=>expect(ratioOverview([{...item(1),details:undefined}],'time',categories).lengthValues).toEqual([]));
});
