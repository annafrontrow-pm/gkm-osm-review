import {describe,it,expect} from 'vitest';
import {dismissOtherCorridors} from './areaBulkDecisions';

describe('dismissOtherCorridors',()=>{
  it('rejects only visible unreviewed corridors',()=>{
    expect(dismissOtherCorridors([0,1,2,3],{0:'keep',2:'reject'})).toEqual({0:'keep',1:'reject',2:'reject',3:'reject'});
  });
  it('requires a retained corridor in the current area',()=>{
    expect(dismissOtherCorridors([0,1],{})).toEqual({});
    expect(dismissOtherCorridors([0,1],{5:'keep'})).toEqual({5:'keep'});
  });
  it('leaves merged or otherwise excluded corridors unchanged',()=>{
    expect(dismissOtherCorridors([0,2],{0:'keep'})).toEqual({0:'keep',2:'reject'});
  });
  it('does not mutate the previous decisions, allowing undo',()=>{
    const previous={0:'keep'} as const;
    dismissOtherCorridors([0,1],previous);
    expect(previous).toEqual({0:'keep'});
  });
});
