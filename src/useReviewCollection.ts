import type {ReviewStorage} from './memoryReviewStorage';
import {
 useEffect,useRef,useState,useSyncExternalStore,
 type SetStateAction
} from 'react';
import type {SharedReviewSession} from './sharedReviewSession';
import type {ReviewRecordType,ReviewPayload} from './reviewStore';

type SharedOptions={
 session:SharedReviewSession;
 recordType:ReviewRecordType;
};

const emptySubscribe=()=>()=>{};
const emptyState=()=>null;

// Keep readable entries available even when a sibling is corrupt.
// Shared mode must never read or write local review data.
export function useReviewCollection<T>(
 key:string,
 validate:(value:unknown)=>value is T,
 normalize:(data:Record<string,T>)=>Record<string,T>=data=>data,
 shared?:SharedOptions,
 storage:ReviewStorage=localStorage
){
 const [initial]=useState(()=>{
  if(shared){
   return {raw:null,data:{} as Record<string,T>,blocked:false};
  }
  try{
   const raw=storage.getItem(key);
   const parsed:unknown=raw===null?{}:JSON.parse(raw);
   if(!parsed || typeof parsed!=='object' || Array.isArray(parsed))throw Error();
   const entries=Object.entries(parsed);
   const valid=entries.filter(([id,v])=>id.trim() && validate(v));
   return {raw,data:normalize(Object.fromEntries(valid)),blocked:entries.length!==valid.length};
  }catch{
   return {raw:null,data:{} as Record<string,T>,blocked:true};
  }
 });

 const [data,setData]=useState(initial.data);
 const [error,setError]=useState(initial.blocked?'Alla poster kunde inte läsas. Sparandet är pausat.':'');
 const expected=useRef(initial.raw);

 const sharedState=useSyncExternalStore(
  shared?.session.subscribe ?? emptySubscribe,
  shared?.session.getState ?? emptyState
 );

 useEffect(()=>{
  if(shared || initial.blocked || data===initial.data)return;
  try{
   const raw=JSON.stringify(data);
   if(storage.getItem(key)!==expected.current){
    setError('Uppgifterna har ändrats i webbläsaren. Dina senaste ändringar har inte sparats.');
    return;
   }
   storage.setItem(key,raw);
   expected.current=raw;
   setError('');
  }catch{
   setError('Dina senaste ändringar kunde inte sparas i webbläsaren.');
  }
 },[initial,key,data,shared,storage]);



 if(shared && sharedState){
  const collection=sharedState.snapshot[shared.recordType] as Record<string,T>;

  function setSharedData(action:SetStateAction<Record<string,T>>){
   shared!.session.update(snapshot=>{
    const current=snapshot[shared!.recordType] as Record<string,T>;
    const next=typeof action==='function'
     ? action(current)
     : action;

    snapshot[shared!.recordType]=
     next as Record<string,ReviewPayload>;
   });
  }

  const sharedError=sharedState.status==='save-error'
   ? 'Dina senaste ändringar har inte sparats i gemensam lagring.'
   : '';

  return [collection,setSharedData,sharedError] as const;
 }

 return [data,setData,error] as const;
}
