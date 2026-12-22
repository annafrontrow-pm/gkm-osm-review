import type {
  ReviewRecord,
  ReviewRecordType,
  ReviewPayload,
  ReviewChange
} from './reviewStore';

export type ReviewSnapshot = Record<
  ReviewRecordType,
  Record<string, ReviewPayload>
>;

const recordTypes: readonly ReviewRecordType[] = [
  'case_review',
  'area_review',
  'queue_entry'
];

function identity(record: {
  record_type: ReviewRecordType;
  record_id: string;
}): string {
  return JSON.stringify([
    record.record_type,
    record.record_id
  ]);
}

function clonePayload(
  payload: ReviewPayload
): ReviewPayload {
  return JSON.parse(JSON.stringify(payload));
}

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

export function equalJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;

  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, index) =>
        equalJson(value, b[index])
      );
  }

  if (!isObject(a) || !isObject(b)) return false;

  const keys = Object.keys(a);

  return keys.length === Object.keys(b).length &&
    keys.every(key =>
      Object.hasOwn(b, key) &&
      equalJson(a[key], b[key])
    );
}

export function createReviewSnapshot(
  records: readonly ReviewRecord[]
): ReviewSnapshot {
  const snapshot: ReviewSnapshot = {
    case_review: Object.create(null),
    area_review: Object.create(null),
    queue_entry: Object.create(null)
  };

  for (const record of records) {
    if (!record.deleted) {
      snapshot[record.record_type][record.record_id] =
        clonePayload(record.payload);
    }
  }

  return snapshot;
}

export function buildReviewChanges(
  confirmed: readonly ReviewRecord[],
  snapshot: ReviewSnapshot
): ReviewChange[] {
  const baseline = new Map(
    confirmed.map(record => [
      identity(record),
      record
    ])
  );

  const changes: ReviewChange[] = [];

  for (const record_type of recordTypes) {
    for (const [record_id, rawPayload] of
      Object.entries(snapshot[record_type])) {

      const payload = clonePayload(rawPayload);

      const previous = baseline.get(identity({
        record_type,
        record_id
      }));

      if (
        previous &&
        !previous.deleted &&
        equalJson(previous.payload, payload)
      ) {
        continue;
      }

      changes.push({
        record_type,
        record_id,
        expected_version: previous?.version ?? 0,
        payload
      });
    }
  }

  for (const record of confirmed) {
    if (record.deleted) continue;

    if (!Object.hasOwn(
      snapshot[record.record_type],
      record.record_id
    )) {
      changes.push({
        record_type: record.record_type,
        record_id: record.record_id,
        expected_version: record.version,
        deleted: true
      });
    }
  }

  return changes;
}

export function applySavedRecords(
  confirmed: readonly ReviewRecord[],
  saved: readonly ReviewRecord[]
): ReviewRecord[] {
  const records = new Map(
    confirmed.map(record => [
      identity(record),
      structuredClone(record)
    ])
  );

  for (const record of saved) {
    records.set(
      identity(record),
      structuredClone(record)
    );
  }

  return [...records.values()];
}
