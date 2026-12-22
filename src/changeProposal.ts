export type ProposalOrigin={kind:'manual'}|{kind:'candidate';candidateIds:string[]};
export type ProposalAnchor={endpoint:number;wayId:string;position:number[];nodeId?:string};
export type AddWayChange={kind:'add-way';coordinates:number[][];tags:Record<string,string>;anchors:ProposalAnchor[]};
export type ModifyTagsChange={kind:'modify-tags';target:{type:'way';id:string;version:number};originalTags:Record<string,string>;tags:Record<string,string>};
export type ProposalChange=AddWayChange|ModifyTagsChange;
export type ProposalRevision={revision:number;change:ProposalChange};
export type Approval={revision:number};
export type ChangeProposal={
 id:string;
 origin:ProposalOrigin;
 areaIds:string[];
 caseIds:string[];
 revision:number;
 change:ProposalChange;
 history:ProposalRevision[];
 approvals:Approval[];
};
type ProposalInput=Pick<ChangeProposal,'id'|'origin'|'areaIds'|'caseIds'|'change'>;
type ProposalLinks=Pick<ChangeProposal,'areaIds'|'caseIds'>;
function freeze<T>(value:T):T{
 if(value!==null&&typeof value==='object'){
  for(const child of Object.values(value))freeze(child);
  Object.freeze(value);
 }
 return value;
}
const unique=(values:string[])=>[...new Set(values)];

export function createProposal(input:ProposalInput):ChangeProposal{
 if(!input.id.trim())throw new Error('Proposal ID is required.');
 return freeze({...structuredClone(input),areaIds:unique(input.areaIds),caseIds:unique(input.caseIds),revision:1,history:[],approvals:[]});
}

export function linkProposal(p:ChangeProposal,links:ProposalLinks):ChangeProposal{
 return freeze({...p,areaIds:unique([...p.areaIds,...links.areaIds]),caseIds:unique([...p.caseIds,...links.caseIds])});
}

export function reviseProposal(p:ChangeProposal,change:ProposalChange):ChangeProposal{
 return freeze({...p,revision:p.revision+1,change:structuredClone(change),history:[...p.history,{revision:p.revision,change:structuredClone(p.change)}]});
}

export function isApproved(p:ChangeProposal):boolean{
 return p.approvals.some(a=>a.revision===p.revision);
}

export function approveProposal(p:ChangeProposal):ChangeProposal{
 if(isApproved(p))return p;
 return freeze({...p,approvals:[...p.approvals,{revision:p.revision}]});
}

export function selectApprovedProposals(proposals:readonly ChangeProposal[],areaIds:readonly string[]):ChangeProposal[]{
 const areas=new Set(areaIds);
 const seen=new Set<string>();
 const selected:ChangeProposal[]=[];
 for(const p of proposals){
  if(seen.has(p.id))throw new Error('Duplicate proposal identity: '+p.id);
  seen.add(p.id);
  if(isApproved(p)&&p.areaIds.some(id=>areas.has(id)))selected.push(p);
 }
 return selected;
}
