import { describe, expect, it } from 'vitest';
import { municipalityOverview } from './overview';
const a={name:'Alfa',number:'1'}, b={name:'Beta',number:'2'};
const high='HIGH_GEOMETRY_AGREEMENT', partial='PARTIAL_GEOMETRY_AGREEMENT', low='LOW_GEOMETRY_AGREEMENT';
const cases=[
 {municipalities:[a,b,a],quality_category:high,contains_add:true},
 {municipalities:[a],quality_category:low,contains_add:true},
 {municipalities:[a],quality_category:'NO_OSM_ROUTE',contains_add:false},
 {municipalities:[b],quality_category:partial,contains_add:false},
 {municipalities:[b],quality_category:low,contains_add:false},
 {municipalities:[b],quality_category:high,contains_add:null},
 {quality_category:low},
 {municipalities:[],quality_category:'NO_OSM_ROUTE',contains_add:true}
];
const stats=()=>municipalityOverview(cases,0,'name');
describe('municipality overview',()=>{
 it('counts shared links once per municipality',()=>{
   expect(stats().municipalityStats.get('Alfa')?.total).toBe(3);
   expect(stats().municipalityStats.get('Beta')?.total).toBe(4);
 });
 it('counts geometry and ADD for Alfa',()=>expect(stats().municipalityStats.get('Alfa')).toEqual({name:'Alfa',number:'1',total:3,comparable:2,high:1,partial:0,low:1,addYes:2,addNo:1,addUnknown:0,addComparable:2,addLow:1,noAddComparable:0,noAddLow:0}));
 it('counts geometry and ADD for Beta',()=>expect(stats().municipalityStats.get('Beta')).toEqual({name:'Beta',number:'2',total:4,comparable:4,high:2,partial:1,low:1,addYes:1,addNo:2,addUnknown:1,addComparable:1,addLow:0,noAddComparable:2,noAddLow:1}));
 it('separates unknown municipalities',()=>{
   expect(stats().municipalityStats.get('Okänd kommun')).toMatchObject({number:'UNKNOWN',total:2,comparable:1,addYes:1,addUnknown:1});
   expect(stats().municipalityRows.map(r=>r.name)).toEqual(['Alfa','Beta']);
 });
 it('uses comparable count for the minimum',()=>expect(municipalityOverview(cases,3,'name').municipalityRows.map(r=>r.name)).toEqual(['Beta']));
 it('includes exact minimum',()=>expect(municipalityOverview(cases,2,'name').municipalityRows).toHaveLength(2));
 const orders=[['name','Alfa'],['total','Beta'],['low','Alfa'],['high','Beta'],['partial','Beta'],['add','Alfa'],['addUnknown','Beta']] as const;
 it.each(orders)('sorts by %s',(sort,first)=>expect(municipalityOverview(cases,0,sort).municipalityRows[0].name).toBe(first));
 it('handles empty population',()=>{
   const s=municipalityOverview([],0,'low');
   expect(s.municipalityRows).toEqual([]);
   expect(s.municipalityStats.size).toBe(0);
 });
 it('handles zero comparable links',()=>{
   const s=municipalityOverview([{municipalities:[a],quality_category:'NO_OSM_ROUTE'},{municipalities:[b]}],0,'low');
   expect(s.municipalityRows.map(r=>r.comparable)).toEqual([0,0]);
 });
});
