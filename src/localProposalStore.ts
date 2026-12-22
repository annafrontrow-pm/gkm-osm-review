import type {ChangeProposal} from './changeProposal';
import {deserializeProposals,serializeProposals} from './proposalStorage';

const key='gkm-change-proposals';
type StorageAccess=Pick<Storage,'getItem'|'setItem'>;

export class ProposalConflictError extends Error{
 constructor(){
  super('Sparade ändringsförslag har ändrats. Läs in dem igen innan du sparar.');
  this.name='ProposalConflictError';
 }
}

export type ProposalStore={
 readonly proposals:readonly ChangeProposal[];
 // Continue with the returned snapshot only after the write succeeds.
 add(proposal:ChangeProposal):ProposalStore;
 update(original:ChangeProposal,revised:ChangeProposal):ProposalStore;
};

export function openProposalStore(storage:StorageAccess):ProposalStore{
 return snapshot(storage,storage.getItem(key));
}

function snapshot(storage:StorageAccess,raw:string|null):ProposalStore{
 const proposals=Object.freeze(raw===null?[]:deserializeProposals(raw));
 function commit(next:ChangeProposal[]){
  const encoded=serializeProposals(next);
  const result=snapshot(storage,encoded);
  // Detect stale reads. localStorage does not offer atomic compare-and-set.
  if(storage.getItem(key)!==raw)throw new ProposalConflictError();
  storage.setItem(key,encoded);
  return result;
 }
 return Object.freeze({
  proposals,
  add(proposal:ChangeProposal){
   // Serialization rejects duplicate identities.
   return commit([...proposals,proposal]);
  },
  update(original:ChangeProposal,revised:ChangeProposal){
   // Require the exact immutable object from this snapshot.
   const index=proposals.indexOf(original);
   if(index===-1)throw new ProposalConflictError();
   if(revised.id!==original.id || revised.revision<original.revision){
    throw new Error('Förslaget har fel identitet eller en äldre version.');
   }
   // An edit must retain prior revisions and cannot reuse their approval.
   const retained=revised.history.slice(0,original.revision-1);
   const previous=revised.revision===original.revision
    ?revised.change:revised.history[original.revision-1]?.change;
   if(JSON.stringify(retained)!==JSON.stringify(original.history) ||
      JSON.stringify(previous)!==JSON.stringify(original.change) ||
      original.approvals.some(a=>!revised.approvals.some(b=>a.revision===b.revision))){
    throw new Error('Ändringen skulle skriva över en tidigare version eller ett godkännande.');
   }
   const next=proposals.slice();
   next[index]=revised;
   return commit(next);
  }
 });
}
