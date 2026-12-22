import {describe,it,expect,vi} from 'vitest';
import {createSupabaseReviewStore} from './supabaseReviewStore';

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

const row={
 record_type:'case_review' as const,
 record_id:'case-1',
 payload,
 version:1,
 updated_at:'2026-12-16T12:00:00Z',
 updated_by:'00000000-0000-4000-8000-000000000001',
 deleted:false
};

function setup(){
 const transport={
  checkMembership:vi.fn().mockResolvedValue(true),
  readPage:vi.fn().mockResolvedValue({
   data:[row],error:null
  }),
  saveRecords:vi.fn().mockResolvedValue({
   data:[row],error:null
  })
 };
 return {
  transport,
  store:createSupabaseReviewStore(transport)
 };
}

describe('Supabase review store',()=>{
 it('loads records after checking membership',async()=>{
  const {store,transport}=setup();
  expect(await store.load()).toEqual([row]);
  expect(transport.checkMembership).toHaveBeenCalled();
  expect(transport.readPage).toHaveBeenCalledTimes(1);
 });

 it('denies access without active membership',async()=>{
  const {store,transport}=setup();
  transport.checkMembership.mockResolvedValue(false);
  await expect(store.load()).rejects.toMatchObject({
   code:'access'
  });
  expect(transport.readPage).not.toHaveBeenCalled();
 });

 it('loads all pages without truncating records',async()=>{
  const {transport}=setup();
  const second={...row,record_id:'case-2'};
  transport.readPage
   .mockResolvedValueOnce({data:[row],error:null})
   .mockResolvedValueOnce({data:[second],error:null})
   .mockResolvedValueOnce({data:[],error:null});
  const store=createSupabaseReviewStore(transport,1);
  expect(await store.load()).toEqual([row,second]);
  expect(transport.readPage.mock.calls).toEqual([
   [0,0],[1,1],[2,2]
  ]);
 });

 it('preserves deleted records and their versions',async()=>{
  const {store,transport}=setup();
  const deleted={
   ...row,payload:{},version:2,deleted:true
  };
  transport.readPage.mockResolvedValue({
   data:[deleted],error:null
  });
  expect(await store.load()).toEqual([deleted]);
 });

 it('rejects invalid records from the database',async()=>{
  const {store,transport}=setup();
  transport.readPage.mockResolvedValue({
   data:[{...row,version:0}],error:null
  });
  await expect(store.load()).rejects.toMatchObject({
   code:'invalid-response'
  });
 });

 it('rejects duplicate records during loading',async()=>{
  const {store,transport}=setup();
  transport.readPage.mockResolvedValue({
   data:[row,row],error:null
  });
  await expect(store.load()).rejects.toMatchObject({
   code:'invalid-response'
  });
 });

 it('does not return partial results after a read failure',async()=>{
  const {transport}=setup();
  transport.readPage
   .mockResolvedValueOnce({data:[row],error:null})
   .mockResolvedValueOnce({
    data:null,error:{message:'Network failure'}
   });
  const store=createSupabaseReviewStore(transport,1);
  await expect(store.load()).rejects.toMatchObject({
   code:'read-failed'
  });
 });

 it('saves a record and returns its database version',async()=>{
  const {store,transport}=setup();
  expect(await store.save([change])).toEqual([row]);
  expect(transport.saveRecords).toHaveBeenCalledWith([change]);
 });

 it('sends related changes in one atomic request',async()=>{
  const {store,transport}=setup();
  const second={...change,record_id:'case-2'};
  transport.saveRecords.mockResolvedValue({
   data:[row,{...row,record_id:'case-2'}],
   error:null
  });
  await store.save([change,second]);
  expect(transport.saveRecords).toHaveBeenCalledTimes(1);
  expect(transport.saveRecords).toHaveBeenCalledWith([
   change,second
  ]);
 });

 it('rejects invalid changes before contacting the database',async()=>{
  const {store,transport}=setup();
  await expect(store.save([])).rejects.toThrow();
  expect(transport.saveRecords).not.toHaveBeenCalled();
 });

 it('reports version conflicts without retrying',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:null,
   error:{code:'40001',message:'REVIEW_CONFLICT'}
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'conflict'
  });
  expect(transport.saveRecords).toHaveBeenCalledTimes(1);
 });

 it('reports denied write access',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:null,
   error:{code:'42501',message:'PILOT_ACCESS_DENIED'}
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'access'
  });
 });

 it('does not retry a write with an unknown outcome',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockRejectedValue(
   new Error('Connection lost')
  );
  await expect(store.save([change])).rejects.toMatchObject({
   code:'write-uncertain'
  });
  expect(transport.saveRecords).toHaveBeenCalledTimes(1);
 });

 it('rejects incomplete save confirmations',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:[],error:null
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'write-uncertain'
  });
 });

 it('rejects incorrect versions in save confirmations',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:[{...row,version:3}],error:null
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'write-uncertain'
  });
 });

 it('rejects incorrect identities in save confirmations',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:[{...row,record_id:'other'}],error:null
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'write-uncertain'
  });
 });
});

describe('save confirmation payload',()=>{
 it('rejects a confirmation with changed content',async()=>{
  const {store,transport}=setup();
  transport.saveRecords.mockResolvedValue({
   data:[{
    ...row,
    payload:{...payload,comment:'Unexpected change'}
   }],
   error:null
  });
  await expect(store.save([change])).rejects.toMatchObject({
   code:'write-uncertain'
  });
 });

 it('accepts equivalent JSON with reordered properties',async()=>{
  const {store,transport}=setup();
  const reordered={
   reviewer:payload.reviewer,
   comment:payload.comment,
   reason:payload.reason,
   decision:payload.decision
  };
  transport.saveRecords.mockResolvedValue({
   data:[{...row,payload:reordered}],
   error:null
  });
  await expect(store.save([change])).resolves.toEqual([
   {...row,payload:reordered}
  ]);
 });
});
