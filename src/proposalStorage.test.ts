import {describe,it,expect} from 'vitest';
import {createProposal,approveProposal,reviseProposal,isApproved} from './changeProposal';
import {serializeProposals,deserializeProposals} from './proposalStorage';

const change={kind:'add-way' as const,coordinates:[[1,2],[3,4]],tags:{highway:'footway'},anchors:[]};
const proposal=()=>createProposal({id:'p1',origin:{kind:'manual'},areaIds:['amhult'],caseIds:['r1'],change});

describe('proposal storage',()=>{
 it('roundtrips identity, relations, history and approvals',()=>{
  const p=approveProposal(reviseProposal(approveProposal(proposal()),{...change,tags:{highway:'path'}}));
  const restored=deserializeProposals(serializeProposals([p]));
  expect(restored).toEqual([p]);
  expect(isApproved(restored[0])).toBe(true);
 });
 it('restores immutable proposal objects',()=>{
  const [p]=deserializeProposals(serializeProposals([approveProposal(proposal())]));
  expect(()=>{p.change.tags.highway='service';}).toThrow();
  expect(()=>{p.approvals[0].revision=99;}).toThrow();
 });
 it('rejects unknown storage versions',()=>{
  expect(()=>deserializeProposals(JSON.stringify({version:999,proposals:[]}))).toThrow();
 });
 it('rejects malformed JSON and missing proposal fields',()=>{
  expect(()=>deserializeProposals('{')).toThrow();
  expect(()=>deserializeProposals(JSON.stringify({version:1,proposals:[{id:'p1'}]}))).toThrow();
 });
 it('rejects duplicate proposal identities',()=>{
  const p=proposal();
  expect(()=>deserializeProposals(JSON.stringify({version:1,proposals:[p,p]}))).toThrow();
 });
 it('rejects approval of a nonexistent revision',()=>{
  const p=proposal();
  expect(()=>deserializeProposals(JSON.stringify({version:1,proposals:[{...p,approvals:[{revision:2}]}]}))).toThrow();
 });
 it('rejects missing revision history',()=>{
  const p=reviseProposal(proposal(),change);
  expect(()=>deserializeProposals(JSON.stringify({version:1,proposals:[{...p,history:[]}]}))).toThrow();
 });
 it('rejects invalid coordinates',()=>{
  const p=proposal();
  expect(()=>deserializeProposals(JSON.stringify({version:1,proposals:[{...p,change:{...change,coordinates:[[1,2],['bad',4]]}}]}))).toThrow();
 });
 it('roundtrips existing OSM tag changes',()=>{
  const p=createProposal({id:'tag1',origin:{kind:'manual'},areaIds:['amhult'],caseIds:[],change:{kind:'modify-tags',target:{type:'way',id:'123',version:4},originalTags:{foot:'no'},tags:{foot:'yes'}}});
  expect(deserializeProposals(serializeProposals([p]))).toEqual([p]);
 });
});

describe('proposal storage integrity',()=>{
 const anchor={endpoint:2,wayId:'456',nodeId:'789',position:[2,3]};
 const read=(p:unknown)=>deserializeProposals(JSON.stringify({version:1,proposals:[p]}));
 it('keeps candidate links and internal node identity without reapproving edits',()=>{
  const p=createProposal({...proposal(),origin:{kind:'candidate',candidateIds:['c1','c2']}});
  const revised=reviseProposal(approveProposal(p),{...change,anchors:[anchor]});
  const [restored]=deserializeProposals(serializeProposals([revised]));
  expect(restored).toEqual(revised);
  expect(isApproved(restored)).toBe(false);
  expect(()=>{restored.history[0].change.tags.highway='service';}).toThrow();
 });
 it('requires a source for candidate-based proposals',()=>{
  expect(()=>read({...proposal(),origin:{kind:'candidate',candidateIds:[]}})).toThrow();
 });
 it('rejects duplicate anchor identifiers and invalid node identities',()=>{
  for(const anchors of [[anchor,anchor],[{...anchor,nodeId:42}],[{...anchor,position:[1]}]]){
   expect(()=>read({...proposal(),change:{...change,anchors}})).toThrow();
  }
 });
 it('rejects duplicate approvals and misnumbered historical revisions',()=>{
  const p=reviseProposal(approveProposal(proposal()),change);
  expect(()=>read({...p,approvals:[...p.approvals,...p.approvals]})).toThrow();
  expect(()=>read({...p,history:[{revision:2,change}]})).toThrow();
 });
 it('checks original tags and target versions',()=>{
  const edit={kind:'modify-tags',target:{type:'way',id:'123',version:1},originalTags:{},tags:{}};
  expect(()=>read({...proposal(),change:{...edit,originalTags:{foot:false}}})).toThrow();
  expect(()=>read({...proposal(),change:{...edit,target:{...edit.target,version:0}}})).toThrow();
 });
 it('rejects unsafe data before writing',()=>{
  expect(()=>serializeProposals([proposal(),proposal()])).toThrow();
  expect(()=>serializeProposals([reviseProposal(proposal(),{...change,coordinates:[[1,2],[NaN,4]]})])).toThrow();
 });
});
