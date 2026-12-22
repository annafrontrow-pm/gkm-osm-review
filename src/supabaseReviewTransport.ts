import type {SupabaseClient} from '@supabase/supabase-js';
import type {ReviewTransport} from './supabaseReviewStore';

export function createSupabaseReviewTransport(
 client:SupabaseClient
):ReviewTransport{
 return {
  async checkMembership(){
   const {data,error}=await client.auth.getUser();

   if(error){
    if(error.name==='AuthSessionMissingError')return false;
    throw error;
   }

   if(!data.user)return false;

   const membership=await client
    .from('pilot_members')
    .select('active')
    .eq('user_id',data.user.id)
    .maybeSingle();

   if(membership.error)throw membership.error;

   return membership.data?.active===true;
  },

  async readPage(from,to){
   const {data,error}=await client
    .from('review_records')
    .select('record_type,record_id,payload,version,updated_at,updated_by,deleted')
    .order('record_type',{ascending:true})
    .order('record_id',{ascending:true})
    .range(from,to);

   return {data,error};
  },

  async saveRecords(changes){
   const {data,error}=await client.rpc(
    'save_review_records',
    {p_changes:changes}
   );

   return {data,error};
  }
 };
}
