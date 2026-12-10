import {describe,it,expect} from 'vitest';
import {osmNodeMarkers} from './osmNodeMarkers';
describe('osmNodeMarkers',()=>{
 it('deduplicates shared nodes and retains all parent way IDs',()=>{
  expect(osmNodeMarkers([{wayId:'10',coordinates:[[1,2],[3,4]],nodeIds:[100,200]},{wayId:'20',coordinates:[[3,4],[5,6]],nodeIds:[200,300]}])).toEqual([{id:'100',coordinates:[1,2],wayIds:['10']},{id:'200',coordinates:[3,4],wayIds:['10','20']},{id:'300',coordinates:[5,6],wayIds:['20']}]);
 });
 it('ignores ways with missing or mismatched node IDs',()=>{
  expect(osmNodeMarkers([{wayId:'10',coordinates:[[1,2],[3,4]],nodeIds:[100]},{wayId:'20',coordinates:[[1,2]],nodeIds:null}])).toEqual([]);
 });
 it('excludes conflicting coordinates for the same node ID',()=>{
  expect(osmNodeMarkers([{wayId:'10',coordinates:[[1,2]],nodeIds:[100]},{wayId:'20',coordinates:[[3,4]],nodeIds:[100]}])).toEqual([]);
 });
});
