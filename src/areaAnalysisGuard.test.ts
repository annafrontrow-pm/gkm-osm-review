import {describe,it,expect} from 'vitest';
import {createAreaAnalysisGuard} from './areaAnalysisGuard';

describe('area analysis guard',()=>{
  it('accepts the current request',()=>{
    const guard=createAreaAnalysisGuard();
    expect(guard.isCurrent(guard.begin())).toBe(true);
  });
  it('rejects an older request after another starts',()=>{
    const guard=createAreaAnalysisGuard();
    const first=guard.begin();
    const second=guard.begin();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
  });
  it('invalidates pending results on area or perspective change',()=>{
    const guard=createAreaAnalysisGuard();
    const first=guard.begin();
    guard.invalidate();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(guard.begin())).toBe(true);
  });
});
