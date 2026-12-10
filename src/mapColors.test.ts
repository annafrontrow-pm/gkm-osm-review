import {describe,it,expect} from 'vitest';
import {mapColors} from './mapColors';
describe('map colors',()=>{
  it('distinguishes selected corridors from ADD and other corridor states',()=>{
    const colors=[mapColors.addOverlap,mapColors.addSource,mapColors.corridor,mapColors.selectedCorridor,mapColors.secondaryCorridor,mapColors.mergePreview,mapColors.draft];
    expect(new Set(colors).size).toBe(colors.length);
  });
  it('uses the agreed yellow selection with dark outline',()=>{
    expect(mapColors.selectedCorridor).toBe('#facc15');
    expect(mapColors.selectionOutline).toBe('#333333');
  });
});
