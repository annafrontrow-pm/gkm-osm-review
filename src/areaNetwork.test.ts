import { describe, expect, it } from 'vitest';
import LineString from 'ol/geom/LineString';
import { buildAreaNetwork } from './areaNetwork';
const route=(caseId:string,coords:number[][])=>({caseId,line:new LineString(coords)});
describe('area network',()=>{
 it('handles empty input',()=>expect(buildAreaNetwork([])).toEqual({edges:[],sharedEdges:0,inputEdges:0}));
 it('splits a route into individual edges',()=>{
  const n=buildAreaNetwork([route('A',[[0,0],[10,0],[10,10]])]);
  expect(n.inputEdges).toBe(2);expect(n.edges).toHaveLength(2);expect(n.sharedEdges).toBe(0);
 });
 it('shares identical edges in opposite directions',()=>{
  const n=buildAreaNetwork([route('B',[[0,0],[10,0]]),route('A',[[10,0],[0,0]])]);
  expect(n.inputEdges).toBe(2);expect(n.sharedEdges).toBe(1);expect(n.edges[0].caseIds).toEqual(['A','B']);
 });
 it('keeps parallel paths separate',()=>{
  const n=buildAreaNetwork([route('A',[[0,0],[10,0]]),route('B',[[0,.01],[10,.01]])]);
  expect(n.edges).toHaveLength(2);expect(n.sharedEdges).toBe(0);
 });
 it('does not split geometric crossings',()=>expect(buildAreaNetwork([route('A',[[0,0],[10,10]]),route('B',[[0,10],[10,0]])]).edges).toHaveLength(2));
 it('ignores zero-length edges',()=>expect(buildAreaNetwork([route('A',[[0,0],[0,0],[10,0]])]).inputEdges).toBe(1));
 it('does not count repeated edges within one case as shared',()=>{
  const n=buildAreaNetwork([route('A',[[0,0],[10,0],[0,0]])]);
  expect(n.inputEdges).toBe(2);expect(n.edges).toHaveLength(1);expect(n.sharedEdges).toBe(0);
 });
 it('shares only the identical portion of two routes',()=>{
  const n=buildAreaNetwork([route('A',[[0,0],[10,0],[20,0]]),route('B',[[10,0],[20,0],[20,10]])]);
  expect(n.edges).toHaveLength(3);expect(n.sharedEdges).toBe(1);expect(n.inputEdges).toBe(4);
 });
 it('preserves existing coordinate rounding behavior',()=>expect(buildAreaNetwork([route('A',[[0,0],[10,0]]),route('B',[[0,.000001],[10,.000001]])]).sharedEdges).toBe(1));
});
