import { afterEach, describe, expect, it, vi } from 'vitest';
import LineString from 'ol/geom/LineString';
import { toLonLat } from 'ol/proj';
import { findOsmCandidates } from './osmCandidateAnalysis';
const line=(coords:number[][])=>new LineString(coords);
const way=(coords:number[][],ids:number[],properties:Record<string,unknown>={})=>({type:'Feature',geometry:{type:'LineString',coordinates:coords.map(p=>toLonLat(p))},properties:{osm_id:1,osm_node_ids:ids,...properties}});
const mock=(features:unknown[])=>vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({type:'FeatureCollection',features})})));
const route=line([[0,0],[30,0]]);
afterEach(()=>vi.unstubAllGlobals());
describe('OSM candidate analysis',()=>{
 it('rejects missing GKM geometry',async()=>expect(findOsmCandidates([],'fixture.json')).rejects.toThrow('GKM-geometri saknas'));
 it('rejects empty extent',async()=>expect(findOsmCandidates([line([])],'fixture.json')).rejects.toThrow('saknar utbredning'));
 it('reports failed OSM file fetch',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:404})));
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('HTTP 404');
 });
 it('rejects invalid GeoJSON',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({type:'Feature'})})));
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('FeatureCollection');
 });
 it.each([[],[1],[1,2,3],[1,1.5]])('rejects invalid node list %j',async(...ids)=>{
  mock([way([[0,0],[30,0]],ids)]);
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('korrekt nodlista');
 });
 it('rejects missing node IDs',async()=>{
  mock([way([[0,0],[30,0]],[1,2],{osm_node_ids:undefined})]);
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('korrekt nodlista');
 });
 it.each([{access:'no'},{access:'private'},{foot:'no'},{foot:'private'}])('excludes restricted ways %j',async properties=>{
  mock([way([[0,0],[30,0]],[1,2],properties)]);
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('Inga jämförbara OSM-vägar');
 });
 it('ignores non-line features',async()=>{
  mock([{geometry:{type:'Point',coordinates:[0,0]}}]);
  await expect(findOsmCandidates([route],'fixture.json')).rejects.toThrow('Inga jämförbara OSM-vägar');
 });
 it('does not propose a link when geometry and topology agree',async()=>{
  mock([way([[0,0],[10,0],[20,0],[30,0]],[1,2,3,4])]);
  expect((await findOsmCandidates([route],'fixture.json')).candidates).toEqual([]);
 });
 it('detects an uncovered GKM line',async()=>{
  mock([way([[0,20],[30,20]],[1,2],{osm_id:42})]);
  const result=await findOsmCandidates([route],'fixture.json');
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0]).toMatchObject({kind:'geometry',startWay:'42',endWay:'42'});
  expect(result.candidates[0].length).toBeCloseTo(30);
 });
 it('recognizes connected ways sharing a node ID',async()=>{
  mock([way([[0,0],[10,0],[15,0]],[1,2,3]),way([[15,0],[20,0],[30,0]],[3,4,5],{osm_id:2})]);
  expect((await findOsmCandidates([route],'fixture.json')).candidates).toEqual([]);
 });
 it('detects disconnected ways despite coincident coordinates',async()=>{
  mock([way([[0,0],[10,0],[15,0]],[1,2,3]),way([[15,0],[20,0],[30,0]],[6,4,5],{osm_id:2})]);
  const result=await findOsmCandidates([route],'fixture.json');
  expect(result.candidates.some(c=>c.kind==='network')).toBe(true);
  expect(result.candidates.some(c=>c.kind==='geometry')).toBe(false);
 });
 it('detects a network detour despite nearby geometry',async()=>{
  mock([way([[0,0],[10,0],[15,0],[15,20],[16,20],[16,0],[20,0],[30,0]],[1,2,3,4,5,6,7,8])]);
  expect((await findOsmCandidates([route],'fixture.json')).candidates.some(c=>c.kind==='network')).toBe(true);
 });
});
