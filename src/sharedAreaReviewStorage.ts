import {
  readAreaReview,
  saveAreaReview,
  type AreaReview
} from './areaReviewStorage';

import type {
  SharedReviewSession
} from './sharedReviewSession';

import type {
  ReviewPayload
} from './reviewStore';

import type {
  QueueEntry
} from './reviewQueue';

type QueueUpdate = (
  queue: Record<string,QueueEntry>
) => Record<string,QueueEntry>;

function memoryStorage(payload?: ReviewPayload) {
  let raw = payload === undefined
    ? null
    : JSON.stringify(payload);

  return {
    getItem(_key:string):string|null {
      return raw;
    },

    setItem(_key:string,value:string):void {
      raw = value;
    },

    getPayload():ReviewPayload {
      if(raw === null){
        throw Error('Områdesgranskningen saknas.');
      }

      return JSON.parse(raw);
    }
  };
}

export function readSharedAreaReview(
  session:SharedReviewSession,
  area:string,
  signature:string
):AreaReview|null {
  const snapshot = session.getState().snapshot;

  return readAreaReview(
    memoryStorage(
      Object.hasOwn(snapshot.area_review,area)
        ? snapshot.area_review[area]
        : undefined
    ),
    area,
    signature
  );
}

export function saveSharedAreaReview(
  session:SharedReviewSession,
  area:string,
  review:AreaReview,
  updateQueue?:QueueUpdate
):void {
  session.update(snapshot => {
    const storage = memoryStorage(
      Object.hasOwn(snapshot.area_review,area)
        ? snapshot.area_review[area]
        : undefined
    );

    // Reject incompatible or invalid existing reviews.
    readAreaReview(storage,area,review.signature);

    // Reuse existing serialization and validation.
    saveAreaReview(storage,area,review);
    readAreaReview(storage,area,review.signature);

    snapshot.area_review[area] =
      storage.getPayload();

    if(updateQueue){
      const queue = snapshot.queue_entry as
        Record<string,QueueEntry>;

      snapshot.queue_entry = updateQueue(queue);
    }
  });
}
