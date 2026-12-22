import {describe,it,expect} from 'vitest';
import {createProposal,reviseProposal,linkProposal,approveProposal,isApproved,selectApprovedProposals} from './changeProposal';

const geometry={kind:'add-way' as const,coordinates:[[1,2],[3,4]],tags:{highway:'footway'},anchors:[]};
const manual=()=>createProposal({id:'p1',change:geometry,origin:{kind:'manual'},areaIds:['amhult'],caseIds:[]});

describe('shared geographic change proposals',()=>{
 it('creates a manual proposal without a GKM candidate',()=>{
  const p=manual();
  expect(p.id).toBe('p1');
  expect(p.origin).toEqual({kind:'manual'});
  expect(p.caseIds).toEqual([]);
  expect(isApproved(p)).toBe(false);
 });
 it('retains candidate provenance without using it as proposal identity',()=>{
  const p=createProposal({id:'p2',change:geometry,origin:{kind:'candidate',candidateIds:['c1','c2']},areaIds:['amhult'],caseIds:['route1']});
  expect(p.id).toBe('p2');
  expect(p.origin).toEqual({kind:'candidate',candidateIds:['c1','c2']});
 });
 it('links one proposal to multiple views without duplicating references or changing revision',()=>{
  const p=manual();
  const linked=linkProposal(p,{areaIds:['amhult','other'],caseIds:['r1','r1','r2']});
  expect(linked.id).toBe(p.id);
  expect(linked.revision).toBe(p.revision);
  expect(linked.areaIds).toEqual(['amhult','other']);
  expect(linked.caseIds).toEqual(['r1','r2']);
 });
 it('retains identity and invalidates approval when geometry changes',()=>{
  const p=approveProposal(manual());
  const revised=reviseProposal(p,{...geometry,coordinates:[[1,2],[5,6]]});
  expect(revised.id).toBe(p.id);
  expect(revised.revision).toBe(p.revision+1);
  expect(isApproved(revised)).toBe(false);
  expect(isApproved(p)).toBe(true);
  expect(isApproved(approveProposal(revised))).toBe(true);
 });
 it('invalidates approval when tags change',()=>{
  const p=approveProposal(manual());
  expect(isApproved(reviseProposal(p,{...geometry,tags:{highway:'path'}}))).toBe(false);
 });
 it('does not create another approval for the same revision',()=>{
  const p=approveProposal(manual());
  expect(approveProposal(p)).toEqual(p);
 });
 it('selects only current approved revisions once across overlapping areas',()=>{
  const p=approveProposal(linkProposal(manual(),{areaIds:['other'],caseIds:[]}));
  const q=createProposal({id:'p2',change:geometry,origin:{kind:'manual'},areaIds:['other'],caseIds:[]});
  expect(selectApprovedProposals([p,q],['amhult','other','amhult']).map(x=>x.id)).toEqual(['p1']);
  expect(selectApprovedProposals([reviseProposal(p,{...geometry,tags:{highway:'path'}})],['other'])).toEqual([]);
 });
});

describe('proposal revision integrity',()=>{
 it('protects approved geometry and tags from direct mutation',()=>{
  const p=approveProposal(manual());
  const change=p.change;
  if(change.kind!=='add-way')throw new Error('Expected add-way change');
  expect(()=>{change.coordinates[0][0]=99;}).toThrow();
  expect(()=>{p.change.tags.highway='service';}).toThrow();
  expect(change.coordinates[0][0]).toBe(1);
  expect(p.change.tags.highway).toBe('footway');
 });
 it('protects approval records and historical revisions',()=>{
  const p=reviseProposal(approveProposal(manual()),{...geometry,tags:{highway:'path'}});
  expect(()=>{p.approvals[0].revision=p.revision;}).toThrow();
  expect(()=>{p.history[0].change.tags.highway='service';}).toThrow();
  expect(isApproved(p)).toBe(false);
 });
 it('supports tag changes to an existing versioned OSM way without new geometry',()=>{
  const change={kind:'modify-tags' as const,target:{type:'way' as const,id:'123',version:4},originalTags:{highway:'path',foot:'no'},tags:{highway:'path',foot:'yes'}};
  const p=approveProposal(createProposal({id:'tag1',origin:{kind:'manual'},areaIds:['amhult'],caseIds:[],change}));
  expect(p.change).toEqual(change);
  expect(isApproved(p)).toBe(true);
  expect(isApproved(reviseProposal(p,{...change,tags:{highway:'path',foot:'permissive'}}))).toBe(false);
 });
});
