import { describe, expect, it } from 'vitest';
import { addMatches, municipalityMatches, stopAreaMatches, qualityMatches, isComparable } from './filters';

describe('ADD filter', () => {
  it.each([true,false,null,undefined])('handles ADD value %s', value => {
    const c = { contains_add: value };
    expect(addMatches(c,'all')).toBe(true);
    expect(addMatches(c,'yes')).toBe(value === true);
    expect(addMatches(c,'no')).toBe(value === false);
    expect(addMatches(c,'unknown')).toBe(value == null);
  });
});

describe('municipality filter', () => {
  const c = { municipalities: [{number:'1480'},{number:'1481'}] };
  it('accepts an empty selection', () => expect(municipalityMatches(c,[])).toBe(true));
  it('matches either municipality', () => {
    expect(municipalityMatches(c,['1480'])).toBe(true);
    expect(municipalityMatches(c,['1481'])).toBe(true);
    expect(municipalityMatches(c,['1490','1481'])).toBe(true);
  });
  it('rejects unrelated municipalities', () => expect(municipalityMatches(c,['1490'])).toBe(false));
  it('does not classify known municipalities as unknown', () => expect(municipalityMatches(c,['UNKNOWN'])).toBe(false));
  it.each([{}, {municipalities:[]}])('handles missing municipalities %j', item => {
    expect(municipalityMatches(item,['UNKNOWN'])).toBe(true);
    expect(municipalityMatches(item,['1480'])).toBe(false);
    expect(municipalityMatches(item,[])).toBe(true);
  });
});

describe('stop area filter', () => {
  const c = { stop_areas:[{gid:'A'},{gid:'B'}] };
  it('accepts no selection', () => expect(stopAreaMatches({},'')).toBe(true));
  it('matches either area', () => {
    expect(stopAreaMatches(c,'A')).toBe(true);
    expect(stopAreaMatches(c,'B')).toBe(true);
  });
  it('rejects unrelated areas', () => expect(stopAreaMatches(c,'C')).toBe(false));
  it.each([{}, {stop_areas:[]}])('rejects missing areas for a specific selection %j', item => expect(stopAreaMatches(item,'A')).toBe(false));
});

describe('quality filter', () => {
  it.each(['HIGH_GEOMETRY_AGREEMENT','PARTIAL_GEOMETRY_AGREEMENT','LOW_GEOMETRY_AGREEMENT'])('recognizes comparable category %s', quality_category => {
    const c = {quality_category};
    expect(isComparable(c)).toBe(true);
    expect(qualityMatches(c,quality_category)).toBe(true);
    expect(qualityMatches(c,'ALL')).toBe(true);
    expect(qualityMatches(c,'NO_OSM_ROUTE')).toBe(false);
  });
  it.each(['TIME_ONLY_NO_GKM_GEOMETRY','NO_CURRENT_ENDPOINTS','NO_OSM_ROUTE','GEOMETRY_NOT_COMPARABLE','',undefined])('recognizes noncomparable category %s', quality_category => {
    const c = {quality_category};
    expect(isComparable(c)).toBe(false);
    expect(qualityMatches(c,'ALL')).toBe(true);
    expect(qualityMatches(c,'HIGH_GEOMETRY_AGREEMENT')).toBe(false);
  });
});
