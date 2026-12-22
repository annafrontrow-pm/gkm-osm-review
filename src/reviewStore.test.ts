import {describe,it,expect} from 'vitest';
import {validateReviewChanges} from './reviewStore';

const payload={
 decision:'no-osm-action',
 reason:'GKM',
 comment:'',
 reviewer:'Specialist'
};

const change={
 record_type:'case_review' as const,
 record_id:'case-1',
 expected_version:0,
 payload
};

describe('shared review storage contract',()=>{
 it('accepts a new review',()=>{
  expect(()=>validateReviewChanges([change])).not.toThrow();
 });

 it('accepts an update with an expected version',()=>{
  expect(()=>validateReviewChanges([
   {...change,expected_version:2}
  ])).not.toThrow();
 });

 it('accepts versioned deletion',()=>{
  expect(()=>validateReviewChanges([{
   record_type:'case_review',
   record_id:'case-1',
   expected_version:2,
   deleted:true
  }])).not.toThrow();
 });

 it('rejects empty batches',()=>{
  expect(()=>validateReviewChanges([])).toThrow();
 });

 it('rejects duplicate record identities',()=>{
  expect(()=>validateReviewChanges([
   change,{...change,expected_version:1}
  ])).toThrow();
 });

 it('rejects batches exceeding the database limit',()=>{
  expect(()=>validateReviewChanges(
   Array.from({length:101},(_,i)=>({
    ...change,record_id:String(i)
   }))
  )).toThrow();
 });

 it.each([-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'1'])(
  'rejects invalid expected version %s',version=>{
   expect(()=>validateReviewChanges([
    {...change,expected_version:version}
   ])).toThrow();
  }
 );

 it('rejects deletion without an existing version',()=>{
  expect(()=>validateReviewChanges([
   {...change,deleted:true,payload:{}}
  ])).toThrow();
 });

 it('rejects deletion with nonempty payload',()=>{
  expect(()=>validateReviewChanges([
   {...change,expected_version:1,deleted:true}
  ])).toThrow();
 });

 it.each(['',' ','  '])('rejects empty identity %j',record_id=>{
  expect(()=>validateReviewChanges([
   {...change,record_id}
  ])).toThrow();
 });

 it('rejects unknown record types',()=>{
  expect(()=>validateReviewChanges([
   {...change,record_type:'unknown'}
  ])).toThrow();
 });

 it('rejects invalid case review payloads',()=>{
  expect(()=>validateReviewChanges([
   {...change,payload:{decision:42}}
  ])).toThrow();
 });

 it('rejects invalid queue entries',()=>{
  expect(()=>validateReviewChanges([
   {...change,record_type:'queue_entry',payload:{}}
  ])).toThrow();
 });

 it('rejects invalid area reviews',()=>{
  expect(()=>validateReviewChanges([
   {...change,record_type:'area_review',payload:{}}
  ])).toThrow();
 });
});
