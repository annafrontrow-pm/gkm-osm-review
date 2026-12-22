import {describe,it,expect,vi} from 'vitest';
import {createSharedReviewSession} from './sharedReviewSession';
import type {ReviewStore,ReviewRecord} from './reviewStore';

const payload = {
  decision: 'NO_OSM_ACTION',
  reason: 'GKM_REFERENCE',
  comment: '',
  reviewer: ''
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

function fixture() {
  const store = {
    load: vi.fn<ReviewStore['load']>()
      .mockResolvedValue([row]),
    save: vi.fn<ReviewStore['save']>()
      .mockImplementation(async changes =>
        changes.map(change => ({
          ...row,
          record_type: change.record_type,
          record_id: change.record_id,
          payload: change.deleted ? {} : change.payload!,
          version: change.expected_version + 1,
          deleted: change.deleted === true
        }))
      )
  };

  return {
    store,
    session: createSharedReviewSession(store)
  };
}

describe('shared review session', () => {
  it('starts without allowing edits or writes', async () => {
    const {session,store} = fixture();

    expect(session.getState().status).toBe('idle');

    expect(() => session.update(snapshot => {
      snapshot.case_review['case-1'] = payload;
    })).toThrow();

    await session.flush();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('loads confirmed records before editing', async () => {
    const {session} = fixture();

    await session.load();

    expect(session.getState().status).toBe('ready');
    expect(session.getState().snapshot.case_review['case-1'])
      .toEqual(payload);
    expect(session.getState().dirty).toBe(false);
  });

  it('does not allow writes after failed initial load', async () => {
    const {session,store} = fixture();
    store.load.mockRejectedValueOnce(Error('Offline'));

    await session.load();

    expect(session.getState().status).toBe('load-error');

    expect(() => session.update(snapshot => {
      snapshot.case_review['case-1'] = payload;
    })).toThrow();

    await session.flush();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('allows retrying a failed initial load', async () => {
    const {session,store} = fixture();
    store.load.mockRejectedValueOnce(Error('Offline'));

    await session.load();
    await session.load();

    expect(session.getState().status).toBe('ready');
  });

  it('marks edits as unsaved until confirmed', async () => {
    const {session,store} = fixture();
    await session.load();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Edited';
    });

    expect(session.getState().dirty).toBe(true);
    expect(store.save).not.toHaveBeenCalled();

    await session.flush();

    expect(session.getState().dirty).toBe(false);
    expect(session.getState().status).toBe('ready');
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(store.save.mock.calls[0][0][0])
      .toMatchObject({
        expected_version: 3,
        payload: {...payload,comment:'Edited'}
      });
  });

  it('does not write unchanged data', async () => {
    const {session,store} = fixture();
    await session.load();
    await session.flush();

    expect(store.save).not.toHaveBeenCalled();
  });

  it('uses the newly confirmed version for the next edit', async () => {
    const {session,store} = fixture();
    await session.load();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'First';
    });
    await session.flush();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Second';
    });
    await session.flush();

    expect(store.save.mock.calls[1][0][0])
      .toMatchObject({
        expected_version: 4,
        payload: {...payload,comment:'Second'}
      });
  });

  it('preserves edits made during an ongoing save', async () => {
    const {session,store} = fixture();
    await session.load();

    let confirm!: (records: ReviewRecord[]) => void;

    store.save.mockImplementationOnce(() =>
      new Promise(resolve => {confirm = resolve;})
    );

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'First';
    });

    const pending = session.flush();

    expect(session.getState().status).toBe('saving');

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Second';
    });

    confirm([{
      ...row,
      version: 4,
      payload: {...payload,comment:'First'}
    }]);

    await pending;

    expect(session.getState().dirty).toBe(true);
    expect(session.getState().snapshot.case_review['case-1'].comment)
      .toBe('Second');

    await session.flush();

    expect(store.save.mock.calls[1][0][0])
      .toMatchObject({
        expected_version: 4,
        payload: {...payload,comment:'Second'}
      });

    expect(session.getState().dirty).toBe(false);
  });

  it('never starts parallel saves', async () => {
    const {session,store} = fixture();
    await session.load();

    let confirm!: (records: ReviewRecord[]) => void;

    store.save.mockImplementationOnce(() =>
      new Promise(resolve => {confirm = resolve;})
    );

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Edited';
    });

    const first = session.flush();
    const second = session.flush();

    expect(store.save).toHaveBeenCalledTimes(1);

    confirm([{
      ...row,
      version: 4,
      payload: {...payload,comment:'Edited'}
    }]);

    await Promise.all([first,second]);

    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it.each(['conflict','write-uncertain','access'])(
    'preserves edits and blocks automatic retries after %s',
    async code => {
      const {session,store} = fixture();
      await session.load();

      store.save.mockRejectedValueOnce(
        Object.assign(Error('Save failed'),{code})
      );

      session.update(snapshot => {
        snapshot.case_review['case-1'].comment = 'Keep me';
      });

      await session.flush();

      expect(session.getState().status).toBe('save-error');
      expect(session.getState().errorCode).toBe(code);
      expect(session.getState().dirty).toBe(true);
      expect(session.getState().snapshot.case_review['case-1'].comment)
        .toBe('Keep me');

      await session.flush();

      expect(store.save).toHaveBeenCalledTimes(1);
    }
  );

  it('does not replace unsaved edits by reloading', async () => {
    const {session,store} = fixture();
    await session.load();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Unsaved';
    });

    await session.load();

    expect(store.load).toHaveBeenCalledTimes(1);
    expect(session.getState().snapshot.case_review['case-1'].comment)
      .toBe('Unsaved');
  });

  it('rejects oversized batches without splitting them', async () => {
    const {session,store} = fixture();
    await session.load();

    session.update(snapshot => {
      for(let i=0;i<101;i++){
        snapshot.case_review['new-'+i] = {...payload};
      }
    });

    await session.flush();

    expect(store.save).not.toHaveBeenCalled();
    expect(session.getState().dirty).toBe(true);
    expect(session.getState().status).toBe('save-error');
  });

  it('notifies subscribers about state changes', async () => {
    const {session} = fixture();
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);

    await session.load();

    expect(listener).toHaveBeenCalled();

    unsubscribe();
    listener.mockClear();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Edited';
    });

    expect(listener).not.toHaveBeenCalled();
  });

  it('does not partially apply a failed update', async () => {
    const {session} = fixture();
    await session.load();

    expect(() => session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Partial';
      throw Error('Interrupted');
    })).toThrow();

    expect(session.getState().dirty).toBe(false);
    expect(session.getState().snapshot.case_review['case-1'])
      .toEqual(payload);
  });
});

describe('shared review snapshot stability', () => {
  it('does not publish an unchanged update', async () => {
    const {session,store} = fixture();
    await session.load();

    const before = session.getState();
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);

    session.update(() => {});

    expect(session.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();

    await session.flush();
    expect(store.save).not.toHaveBeenCalled();

    unsubscribe();
  });

  it('preserves references to unchanged collections', async () => {
    const {session} = fixture();
    await session.load();

    const before = session.getState().snapshot;

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Edited';
    });

    const after = session.getState().snapshot;

    expect(after).not.toBe(before);
    expect(after.case_review).not.toBe(before.case_review);
    expect(after.queue_entry).toBe(before.queue_entry);
    expect(after.area_review).toBe(before.area_review);

    expect(before.case_review['case-1'].comment).toBe('');
    expect(after.case_review['case-1'].comment).toBe('Edited');
    expect(session.getState().dirty).toBe(true);
  });

  it('ignores replacement with equivalent content', async () => {
    const {session,store} = fixture();
    await session.load();

    const before = session.getState();
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);

    session.update(snapshot => {
      snapshot.case_review = {
        'case-1': {
          reviewer: '',
          comment: '',
          reason: 'GKM_REFERENCE',
          decision: 'NO_OSM_ACTION'
        }
      };
    });

    expect(session.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();

    await session.flush();
    expect(store.save).not.toHaveBeenCalled();

    unsubscribe();
  });
});

describe('shared review save continuation', () => {
  it('allows a subscriber to flush pending edits when a save completes', async () => {
    const {session,store} = fixture();
    await session.load();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'First';
    });

    const firstSave = session.flush();

    session.update(snapshot => {
      snapshot.case_review['case-1'].comment = 'Second';
    });

    let followUp: Promise<void> | undefined;

    const unsubscribe = session.subscribe(() => {
      const state = session.getState();

      if (
        state.status === 'ready' &&
        state.dirty &&
        !followUp
      ) {
        followUp = session.flush();
      }
    });

    await firstSave;
    await followUp;

    unsubscribe();

    expect(store.save).toHaveBeenCalledTimes(2);

    expect(store.save.mock.calls[1][0][0])
      .toMatchObject({
        expected_version: 4,
        payload: {...payload,comment:'Second'}
      });

    expect(session.getState().dirty).toBe(false);
    expect(session.getState().status).toBe('ready');
  });
});

describe('shared review recovery', () => {
  it('creates a recovery package containing only pending changes', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Unsaved work';
    });

    const recovery=session.createRecoveryPackage();

    expect(recovery).toMatchObject({
      schemaVersion:1,
      changes:[{
        record_type:'case_review',
        record_id:'case-1',
        expected_version:3,
        payload:{
          ...payload,
          comment:'Unsaved work'
        }
      }]
    });

    expect(recovery.changes).toHaveLength(1);
    expect(store.save).not.toHaveBeenCalled();
    expect(session.getState().dirty).toBe(true);
  });

  it('creates an independent recovery package', async () => {
    const {session}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='First';
    });

    const recovery=session.createRecoveryPackage();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Second';
    });

    expect(recovery.changes[0].payload?.comment)
      .toBe('First');
  });

  it('preserves pending work when recovery reload fails', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Unsaved work';
    });

    store.save.mockRejectedValueOnce(
      Object.assign(Error('Conflict'),{code:'conflict'})
    );

    await session.flush();

    store.load.mockRejectedValueOnce(
      Error('Connection unavailable')
    );

    const recovered=await session.reloadForRecovery();

    expect(recovered).toBe(false);
    expect(session.getState().status).toBe('save-error');
    expect(session.getState().dirty).toBe(true);

    expect(
      session.getState().snapshot.case_review['case-1'].comment
    ).toBe('Unsaved work');
  });

  it('accepts the latest confirmed records after explicit recovery', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='My work';
    });

    store.save.mockRejectedValueOnce(
      Object.assign(Error('Conflict'),{code:'conflict'})
    );

    await session.flush();

    const recovery=session.createRecoveryPackage();

    store.load.mockResolvedValueOnce([{
      ...row,
      version:4,
      payload:{...payload,comment:'Colleague work'}
    }]);

    expect(await session.reloadForRecovery()).toBe(true);

    expect(session.getState().status).toBe('ready');
    expect(session.getState().dirty).toBe(false);

    expect(
      session.getState().snapshot.case_review['case-1'].comment
    ).toBe('Colleague work');

    expect(recovery.changes[0].payload?.comment)
      .toBe('My work');

    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it('does not discard changes during an ongoing save', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Pending';
    });

    const saving=session.flush();

    expect(await session.reloadForRecovery()).toBe(false);

    await saving;

    expect(store.load).toHaveBeenCalledTimes(1);
  });
});

describe('recovery concurrency', () => {
  it('preserves edits made during recovery reload', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='First edit';
    });

    store.save.mockRejectedValueOnce(
      Object.assign(Error('Conflict'),{code:'conflict'})
    );

    await session.flush();

    let release!:(records:typeof row[])=>void;

    store.load.mockImplementationOnce(
      ()=>new Promise(resolve=>{release=resolve;})
    );

    const recovering=session.reloadForRecovery();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Second edit';
    });

    release([{
      ...row,
      version:4,
      payload:{...payload,comment:'Colleague edit'}
    }]);

    expect(await recovering).toBe(false);
    expect(session.getState().status).toBe('save-error');
    expect(session.getState().dirty).toBe(true);

    expect(
      session.getState().snapshot.case_review['case-1'].comment
    ).toBe('Second edit');

    expect(
      session.createRecoveryPackage().changes[0].payload?.comment
    ).toBe('Second edit');

    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it('blocks overlapping recovery reloads', async () => {
    const {session,store}=fixture();
    await session.load();

    session.update(snapshot=>{
      snapshot.case_review['case-1'].comment='Pending';
    });

    store.save.mockRejectedValueOnce(
      Object.assign(Error('Conflict'),{code:'conflict'})
    );

    await session.flush();

    let release!:(records:typeof row[])=>void;

    store.load.mockImplementationOnce(
      ()=>new Promise(resolve=>{release=resolve;})
    );

    const first=session.reloadForRecovery();

    expect(await session.reloadForRecovery()).toBe(false);
    expect(store.load).toHaveBeenCalledTimes(2);

    release([row]);

    expect(await first).toBe(true);
    expect(session.getState().status).toBe('ready');
    expect(session.getState().dirty).toBe(false);
  });
});

describe('shared review synchronization', () => {
  it('refreshes remote edits, additions and deletions without writing', async () => {
    const {session,store}=fixture();
    await session.load();
    store.load.mockResolvedValueOnce([
      {...row,version:4,payload:{...payload,comment:'Remote'}},
      {...row,record_id:'case-2',version:1}
    ]);
    await session.sync();
    expect(session.getState().snapshot.case_review['case-1'].comment).toBe('Remote');
    expect(session.getState().snapshot.case_review['case-2']).toEqual(payload);
    store.load.mockResolvedValueOnce([
      {...row,version:5,deleted:true,payload:{}},
      {...row,record_id:'case-2',version:1}
    ]);
    await session.sync();
    expect(session.getState().snapshot.case_review['case-1']).toBeUndefined();
    expect(session.getState().dirty).toBe(false);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('preserves unrelated pending edits and their expected version', async () => {
    const {session,store}=fixture();
    await session.load();
    session.update(s=>{s.case_review['case-1'].comment='Local';});
    store.load.mockResolvedValueOnce([row,{...row,record_id:'case-2',version:1}]);
    await session.sync();
    expect(session.getState().snapshot.case_review['case-1'].comment).toBe('Local');
    expect(session.getState().snapshot.case_review['case-2']).toEqual(payload);
    expect(session.createRecoveryPackage().changes).toMatchObject([
      {record_id:'case-1',expected_version:3,payload:{comment:'Local'}}
    ]);
    await session.flush();
    expect(store.save.mock.calls[0][0]).toHaveLength(1);
  });

  it('preserves pending work and blocks writes on conflicting remote edits', async () => {
    const {session,store}=fixture();
    await session.load();
    session.update(s=>{s.case_review['case-1'].comment='Local';});
    store.load.mockResolvedValueOnce([{...row,version:4,payload:{...payload,comment:'Remote'}}]);
    await session.sync();
    expect(session.getState()).toMatchObject({status:'save-error',errorCode:'conflict',dirty:true});
    expect(session.getState().snapshot.case_review['case-1'].comment).toBe('Local');
    expect(session.createRecoveryPackage().changes[0].expected_version).toBe(3);
    await session.flush();
    expect(store.save).not.toHaveBeenCalled();
  });

  it('preserves edits made while a refresh is in flight and deduplicates reads', async () => {
    const {session,store}=fixture();
    await session.load();
    let resolve!: (records:ReviewRecord[])=>void;
    store.load.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    const first=session.sync();
    const second=session.sync();
    session.update(s=>{s.case_review['case-1'].comment='During refresh';});
    expect(store.load).toHaveBeenCalledTimes(2);
    resolve([row,{...row,record_id:'case-2',version:1}]);
    await Promise.all([first,second]);
    expect(session.getState().snapshot.case_review['case-1'].comment).toBe('During refresh');
    expect(session.getState().snapshot.case_review['case-2']).toEqual(payload);
    expect(session.getState().dirty).toBe(true);
  });

  it('keeps existing data and pending edits after a failed refresh', async () => {
    const {session,store}=fixture();
    await session.load();
    session.update(s=>{s.case_review['case-1'].comment='Keep';});
    store.load.mockRejectedValueOnce(Error('Offline'));
    await session.sync();
    expect(session.getState().snapshot.case_review['case-1'].comment).toBe('Keep');
    expect(session.getState().dirty).toBe(true);
    expect(session.getState().status).toBe('ready');
  });

  it('does not refresh while a save is in flight', async () => {
    const {session,store}=fixture();
    await session.load();
    let resolve!: (records:ReviewRecord[])=>void;
    store.save.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
    session.update(s=>{s.case_review['case-1'].comment='Saving';});
    const pending=session.flush();
    await session.sync();
    expect(store.load).toHaveBeenCalledTimes(1);
    resolve([{...row,version:4,payload:{...payload,comment:'Saving'}}]);
    await pending;
  });
});

it('pins only the open area and preserves ordinary geometry edits on conflict', async()=>{
  const {store,session}=fixture();
  const area=(record_id:string,version:number):ReviewRecord=>({
    ...row,record_type:'area_review',record_id,version,
    payload:{drafts:{0:{coordinates:[[0,0],[version,2]]}}}
  });
  store.load.mockResolvedValue([area('A',1),area('B',1)]);
  await session.load();
  session.pinArea('A');
  store.load.mockResolvedValue([area('A',2),area('B',2)]);
  await session.sync();
  expect(session.getState().snapshot.area_review).toEqual({A:area('A',1).payload,B:area('B',2).payload});
  session.pinArea('B');
  store.load.mockResolvedValue([area('A',2),area('B',3)]);
  await session.sync();
  expect(session.getState().snapshot.area_review).toEqual({A:area('A',2).payload,B:area('B',2).payload});
  session.update(s=>{s.area_review.B=area('B',9).payload});
  store.save.mockRejectedValueOnce(Object.assign(Error('conflict'),{code:'conflict'}));
  await session.flush();
  const expected={record_type:'area_review',record_id:'B',expected_version:2,payload:area('B',9).payload};
  expect(store.save).toHaveBeenCalledWith([expect.objectContaining(expected)]);
  expect(session.createRecoveryPackage().changes).toMatchObject([expected]);
  expect(await session.reloadForRecovery()).toBe(true);
  expect(session.getState().snapshot.area_review.B).toEqual(area('B',3).payload);
  store.load.mockResolvedValue([area('A',2),area('B',4)]);
  await session.sync();
  expect(session.getState().snapshot.area_review.B).toEqual(area('B',4).payload);
});

it('does not reopen a revoked review or send pending work after another refresh',async()=>{
  const {store,session}=fixture();
  await session.load();
  store.load.mockRejectedValueOnce(Object.assign(Error('revoked'),{code:'access'}));
  await session.sync();
  expect(session.getState().errorCode).toBe('access');
  store.load.mockRejectedValueOnce(Error('offline'));
  await session.sync();
  expect(session.getState().errorCode).toBe('access');
  expect(()=>session.update(s=>{delete s.case_review['case-1']})).toThrow();
  expect(store.save).not.toHaveBeenCalled();
});

it('retains recoverable edits made while access is being revoked',async()=>{
  const {store,session}=fixture();
  await session.load();
  store.load.mockRejectedValueOnce(Object.assign(Error('revoked'),{code:'access'}));
  const refresh=session.sync();
  session.update(s=>{s.case_review['case-1'].comment='Local edit'});
  await Promise.all([refresh,session.flush()]);
  expect(session.getState()).toMatchObject({status:'save-error',errorCode:'access',dirty:true});
  expect(session.createRecoveryPackage().changes).toMatchObject([
    {expected_version:3,payload:{comment:'Local edit'}}
  ]);
  expect(store.save).not.toHaveBeenCalled();
});
