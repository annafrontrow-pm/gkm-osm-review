import {describe,expect,it,vi} from 'vitest';
import {approveProposal,createProposal,isApproved,reviseProposal} from './changeProposal';
import {serializeProposals} from './proposalStorage';
import {openProposalStore,ProposalConflictError} from './localProposalStore';

const key='gkm-change-proposals';
const change={kind:'add-way' as const,coordinates:[[1,2],[3,4]],anchors:[],tags:{highway:'footway'}};
const proposal=(id='p1')=>createProposal({id,origin:{kind:'manual'},areaIds:['amhult'],caseIds:[],change});
function memory(raw?:string){
 const data=new Map([['gkm-osm-proposal-queue-v1','legacy'],['gkm-area-review-v1:amhult','draft']]);
 if(raw!==undefined)data.set(key,raw);
 return {data,getItem:vi.fn((k:string)=>data.get(k)??null),setItem:vi.fn((k:string,v:string)=>{data.set(k,v);})};
}

describe('local proposal store',()=>{
 it('opens missing storage without writing and leaves legacy keys alone',()=>{
  const storage=memory();
  const empty=openProposalStore(storage);
  expect(empty.proposals).toEqual([]);
  expect(storage.setItem).not.toHaveBeenCalled();
  const saved=empty.add(proposal());
  expect(empty.proposals).toEqual([]);
  expect(saved.proposals).toEqual([proposal()]);
  expect(storage.data.get('gkm-osm-proposal-queue-v1')).toBe('legacy');
  expect(storage.data.get('gkm-area-review-v1:amhult')).toBe('draft');
  expect(storage.data.size).toBe(3);
 });
 it('updates one proposal and preserves other proposals and historical approvals',()=>{
  const p=approveProposal(proposal());
  const storage=memory(serializeProposals([p]));
  const next=openProposalStore(storage).add(proposal('p2'));
  const revised=reviseProposal(p,{...change,tags:{highway:'path'}});
  next.update(next.proposals[0],revised);
  const loaded=openProposalStore(storage).proposals;
  expect(loaded).toEqual([revised,proposal('p2')]);
  expect(isApproved(loaded[0])).toBe(false);
  expect(Object.isFrozen(loaded)).toBe(true);
 });
 it.each(['','{','{"proposals":[]}','{"version":2,"proposals":[]}','{"version":1,"proposals":[{}]}'])('leaves unreadable data untouched (%s)',raw=>{
  const storage=memory(raw);
  expect(()=>openProposalStore(storage)).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.data.get(key)).toBe(raw);
 });
 it('detects another writer after an initially empty read',()=>{
  const storage=memory();
  const first=openProposalStore(storage),second=openProposalStore(storage);
  first.add(proposal());
  expect(()=>second.add(proposal('p2'))).toThrow(ProposalConflictError);
  expect(openProposalStore(storage).proposals).toEqual([proposal()]);
 });
 it('does not recreate a removed collection from an outdated view',()=>{
  const storage=memory(serializeProposals([proposal()]));
  const view=openProposalStore(storage);
  storage.data.delete(key);
  expect(()=>view.update(view.proposals[0],proposal())).toThrow(ProposalConflictError);
  expect(storage.setItem).not.toHaveBeenCalled();
 });
 it('propagates read failures on open and before write',()=>{
  const storage=memory();
  const view=openProposalStore(storage);
  storage.getItem.mockImplementation(()=>{throw new Error('denied');});
  expect(()=>openProposalStore(storage)).toThrow('denied');
  expect(()=>view.add(proposal())).toThrow('denied');
  expect(storage.setItem).not.toHaveBeenCalled();
 });
 it('allows retry after quota failure without clearing saved work',()=>{
  const raw=serializeProposals([proposal()]);
  const storage=memory(raw);
  const view=openProposalStore(storage);
  storage.setItem.mockImplementationOnce(()=>{throw new Error('quota');});
  expect(()=>view.add(proposal('p2'))).toThrow('quota');
  expect(storage.data.get(key)).toBe(raw);
  expect(view.add(proposal('p2')).proposals).toHaveLength(2);
 });
 it('rejects duplicate creation, stale originals, ID changes and revision rollback',()=>{
  const p=reviseProposal(proposal(),change);
  const storage=memory(serializeProposals([p]));
  const view=openProposalStore(storage);
  const original=view.proposals[0];
  expect(()=>view.add(proposal())).toThrow();
  expect(()=>view.update(p,approveProposal(p))).toThrow(ProposalConflictError);
  expect(()=>view.update(original,{...p,id:'other'})).toThrow();
  expect(()=>view.update(original,proposal())).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(isApproved(view.update(original,approveProposal(original)).proposals[0])).toBe(true);
 });
 it('blocks edits that silently reuse approval or discard saved history',()=>{
  const approved=approveProposal(proposal());
  const storage=memory(serializeProposals([approved]));
  const view=openProposalStore(storage);
  const p=view.proposals[0];
  const edit={...change,tags:{highway:'path'}};
  expect(()=>view.update(p,{...p,change:edit})).toThrow();
  expect(()=>view.update(p,{...p,approvals:[]})).toThrow();
  expect(()=>view.update(p,reviseProposal({...p,change:edit},edit))).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
 });
 it('validates before writing',()=>{
  const storage=memory();
  expect(()=>openProposalStore(storage).add({...proposal(),revision:0})).toThrow();
  expect(storage.setItem).not.toHaveBeenCalled();
 });
});
