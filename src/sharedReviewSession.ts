import type {
  ReviewStore,
  ReviewRecord,
  ReviewChange
} from './reviewStore';

import {
  createReviewSnapshot,
  buildReviewChanges,
  applySavedRecords,
  equalJson,
  type ReviewSnapshot
} from './sharedReviewState';

export type SharedReviewStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'saving'
  | 'load-error'
  | 'save-error';

export type SharedReviewState = {
  recoveryRevision?: number;
  status: SharedReviewStatus;
  snapshot: ReviewSnapshot;
  dirty: boolean;
  error: string | null;
  errorCode: string | null;
};

export type ReviewRecoveryPackage = {
  schemaVersion: 1;
  createdAt: string;
  changes: ReviewChange[];
};

export interface SharedReviewSession {
  close?(): void;
  createRecoveryPackage(): ReviewRecoveryPackage;
  reloadForRecovery(): Promise<boolean>;
  getState(): SharedReviewState;
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  sync(): Promise<void>;
  pinArea(area: string | null): void;
  update(change: (snapshot: ReviewSnapshot) => void): void;
  flush(): Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error);
}

function errorCode(error: unknown): string {
  if (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }

  return 'unknown';
}

export function createSharedReviewSession(
  store: ReviewStore
): SharedReviewSession {
  let closed=false;
  let confirmed: ReviewRecord[] = [];

  let state: SharedReviewState = {
    status: 'idle',
    snapshot: createReviewSnapshot([]),
    dirty: false,
    error: null,
    errorCode: null
  };

  const listeners = new Set<() => void>();

  let activeLoad: Promise<void> | null = null;
  let activeSave: Promise<void> | null = null;
  let recovering = false;
  let activeSync: Promise<void> | null = null;
  let pinnedArea: string | null = null;

  function publish(
    changes: Partial<SharedReviewState>
  ): void {
    state = {...state, ...changes};

    for (const listener of [...listeners]) {
      listener();
    }
  }

  function isDirty(
    snapshot: ReviewSnapshot
  ): boolean {
    return buildReviewChanges(
      confirmed,
      snapshot
    ).length > 0;
  }

  function load(): Promise<void> {
    if (closed) return Promise.resolve();
    if (activeLoad) return activeLoad;

    if (
      state.dirty ||
      activeSync ||
      recovering ||
      activeSave ||
      state.status === 'save-error'
    ) {
      return Promise.resolve();
    }

    publish({
      status: 'loading',
      error: null,
      errorCode: null
    });

    const operation = (async () => {
      try {
        const records = await store.load();

        confirmed = structuredClone(records);

        publish({
          status: 'ready',
          snapshot: createReviewSnapshot(confirmed),
          dirty: false,
          error: null,
          errorCode: null
        });
      } catch (error) {
        publish({
          status: 'load-error',
          error: errorMessage(error),
          errorCode: errorCode(error)
        });
      }
    })();

    activeLoad = operation.finally(() => {
      activeLoad = null;
    });

    return activeLoad;
  }

  function update(
    change: (snapshot: ReviewSnapshot) => void
  ): void {
    if(closed) throw Error('Sessionen är stängd.');
    if (
      state.status !== 'ready' &&
      state.status !== 'saving' &&
      state.status !== 'save-error'
    ) {
      throw new Error(
        'Granskningarna måste läsas in innan de kan ändras.'
      );
    }

    if (state.errorCode === 'access') throw Error('Behörighet saknas.');
    const snapshot = structuredClone(state.snapshot);

    change(snapshot);

    const previous = state.snapshot;

    const recordTypes = [
      'case_review',
      'area_review',
      'queue_entry'
    ] as const;

    let changed = false;

    for (const type of recordTypes) {
      if (equalJson(previous[type], snapshot[type])) {
        snapshot[type] = previous[type];
      } else {
        changed = true;
      }
    }

    if (!changed) return;

    publish({
      snapshot,
      dirty: isDirty(snapshot)
    });
  }

  function createRecoveryPackage(): ReviewRecoveryPackage {
    return {
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      changes: structuredClone(
        buildReviewChanges(confirmed,state.snapshot)
      )
    };
  }

  async function reloadForRecovery(): Promise<boolean> {
    if (
      closed ||
      recovering ||
      activeSync ||
      activeLoad ||
      activeSave ||
      state.status !== 'save-error'
    ) {
      return false;
    }

    recovering = true;
    const previous = state;

    try {
      const records = await store.load();

      if (state !== previous) {
        return false;
      }

      const nextConfirmed = structuredClone(records);
      const nextSnapshot = createReviewSnapshot(nextConfirmed);

      pinnedArea = null;
      confirmed = nextConfirmed;

      publish({
        recoveryRevision: (previous.recoveryRevision ?? 0) + 1,
        status: 'ready',
        snapshot: nextSnapshot,
        dirty: false,
        error: null,
        errorCode: null
      });

      return true;
    } catch {
      return false;
    } finally {
      recovering = false;
    }
  }

  function sync(): Promise<void> {
    if (closed || state.errorCode === 'access') return Promise.resolve();
    if (activeSync) return activeSync;
    if (activeLoad || activeSave || recovering || state.status !== 'ready') {
      return Promise.resolve();
    }

    let complete!: () => void;
    const operation = new Promise<void>(resolve => { complete = resolve; });
    activeSync = operation;

    void (async () => {
      let next: Partial<SharedReviewState> = {};
      try {
        const records = await store.load();
        const key = (record: {record_type: string; record_id: string}) =>
          JSON.stringify([record.record_type, record.record_id]);
        const remote = new Map(records.map(record => [key(record), record]));
        // A missing or older known record is not a trustworthy refresh.
        for (const previous of confirmed) {
          const current = remote.get(key(previous));
          if (!current || current.version < previous.version ||
              (current.version === previous.version && !equalJson(current, previous))) {
            throw new Error('Ofullständig eller inaktuell synkronisering.');
          }
        }

        const pending = buildReviewChanges(confirmed, state.snapshot);
        if (pending.some(change =>
          (remote.get(key(change))?.version ?? 0) !== change.expected_version
        )) {
          next = {
            status: 'save-error',
            dirty: true,
            errorCode: 'conflict',
            error: 'En annan användare har ändrat en post som du redigerar.'
          };
        } else {
          // Keep the open editor's original version until it is closed.
          const pinned = (record: ReviewRecord) => record.record_type === 'area_review' && record.record_id === pinnedArea;
          const nextConfirmed = structuredClone([...records.filter(record => !pinned(record)), ...confirmed.filter(pinned)]);
          const snapshot = createReviewSnapshot(nextConfirmed);
          for (const change of pending) {
            const collection = snapshot[change.record_type];
            if (change.deleted) delete collection[change.record_id];
            else collection[change.record_id] = structuredClone(change.payload);
          }
          for (const type of ['case_review','area_review','queue_entry'] as const) {
            if (equalJson(snapshot[type], state.snapshot[type])) {
              snapshot[type] = state.snapshot[type];
            }
          }
          const dirty = buildReviewChanges(nextConfirmed, snapshot).length > 0;
          confirmed = nextConfirmed;
          next = {snapshot: equalJson(snapshot, state.snapshot) ? state.snapshot : snapshot,
            dirty, error: null, errorCode: null};
        }
      } catch (error) {
        next = {error: errorMessage(error), errorCode: errorCode(error)};
        // A pending flush must not retry under a revoked identity.
        if (next.errorCode === 'access' && state.dirty) next.status = 'save-error';
      } finally {
        activeSync = null;
        if (Object.entries(next).some(([k,v]) => state[k as keyof SharedReviewState] !== v)) {
          publish(next);
        }
        complete();
      }
    })();
    return operation;
  }

  function flush(): Promise<void> {
    if (closed) return Promise.resolve();
    if (activeSync) return activeSync.then(() => flush());
    if (activeSave) return activeSave;

    if (
      state.status !== 'ready' ||
      !state.dirty
    ) {
      return Promise.resolve();
    }

    const changes = buildReviewChanges(
      confirmed,
      state.snapshot
    );

    if (!changes.length) {
      publish({dirty: false});
      return Promise.resolve();
    }

    if (changes.length > 100) {
      publish({
        status: 'save-error',
        errorCode: 'batch-too-large',
        error:
          'Ändringen omfattar fler än 100 poster och kan inte sparas atomärt.'
      });

      return Promise.resolve();
    }

    let complete!: () => void;

    const operation = new Promise<void>(resolve => {
      complete = resolve;
    });

    activeSave = operation;

    publish({
      status: 'saving',
      error: null,
      errorCode: null
    });

    void (async () => {
      try {
        const saved = await store.save(changes);

        confirmed = applySavedRecords(
          confirmed,
          saved
        );
      } catch (error) {
        activeSave = null;

        publish({
          status: 'save-error',
          dirty: true,
          error: errorMessage(error),
          errorCode: errorCode(error)
        });

        complete();
        return;
      }

      activeSave = null;

      publish({
        status: 'ready',
        dirty: isDirty(state.snapshot),
        error: null,
        errorCode: null
      });

      complete();
    })();

    return operation;
  }

  return {
    close(){closed=true;},
    createRecoveryPackage,
    reloadForRecovery,
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },

    load,
    sync,
    pinArea(area) { pinnedArea = area; },
    update,
    flush
  };
}
