import {describe,it,expect,vi} from 'vitest';
import {createSharedReviewSession} from './sharedReviewSession';
import {readSharedAreaReview,saveSharedAreaReview} from './sharedAreaReviewStorage';
import type {AreaReview} from './areaReviewStorage';
import type {ReviewRecord,ReviewStore} from './reviewStore';

const area = 'pilot-area';

const review:AreaReview = {
  signature:'pilot-signature',
  drafts:{
    0:{
      coordinates:[[0,0],[10,0]],
      anchors:[{
        coordinates:[0,0],
        endpoint:0,
        wayId:'123',
        nodeId:'456'
      }],
      highway:'footway',
      surface:'asphalt'
    }
  },
  decisions:{0:'keep'},
  hidden:{},
  rejected:{},
  history:[]
};

const queueEntry = {
  status:'approved',
  note:'Pilot corridor',
  updatedAt:'2026-12-17T10:00:00Z',
  coordinates:[[0,0],[10,0]],
  highway:'footway',
  surface:'asphalt',
  anchors:[{
    endpoint:0,
    wayId:'123',
    position:[0,0],
    nodeId:'456'
  }],
  areaIdentity:{
    area,
    signature:review.signature,
    corridor:0
  }
};

const areaRow:ReviewRecord = {
  record_type:'area_review',
  record_id:area,
  payload:structuredClone(review),
  version:3,
  updated_at:'2026-12-17T10:00:00Z',
  updated_by:'pilot-user',
  deleted:false
};

function fixture(records:ReviewRecord[] = []){
  const store = {
    load:vi.fn<ReviewStore['load']>()
      .mockResolvedValue(records),
    save:vi.fn<ReviewStore['save']>()
      .mockImplementation(async changes =>
        changes.map(change => ({
          ...areaRow,
          record_type:change.record_type,
          record_id:change.record_id,
          payload:change.deleted?{}:change.payload!,
          version:change.expected_version+1,
          deleted:change.deleted===true
        }))
      )
  };

  return {
    store,
    session:createSharedReviewSession(store)
  };
}

describe('shared area review storage',()=>{
  it('restores a complete shared area review',async()=>{
    const {session}=fixture([areaRow]);
    await session.load();

    expect(
      readSharedAreaReview(session,area,review.signature)
    ).toEqual(review);
  });

  it('returns null for an area without a saved review',async()=>{
    const {session}=fixture();
    await session.load();

    expect(
      readSharedAreaReview(session,area,review.signature)
    ).toBeNull();
  });

  it('rejects changed candidate signatures',async()=>{
    const {session,store}=fixture([areaRow]);
    await session.load();

    expect(()=>
      readSharedAreaReview(session,area,'new-signature')
    ).toThrow('kandidatunderlaget har ändrats');

    expect(session.getState().dirty).toBe(false);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('publishes area and queue changes together',async()=>{
    const {session,store}=fixture([areaRow]);
    await session.load();

    const listener=vi.fn();
    const unsubscribe=session.subscribe(listener);

    saveSharedAreaReview(
      session,
      area,
      {...review,decisions:{0:'reject'}},
      queue=>({
        ...queue,
        'pilot-corridor':{
          ...queueEntry,
          status:'stale'
        }
      })
    );

    expect(listener).toHaveBeenCalledTimes(1);

    await session.flush();

    expect(store.save).toHaveBeenCalledTimes(1);

    expect(store.save.mock.calls[0][0])
      .toEqual(expect.arrayContaining([
        expect.objectContaining({
          record_type:'area_review',
          record_id:area,
          expected_version:3
        }),
        expect.objectContaining({
          record_type:'queue_entry',
          record_id:'pilot-corridor',
          expected_version:0
        })
      ]));

    expect(store.save.mock.calls[0][0]).toHaveLength(2);
    expect(session.getState().dirty).toBe(false);

    unsubscribe();
  });

  it('does not partially update an area if the queue update fails',async()=>{
    const {session,store}=fixture([areaRow]);
    await session.load();

    const before=session.getState();

    expect(()=>
      saveSharedAreaReview(
        session,
        area,
        {...review,decisions:{0:'reject'}},
        ()=>{throw Error('Queue update failed');}
      )
    ).toThrow('Queue update failed');

    expect(session.getState()).toBe(before);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('does not overwrite a review with an incompatible signature',async()=>{
    const {session,store}=fixture([areaRow]);
    await session.load();

    expect(()=>
      saveSharedAreaReview(
        session,
        area,
        {...review,signature:'different'}
      )
    ).toThrow('kandidatunderlaget har ändrats');

    expect(session.getState().dirty).toBe(false);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('does not write unchanged area reviews',async()=>{
    const {session,store}=fixture([areaRow]);
    await session.load();

    saveSharedAreaReview(session,area,review);
    await session.flush();

    expect(session.getState().dirty).toBe(false);
    expect(store.save).not.toHaveBeenCalled();
  });
});
