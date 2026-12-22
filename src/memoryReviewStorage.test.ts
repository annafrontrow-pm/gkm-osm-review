import {describe, expect, it} from 'vitest';
import {createMemoryReviewStorage} from './memoryReviewStorage';

describe('memory review storage', () => {
  it('starts empty and supports reading and writing', () => {
    const storage = createMemoryReviewStorage();

    expect(storage.getItem('review')).toBeNull();

    storage.setItem('review', 'first');
    expect(storage.getItem('review')).toBe('first');

    storage.setItem('review', 'second');
    expect(storage.getItem('review')).toBe('second');
  });

  it('isolates separate visitor sessions', () => {
    const first = createMemoryReviewStorage();
    const second = createMemoryReviewStorage();

    first.setItem('review', 'visitor-one');

    expect(second.getItem('review')).toBeNull();

    second.setItem('review', 'visitor-two');

    expect(first.getItem('review')).toBe('visitor-one');
    expect(second.getItem('review')).toBe('visitor-two');
  });

  it('does not access browser storage', () => {
    const storage = createMemoryReviewStorage();

    storage.setItem('gkm-area-review-v1:test', 'temporary');

    expect(storage.getItem('gkm-area-review-v1:test'))
      .toBe('temporary');
  });
});
