import { describe, expect, it } from 'vitest';
import LineString from 'ol/geom/LineString';
import { mergeAreaCandidates } from './areaCandidateMerge';
import type { OsmCandidate } from './osmCandidateAnalysis';
const candidate=(coords:number[][]):OsmCandidate=>{
 const line=new LineString(coords);
 return {line,length:line.getLength(),startWay:'1',endWay:'2',kind:'geometry'};
};
describe('automatic area candidate merge',()=>{
 it('handles empty input',()=>expect(mergeAreaCandidates([])).toEqual([]));
 it('ignores zero-length fragments',()=>expect(mergeAreaCandidates([candidate([[0,0],[0,0]])])).toEqual([]));
 it('preserves a single candidate',()=>{
  const c=candidate([[0,0],[10,0]]);
  expect(mergeAreaCandidates([c])[0]).toMatchObject({line:c.line,length:10,sourceIndices:[0]});
 });
 it('joins collinear endpoints',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[10,0],[20,0]])]);
  expect(result).toHaveLength(1);
  expect(result[0].line.getCoordinates()).toEqual([[0,0],[10,0],[20,0]]);
  expect(result[0].length).toBe(20);
  expect(result[0].sourceIndices).toEqual([0,1]);
 });
 it('joins reversed fragments',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[20,0],[10,0]])]);
  expect(result).toHaveLength(1);
  expect(result[0].length).toBe(20);
 });
 it('joins a chain of three fragments',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[10,0],[20,0]]),candidate([[20,0],[30,0]])]);
  expect(result).toHaveLength(1);
  expect(result[0].length).toBe(30);
  expect([...result[0].sourceIndices].sort()).toEqual([0,1,2]);
 });
 it('averages nearby compatible endpoints',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[11,0],[21,0]])]);
  expect(result[0].line.getCoordinates()).toEqual([[0,0],[10.5,0],[21,0]]);
 });
 it('respects custom endpoint tolerance',()=>expect(mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[11,0],[21,0]])],.5)).toHaveLength(2));
 it('keeps fragments beyond default tolerance separate',()=>expect(mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[12,0],[22,0]])])).toHaveLength(2));
 it('does not join perpendicular endpoints',()=>expect(mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[10,0],[10,10]])])).toHaveLength(2));
 it('does not join interior crossings',()=>expect(mergeAreaCandidates([candidate([[0,0],[20,0]]),candidate([[10,-10],[10,10]])])).toHaveLength(2));
 it('keeps distinct parallel paths separate',()=>expect(mergeAreaCandidates([candidate([[0,0],[20,0]]),candidate([[0,3],[20,3]])])).toHaveLength(2));
 it('keeps partial overlaps separate',()=>expect(mergeAreaCandidates([candidate([[0,0],[20,0]]),candidate([[10,0],[30,0]])])).toHaveLength(2));
 it('centers nearly coincident full paths',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[20,0]]),candidate([[0,1],[20,1]])]);
  expect(result).toHaveLength(1);
  expect(result[0].line.getCoordinates().every(p=>p[1]===.5)).toBe(true);
  expect(result[0].sourceIndices).toEqual([0,1]);
 });
 it('aligns reversed coincident paths before centering',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[20,0]]),candidate([[20,1],[0,1]])]);
  expect(result).toHaveLength(1);
  expect(result[0].line.getCoordinates()[0]).toEqual([0,.5]);
  expect(result[0].length).toBeCloseTo(20);
 });
 it('does not chain through ambiguous compatible endpoints',()=>{
  const result=mergeAreaCandidates([candidate([[0,0],[10,0]]),candidate([[10,0],[20,3]]),candidate([[10,0],[20,-3]])]);
  expect(result).toHaveLength(3);
 });
 it('does not mutate original geometry',()=>{
  const c=candidate([[0,0],[10,0]]);
  mergeAreaCandidates([c,candidate([[10,0],[20,0]])]);
  expect(c.line.getCoordinates()).toEqual([[0,0],[10,0]]);
 });
});
