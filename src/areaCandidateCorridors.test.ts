import { describe, expect, it } from 'vitest';
import LineString from 'ol/geom/LineString';
import { buildCandidateCorridors } from './areaCandidateCorridors';
import type { OsmCandidate } from './osmCandidateAnalysis';
const c=(coords:number[][]):OsmCandidate=>{const line=new LineString(coords);return {line,length:line.getLength(),startWay:'1',endWay:'2',kind:'geometry'};};
describe('candidate corridors',()=>{
 it('handles empty input',()=>expect(buildCandidateCorridors([])).toEqual([]));
 it('ignores zero-length fragments',()=>expect(buildCandidateCorridors([c([[0,0],[0,0]])])).toEqual([]));
 it('ignores fragments shorter than minimum piece length',()=>expect(buildCandidateCorridors([c([[0,0],[.01,0]])])).toEqual([]));
 it('samples a straight corridor at two-unit intervals',()=>{
  const r=buildCandidateCorridors([c([[0,0],[10,0]])]);
  expect(r).toHaveLength(1);expect(r[0].line.getCoordinates()).toEqual([[0,0],[2,0],[4,0],[6,0],[8,0],[10,0]]);
  expect(r[0].length).toBe(10);expect(r[0].sourceIndices).toEqual([0]);
 });
 it('keeps short valid fragments',()=>expect(buildCandidateCorridors([c([[0,0],[1,0]])])[0].length).toBe(1));
 it('combines identical candidates',()=>{
  const r=buildCandidateCorridors([c([[0,0],[10,0]]),c([[0,0],[10,0]])]);
  expect(r).toHaveLength(1);expect(r[0].sourceIndices).toEqual([0,1]);
 });
 it('combines reversed candidates',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[10,0],[0,0]])])).toHaveLength(1));
 it('centers nearby parallel candidates',()=>{
  const r=buildCandidateCorridors([c([[0,0],[10,0]]),c([[0,1],[10,1]])]);
  expect(r).toHaveLength(1);expect(r[0].line.getCoordinates().every(p=>Math.abs(p[1]-.5)<1e-8)).toBe(true);
 });
 it('keeps distant parallel candidates separate',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[0,3],[10,3]])])).toHaveLength(2));
 it('respects custom corridor width',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[0,1],[10,1]])],.5)).toHaveLength(2));
 it('combines partial overlaps',()=>{
  const r=buildCandidateCorridors([c([[0,0],[10,0]]),c([[5,0],[15,0]])]);
  expect(r).toHaveLength(1);expect(r[0].length).toBeCloseTo(15);expect(r[0].sourceIndices).toEqual([0,1]);
 });
 it('keeps perpendicular crossings separate',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[5,-5],[5,5]])])).toHaveLength(2));
 it('keeps perpendicular branches separate',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[10,0],[10,10]])])).toHaveLength(2));
 it('keeps large gaps separate',()=>expect(buildCandidateCorridors([c([[0,0],[10,0]]),c([[20,0],[30,0]])])).toHaveLength(2));
 it('preserves original candidate indices after discarded fragments',()=>expect(buildCandidateCorridors([c([[0,0],[0,0]]),c([[0,0],[10,0]])])[0].sourceIndices).toEqual([1]));
 it('does not mutate original geometry',()=>{
  const original=c([[0,0],[10,0]]);
  buildCandidateCorridors([original,c([[0,1],[10,1]])]);
  expect(original.line.getCoordinates()).toEqual([[0,0],[10,0]]);
 });
});
