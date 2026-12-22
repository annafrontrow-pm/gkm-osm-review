import {describe,it,expect,vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createSupabaseReviewTransport} from './supabaseReviewTransport';

function setup(){
 const membership={
  select:vi.fn().mockReturnThis(),
  eq:vi.fn().mockReturnThis(),
  maybeSingle:vi.fn().mockResolvedValue({
   data:{active:true},error:null
  })
 };

 const records={
  select:vi.fn().mockReturnThis(),
  order:vi.fn().mockReturnThis(),
  range:vi.fn().mockResolvedValue({
   data:[],error:null
  })
 };

 const client={
  auth:{
   getUser:vi.fn().mockResolvedValue({
    data:{user:{id:'user-1'}},error:null
   })
  },
  from:vi.fn((table:string)=>{
   if(table==='pilot_members')return membership;
   if(table==='review_records')return records;
   throw Error('Unexpected table');
  }),
  rpc:vi.fn().mockResolvedValue({
   data:[],error:null
  })
 };

 return {
  client,membership,records,
  transport:createSupabaseReviewTransport(
   client as unknown as SupabaseClient
  )
 };
}

describe('Supabase review transport',()=>{
 it('checks membership for the authenticated user',async()=>{
  const {client,membership,transport}=setup();

  expect(await transport.checkMembership()).toBe(true);
  expect(client.from).toHaveBeenCalledWith('pilot_members');
  expect(membership.select).toHaveBeenCalledWith('active');
  expect(membership.eq).toHaveBeenCalledWith('user_id','user-1');
 });

 it('denies access without an authenticated user',async()=>{
  const {client,transport}=setup();
  client.auth.getUser.mockResolvedValue({
   data:{user:null},error:null
  });

  expect(await transport.checkMembership()).toBe(false);
  expect(client.from).not.toHaveBeenCalled();
 });

 it('denies access for inactive members',async()=>{
  const {membership,transport}=setup();
  membership.maybeSingle.mockResolvedValue({
   data:{active:false},error:null
  });

  expect(await transport.checkMembership()).toBe(false);
 });

 it('denies access when membership is missing',async()=>{
  const {membership,transport}=setup();
  membership.maybeSingle.mockResolvedValue({
   data:null,error:null
  });

  expect(await transport.checkMembership()).toBe(false);
 });

 it('distinguishes membership errors from missing access',async()=>{
  const {membership,transport}=setup();
  membership.maybeSingle.mockResolvedValue({
   data:null,error:{message:'Network failure'}
  });

  await expect(transport.checkMembership()).rejects.toThrow();
 });

 it('reads records with stable ordering and pagination',async()=>{
  const {client,records,transport}=setup();

  await transport.readPage(500,999);

  expect(client.from).toHaveBeenCalledWith('review_records');
  expect(records.order.mock.calls).toEqual([
   ['record_type',{ascending:true}],
   ['record_id',{ascending:true}]
  ]);
  expect(records.range).toHaveBeenCalledWith(500,999);
 });

 it('preserves database read errors',async()=>{
  const {records,transport}=setup();
  const result={
   data:null,error:{code:'42501',message:'Denied'}
  };
  records.range.mockResolvedValue(result);

  expect(await transport.readPage(0,499)).toEqual(result);
 });

 it('sends the entire batch in a single RPC call',async()=>{
  const {client,transport}=setup();
  const changes=[
   {
    record_type:'case_review' as const,
    record_id:'case-1',
    expected_version:2,
    deleted:true as const
   },
   {
    record_type:'queue_entry' as const,
    record_id:'queue-1',
    expected_version:3,
    deleted:true as const
   }
  ];

  await transport.saveRecords(changes);

  expect(client.rpc).toHaveBeenCalledTimes(1);
  expect(client.rpc).toHaveBeenCalledWith(
   'save_review_records',
   {p_changes:changes}
  );
 });

 it('preserves database conflict errors',async()=>{
  const {client,transport}=setup();
  const result={
   data:null,
   error:{code:'40001',message:'REVIEW_CONFLICT'}
  };
  client.rpc.mockResolvedValue(result);

  expect(await transport.saveRecords([
   {
    record_type:'case_review',
    record_id:'case-1',
    expected_version:1,
    deleted:true
   }
  ])).toEqual(result);
 });
});
