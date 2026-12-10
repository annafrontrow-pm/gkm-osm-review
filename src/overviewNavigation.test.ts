import { describe, expect, it } from 'vitest';
import { overviewFilters, populationStats, ratioOverview, stopAreaOverview, municipalityOverview, type OverviewSelection } from './overview';
import { matchesCase } from './filters';
const high='HIGH_GEOMETRY_AGREEMENT',low='LOW_GEOMETRY_AGREEMENT';
const categories=[high,low].map(key=>({key,label:key,color:''}));
const base={start_gid:'S',end_gid:'E',severity_band:'LONGER',otp_60_length_ratio:0.5,details:{duration_seconds:100,otp_duration_s:150},quality_category:high,contains_add:true,municipalities:[{number:'1',name:'Alfa'}],stop_areas:[{gid:'A',name:'Alfa'}]};
const cases=[{...base,case_id:'1'},{...base,case_id:'2',quality_category:low,contains_add:false},{...base,case_id:'3',quality_category:'NO_OSM_ROUTE',contains_add:null,municipalities:[]},{...base,case_id:'4',otp_60_length_ratio:0}];
const select=(s:OverviewSelection,mode:'distance'|'time'='distance')=>cases.filter(c=>matchesCase(c,overviewFilters(s,mode)));
describe('overview navigation',()=>{
 it('resets unrelated map filters',()=>expect(overviewFilters({},'distance')).toMatchObject({filter:'ALL',clusterId:'',caseQuery:'',municipalitiesSelected:[],stopAreaSelected:'',qualityFilter:'ALL',addFilter:'all',lengthRange:null,comparableOnly:false,deviationsOnly:false}));
 it('preserves active comparison mode',()=>expect(overviewFilters({},'time').comparisonMode).toBe('time'));
 it('allows explicit comparison mode',()=>expect(overviewFilters({comparison:'distance'},'time').comparisonMode).toBe('distance'));
 it('matches total population',()=>expect(select({}).length).toBe(populationStats(cases).total));
 it('matches comparable population',()=>expect(select({comparable:true}).length).toBe(populationStats(cases).comparable));
 it.each(['yes','no','unknown'] as const)('matches ADD count %s',add=>expect(select({add}).length).toBe(populationStats(cases).addCounts[add]));
 it('matches municipality totals',()=>expect(select({municipality:'1'}).length).toBe(municipalityOverview(cases,0,'name').municipalityStats.get('Alfa')?.total));
 it('matches unknown municipality',()=>expect(select({municipality:'UNKNOWN'}).map(c=>c.case_id)).toEqual(['3']));
 it('matches area deviations',()=>expect(select({stopArea:'A',deviationsOnly:true,comparison:'time'}).length).toBe(stopAreaOverview(cases,'time',0,'name').stopAreaStats.get('A')?.deviations));
 it.each(['distance','time'] as const)('matches all histogram bins in %s mode',mode=>{
   const s=ratioOverview(cases,mode,categories);
   s.lengthBins.forEach((bin,length)=>{
     expect(select({length,comparable:true,comparison:mode}).length).toBe(bin.total);
     bin.counts.forEach(c=>expect(select({length,comparable:true,quality:c.key,comparison:mode}).length).toBe(c.count));
   });
 });
 it('excludes zero ratio and noncomparable geometry from histogram navigation',()=>expect(select({length:0,comparable:true}).map(c=>c.case_id)).toEqual(['1','2']));
 it('returns no matches for empty selection result',()=>expect(select({municipality:'missing'})).toEqual([]));
});
