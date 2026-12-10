import {isExportable,type QueueEntry} from './reviewQueue';

export function areaExportSelection(
  queue: Record<string,QueueEntry>,
  area: string,
  signature: string,
  candidateCount: number,
  decisions: Readonly<Record<number,string>>,
  mergedAway: Readonly<Record<number,number>>,
): string[] {
  if (!area || !signature) return [];
  return Object.entries(queue).filter(([id,entry])=>{
    const identity=entry.areaIdentity;
    if(!identity || !isExportable(id,entry) || identity.area!==area || identity.signature!==signature) return false;
    const i=identity.corridor;
    return Number.isSafeInteger(i) && i>=0 && i<candidateCount && decisions[i]==='keep' && !Object.prototype.hasOwnProperty.call(mergedAway,i);
  }).map(([id])=>id);
}
