import { describe, expect, it } from 'vitest';
import { stopAreaOverview } from './overview';
const a={gid:'A',name:'Alfa'}, b={gid:'B',name:'Beta'}, c={gid:'C',name:null};
const base={severity_band:'SIMILAR',otp_60_length_ratio:1,details:{duration_seconds:100,otp_duration_s:100}};
const cases=[
 {...base,stop_areas:[{gid:'A',name:null},b],severity_band:'LONGER',municipalities:[{name:'Göteborg'}]},
 {...base,stop_areas:[a],details:{duration_seconds:100,otp_duration_s:150},municipalities:[{name:'Göteborg'},{name:'Mölndal'}]},
 {...base,stop_areas:[a],severity_band:'VERY_SHORT'},
 {...base,stop_areas:[b],severity_band:'LONGER'},
 {...base,stop_areas:[c]},
 {...base}
];
describe('stop area overview',()=>{
 const stats=()=>stopAreaOverview(cases,'distance',0,'name');
 it('counts shared links in each area',()=>{
   expect(stats().stopAreaRows.map(r=>[r.gid,r.total])).toEqual([['A',3],['B',2],['C',1]]);
 });
 it('counts distance deviations',()=>expect(stats().stopAreaRows.map(r=>r.deviations)).toEqual([2,2,0]));
 it('counts time deviations independently',()=>expect(stopAreaOverview(cases,'time',0,'name').stopAreaRows.map(r=>r.deviations)).toEqual([1,0,0]));
 it('fills missing area name from later cases',()=>expect(stats().stopAreaStats.get('A')?.name).toBe('Alfa'));
 it('keeps missing area name when unavailable',()=>expect(stats().stopAreaStats.get('C')?.name).toBeNull());
 it('collects unique municipalities',()=>expect(stats().stopAreaStats.get('A')?.municipalities).toEqual(new Set(['Göteborg','Mölndal'])));
 it('includes exact minimum count',()=>expect(stopAreaOverview(cases,'distance',2,'name').stopAreaRows.map(r=>r.gid)).toEqual(['A','B']));
 it('excludes areas below minimum',()=>expect(stopAreaOverview(cases,'distance',4,'name').stopAreaRows).toEqual([]));
 it.each([['name','A'],['total','A'],['deviations','A'],['share','B']] as const)('sorts by %s',(sort,first)=>expect(stopAreaOverview(cases,'distance',0,sort).stopAreaRows[0].gid).toBe(first));
 it('breaks equal total ties by gid',()=>expect(stopAreaOverview([{...base,stop_areas:[b,a]}],'distance',0,'total').stopAreaRows.map(r=>r.gid)).toEqual(['A','B']));
 it('breaks equal share ties by deviation count',()=>expect(stopAreaOverview([{...base,stop_areas:[b,a],severity_band:'LONGER'},{...base,stop_areas:[a],severity_band:'LONGER'}],'distance',0,'share').stopAreaRows.map(r=>r.gid)).toEqual(['A','B']));
 it('handles empty population',()=>expect(stopAreaOverview([],'distance',0,'deviations').stopAreaRows).toEqual([]));
});
