import {readAreaReview} from './areaReviewStorage';
import {validEntry,validCaseReview} from './legacyReviewInventory';

export type ReviewRecordType=
 'case_review'|'area_review'|'queue_entry';

export type ReviewPayload=Record<string,unknown>;

export type ReviewRecord={
 record_type:ReviewRecordType;
 record_id:string;
 payload:ReviewPayload;
 version:number;
 updated_at:string;
 updated_by:string;
 deleted:boolean;
};

type ReviewIdentity={
 record_type:ReviewRecordType;
 record_id:string;
 expected_version:number;
};

export type ReviewChange=ReviewIdentity&(
 {deleted?:false;payload:ReviewPayload} |
 {deleted:true;payload?:ReviewPayload}
);

export interface ReviewStore{
 load():Promise<ReviewRecord[]>;
 save(changes:readonly ReviewChange[]):Promise<ReviewRecord[]>;
}

export const MAX_REVIEW_BATCH_SIZE=100;

const record=(v:unknown):v is Record<string,unknown>=>
 v!==null && typeof v==='object' && !Array.isArray(v);

const id=(v:unknown):v is string=>
 typeof v==='string' && v.trim().length>0;

export function validReviewRecordType(
 value:unknown
):value is ReviewRecordType{
 return value==='case_review' ||
  value==='area_review' ||
  value==='queue_entry';
}

export function validReviewPayload(
 type:ReviewRecordType,
 payload:unknown
):payload is ReviewPayload{
 if(!record(payload))return false;

 switch(type){
  case 'case_review':
   return validCaseReview(payload);

  case 'queue_entry':
   return validEntry(payload);

  case 'area_review':
   if(!id(payload.signature))return false;
   try{
    return readAreaReview({
     getItem:()=>JSON.stringify(payload),
     setItem:()=>{throw Error('Read only');}
    },'validation',payload.signature)!==null;
   }catch{
    return false;
   }
 }
}

export function validateReviewChanges(
 changes:unknown
):asserts changes is ReviewChange[]{
 if(!Array.isArray(changes)||changes.length===0){
  throw Error('Inga granskningsposter att spara.');
 }

 if(changes.length>MAX_REVIEW_BATCH_SIZE){
  throw Error('För många granskningsposter i samma sparning.');
 }

 const seen=new Set<string>();

 for(const change of changes){
  if(!record(change) ||
     !validReviewRecordType(change.record_type) ||
     !id(change.record_id) ||
     typeof change.expected_version!=='number' ||
     !Number.isSafeInteger(change.expected_version) ||
     change.expected_version<0 ||
     (change.deleted!==undefined &&
      typeof change.deleted!=='boolean')){
   throw Error('Ogiltig granskningspost.');
  }

  const identity=JSON.stringify([
   change.record_type,change.record_id
  ]);

  if(seen.has(identity)){
   throw Error('Duplicerad granskningspost.');
  }
  seen.add(identity);

  if(change.deleted===true){
   if(change.expected_version===0 ||
      (change.payload!==undefined &&
       (!record(change.payload) ||
        Object.keys(change.payload).length!==0))){
    throw Error('Ogiltig borttagning.');
   }
  }else if(!validReviewPayload(
   change.record_type,change.payload
  )){
   throw Error('Ogiltigt granskningsinnehåll.');
  }
 }
}
