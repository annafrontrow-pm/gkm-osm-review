import { describe, expect, it } from 'vitest';
import { metricForRaw, ratioForMode, classifyForMode, isDeviationForMode } from './comparison';

const sample = { severity_band: 'LONGER', otp_60_length_ratio: 1.5, details: { duration_seconds: 100, otp_duration_s: 80 } };

describe('comparison modes', () => {
  it('uses the stored distance ratio and severity', () => {
    expect(ratioForMode(sample, 'distance')).toBe(1.5);
    expect(classifyForMode(sample, 'distance')).toBe('LONGER');
    expect(isDeviationForMode(sample, 'distance')).toBe(true);
  });
  it('uses reported durations independently of distance', () => {
    expect(ratioForMode(sample, 'time')).toBe(0.8);
    expect(classifyForMode(sample, 'time')).toBe('SLIGHTLY_SHORT');
    expect(isDeviationForMode(sample, 'time')).toBe(false);
  });
  it.each([
    [49, 'VERY_SHORT', true],
    [50, 'MODERATELY_SHORT', true],
    [74, 'MODERATELY_SHORT', true],
    [75, 'SLIGHTLY_SHORT', false],
    [89, 'SLIGHTLY_SHORT', false],
    [90, 'SIMILAR', false],
    [100, 'SIMILAR', false],
    [110, 'SIMILAR', false],
    [111, 'LONGER', true],
  ] as const)('classifies %s seconds relative to 100 seconds', (seconds, category, deviation) => {
    const c = { ...sample, details: { duration_seconds: 100, otp_duration_s: seconds } };
    expect(classifyForMode(c, 'time')).toBe(category);
    expect(isDeviationForMode(c, 'time')).toBe(deviation);
  });
  it.each(['NO_ROUTE', 'NOT_ELIGIBLE'])('preserves %s in time mode', severity_band => {
    const c = { ...sample, severity_band };
    expect(classifyForMode(c, 'time')).toBe(severity_band);
    expect(isDeviationForMode(c, 'time')).toBe(false);
  });
  it.each([null, '', 'invalid', -1, 0, Infinity])('rejects unusable duration %s in either source', value => {
    for (const details of [
      { duration_seconds: value, otp_duration_s: 80 },
      { duration_seconds: 100, otp_duration_s: value },
    ]) {
      const c = { ...sample, details };
      expect(ratioForMode(c, 'time')).toBeNull();
      expect(classifyForMode(c, 'time')).toBe('OTHER');
      expect(isDeviationForMode(c, 'time')).toBe(false);
    }
  });
  it('handles missing details and missing distance ratio', () => {
    const c = { severity_band: 'OTHER', otp_60_length_ratio: null };
    expect(ratioForMode(c, 'distance')).toBeNull();
    expect(ratioForMode(c, 'time')).toBeNull();
    expect(classifyForMode(c, 'time')).toBe('OTHER');
  });
});

describe('metric parsing', () => {
  it.each([null, undefined, '', 'invalid', -1, NaN, Infinity])('rejects %s', value => {
    expect(metricForRaw(value)).toBeNull();
  });
  it.each([[0, 0], ['0', 0], ['12.5', 12.5], [100, 100]])('parses %s', (value, expected) => {
    expect(metricForRaw(value)).toBe(expected);
  });
});
