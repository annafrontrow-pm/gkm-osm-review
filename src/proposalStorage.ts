import type {ChangeProposal} from './changeProposal';

const version=1;
const record=(v:unknown):v is Record<string,unknown> =>
 v!==null && typeof v==='object' && !Array.isArray(v);
const id=(v:unknown):v is string => typeof v==='string' && v.trim().length>0;
const ids=(v:unknown):v is string[] => Array.isArray(v) && v.every(id) && new Set(v).size===v.length;
const positive=(v:unknown):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>0;
const point=(v:unknown)=>Array.isArray(v) && v.length===2 && v.every(Number.isFinite);
const tags=(v:unknown)=>record(v) && Object.values(v).every(t=>typeof t==='string');

function validChange(v:unknown):boolean{
 if(!record(v) || !tags(v.tags))return false;
 if(v.kind==='modify-tags'){
  const target=v.target;
  return record(target) && target.type==='way' && id(target.id) &&
   positive(target.version) && tags(v.originalTags);
 }
 const coords=v.coordinates;
 if(v.kind!=='add-way' || !Array.isArray(coords) || coords.length<2 || !coords.every(point))return false;
 // Endpoints 0 and 1 mark the ends. Higher IDs identify crossings, not coordinate indices.
 return Array.isArray(v.anchors) && new Set(v.anchors.map(a=>a?.endpoint)).size===v.anchors.length && v.anchors.every(a=>
  record(a) && typeof a.endpoint==='number' && Number.isSafeInteger(a.endpoint) &&
  a.endpoint>=0 && id(a.wayId) && point(a.position) &&
  (a.nodeId===undefined || id(a.nodeId)));
}

function validProposal(p:unknown):p is ChangeProposal{
 if(!record(p) || !id(p.id) || !ids(p.areaIds) || !ids(p.caseIds))return false;
 const origin=p.origin;
 if(!record(origin) || !(origin.kind==='manual' ||
  (origin.kind==='candidate' && ids(origin.candidateIds) && origin.candidateIds.length>0)))return false;
 const revision=p.revision;
 if(!positive(revision) || !validChange(p.change) || !Array.isArray(p.history) ||
    p.history.length!==revision-1 || !p.history.every((r,i)=>
     record(r) && r.revision===i+1 && validChange(r.change)))return false;
 const approved=new Set<number>();
 if(!Array.isArray(p.approvals))return false;
 for(const a of p.approvals){
  if(!record(a) || !positive(a.revision) || a.revision>revision || approved.has(a.revision))return false;
  approved.add(a.revision);
 }
 return true;
}

function validate(proposals:unknown):asserts proposals is ChangeProposal[]{
 if(!Array.isArray(proposals))throw new Error('Invalid proposal list.');
 const seen=new Set<string>();
 for(const [index,p] of proposals.entries()){
  if(!validProposal(p))throw new Error('Invalid proposal at index '+index);
  if(seen.has(p.id))throw new Error('Duplicate proposal identity: '+p.id);
  seen.add(p.id);
 }
}

export function serializeProposals(proposals:readonly ChangeProposal[]):string{
 validate(proposals);
 return JSON.stringify({version,proposals});
}

function freeze(value:unknown):void{
 if(value!==null && typeof value==='object'){
  for(const child of Object.values(value))freeze(child);
  Object.freeze(value);
 }
}

export function deserializeProposals(raw:string):ChangeProposal[]{
 const data:unknown=JSON.parse(raw);
 if(!record(data) || data.version!==version)throw new Error('Unsupported proposal storage version.');
 validate(data.proposals);
 for(const proposal of data.proposals)freeze(proposal);
 return data.proposals;
}
