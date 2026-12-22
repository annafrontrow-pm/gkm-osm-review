import {describe,it,expect} from 'vitest';
import {
  createReviewSnapshot,
  buildReviewChanges,
  applySavedRecords
} from './sharedReviewState';
import type {ReviewRecord} from './reviewStore';

const payload = {
  decision: 'NO_OSM_ACTION',
  reason: 'GKM_REFERENCE',
  comment: '',
  reviewer: ''
};

const area = {
  signature: 'signature-1',
  drafts: {},
  decisions: {},
  hidden: {},
  rejected: {},
  history: []
};

const queue = {
  status: 'approved',
  note: '',
  updatedAt: '2026-12-17T10:00:00Z',
  coordinates: [[1,2],[3,4]],
  highway: 'footway',
  surface: '',
  anchors: []
};

const row: ReviewRecord = {
  record_type: 'case_review',
  record_id: 'case-1',
  payload,
  version: 3,
  updated_at: '2026-12-17T10:00:00Z',
  updated_by: 'user-1',
  deleted: false
};

describe('shared review state', () => {
  it('hydrates all three review types', () => {
    const snapshot = createReviewSnapshot([
      row,
      {
        ...row,
        record_type: 'area_review',
        record_id: 'area-1',
        payload: area
      },
      {
        ...row,
        record_type: 'queue_entry',
        record_id: 'queue-1',
        payload: queue
      }
    ]);

    expect(snapshot.case_review['case-1'])
      .toEqual(payload);
    expect(snapshot.area_review['area-1'])
      .toEqual(area);
    expect(snapshot.queue_entry['queue-1'])
      .toEqual(queue);
  });

  it('excludes deleted records from visible data', () => {
    const snapshot = createReviewSnapshot([
      {...row, deleted: true, payload: {}}
    ]);

    expect(snapshot.case_review).toEqual({});
  });

  it('does not save unchanged records', () => {
    expect(buildReviewChanges(
      [row],
      createReviewSnapshot([row])
    )).toEqual([]);
  });

  it('creates new records with expected version zero', () => {
    const snapshot = createReviewSnapshot([]);

    snapshot.case_review['case-1'] = payload;

    expect(buildReviewChanges([], snapshot))
      .toEqual([{
        record_type: 'case_review',
        record_id: 'case-1',
        expected_version: 0,
        payload
      }]);
  });

  it('uses the last confirmed version for edits', () => {
    const snapshot = createReviewSnapshot([row]);

    snapshot.case_review['case-1'] = {
      ...payload,
      comment: 'Changed'
    };

    expect(buildReviewChanges([row], snapshot))
      .toEqual([{
        record_type: 'case_review',
        record_id: 'case-1',
        expected_version: 3,
        payload: {...payload, comment: 'Changed'}
      }]);
  });

  it('creates a versioned deletion', () => {
    const snapshot = createReviewSnapshot([row]);

    delete snapshot.case_review['case-1'];

    expect(buildReviewChanges([row], snapshot))
      .toEqual([{
        record_type: 'case_review',
        record_id: 'case-1',
        expected_version: 3,
        deleted: true
      }]);
  });

  it('does not delete an existing tombstone again', () => {
    const deleted = {
      ...row,
      deleted: true,
      payload: {}
    };

    expect(buildReviewChanges(
      [deleted],
      createReviewSnapshot([deleted])
    )).toEqual([]);
  });

  it('uses the tombstone version when recreating a record', () => {
    const deleted = {
      ...row,
      deleted: true,
      payload: {},
      version: 4
    };

    const snapshot = createReviewSnapshot([deleted]);

    snapshot.case_review['case-1'] = payload;

    expect(buildReviewChanges([deleted], snapshot))
      .toEqual([{
        record_type: 'case_review',
        record_id: 'case-1',
        expected_version: 4,
        payload
      }]);
  });

  it('ignores JSON object property ordering', () => {
    const snapshot = createReviewSnapshot([row]);

    snapshot.case_review['case-1'] = {
      reviewer: '',
      comment: '',
      reason: 'GKM_REFERENCE',
      decision: 'NO_OSM_ACTION'
    };

    expect(buildReviewChanges([row], snapshot))
      .toEqual([]);
  });

  it('does not mutate confirmed data through editable snapshots', () => {
    const snapshot = createReviewSnapshot([row]);

    snapshot.case_review['case-1'].comment =
      'Unsaved';

    expect(row.payload.comment).toBe('');
  });

  it('keeps area and queue changes in one batch', () => {
    const snapshot = createReviewSnapshot([]);

    snapshot.area_review['area-1'] = area;
    snapshot.queue_entry['queue-1'] = queue;

    const changes = buildReviewChanges([], snapshot);

    expect(changes).toHaveLength(2);
    expect(changes.map(c => c.record_type).sort())
      .toEqual(['area_review', 'queue_entry']);
  });

  it('distinguishes identical IDs in different record types', () => {
    const snapshot = createReviewSnapshot([row]);

    snapshot.queue_entry['case-1'] = queue;

    expect(buildReviewChanges([row], snapshot))
      .toEqual([{
        record_type: 'queue_entry',
        record_id: 'case-1',
        expected_version: 0,
        payload: queue
      }]);
  });

  it('advances confirmed versions after successful saves', () => {
    const saved = {
      ...row,
      version: 4,
      payload: {...payload, comment: 'Saved'}
    };

    const confirmed = applySavedRecords([row], [saved]);

    expect(confirmed).toEqual([saved]);
    expect(row.version).toBe(3);
  });

  it('preserves unrelated confirmed records', () => {
    const other = {...row, record_id: 'case-2'};
    const saved = {...row, version: 4};

    expect(applySavedRecords(
      [row, other],
      [saved]
    )).toEqual(expect.arrayContaining([saved, other]));
  });

  it('preserves confirmed deletion versions', () => {
    const deleted = {
      ...row,
      version: 4,
      deleted: true,
      payload: {}
    };

    const confirmed = applySavedRecords([row], [deleted]);

    expect(confirmed).toEqual([deleted]);
    expect(createReviewSnapshot(confirmed).case_review)
      .toEqual({});
  });
});
