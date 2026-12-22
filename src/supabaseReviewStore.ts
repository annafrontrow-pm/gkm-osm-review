import {
 validateReviewChanges,
 validReviewRecordType,
 validReviewPayload,
 type ReviewRecord,
 type ReviewChange,
 type ReviewStore
} from './reviewStore';

type DatabaseError={
 code?:string;
 message:string;
};

type DatabaseResult={
 data:unknown;
 error:DatabaseError|null;
};

export interface ReviewTransport{
 checkMembership():Promise<boolean>;
 readPage(from:number,to:number):Promise<DatabaseResult>;
 saveRecords(changes:readonly ReviewChange[]):Promise<DatabaseResult>;
}

type ErrorCode=
 'access'|
 'conflict'|
 'read-failed'|
 'invalid-response'|
 'write-uncertain';

export class ReviewStoreError extends Error{
 constructor(
  public readonly code:ErrorCode,
  message:string
 ){
  super(message);
  this.name='ReviewStoreError';
 }
}

const record=(v:unknown):v is Record<string,unknown>=>
 v!==null && typeof v==='object' && !Array.isArray(v);

const id=(v:unknown):v is string=>
 typeof v==='string' && v.trim().length>0;

const identity=(v:{record_type:string;record_id:string})=>
 JSON.stringify([v.record_type,v.record_id]);

function validRow(v:unknown):v is ReviewRecord{
 if(!record(v) ||
    !validReviewRecordType(v.record_type) ||
    !id(v.record_id) ||
    typeof v.version!=='number' ||
    !Number.isSafeInteger(v.version) ||
    v.version<1 ||
    !id(v.updated_by) ||
    typeof v.updated_at!=='string' ||
    !Number.isFinite(Date.parse(v.updated_at)) ||
    typeof v.deleted!=='boolean' ||
    !record(v.payload))return false;

 return v.deleted
  ?Object.keys(v.payload).length===0
  :validReviewPayload(v.record_type,v.payload);
}

function parseRows(data:unknown):ReviewRecord[]{
 if(!Array.isArray(data)||!data.every(validRow)){
  throw new ReviewStoreError(
   'invalid-response',
   'Databasen returnerade ogiltiga granskningsposter.'
  );
 }

 const seen=new Set<string>();

 for(const row of data){
  const key=identity(row);
  if(seen.has(key)){
   throw new ReviewStoreError(
    'invalid-response',
    'Databasen returnerade duplicerade granskningsposter.'
   );
  }
  seen.add(key);
 }

 return data;
}

function equalJson(a:unknown,b:unknown):boolean{
 if(a===b)return true;

 if(Array.isArray(a)||Array.isArray(b)){
  return Array.isArray(a) &&
   Array.isArray(b) &&
   a.length===b.length &&
   a.every((value,index)=>equalJson(value,b[index]));
 }

 if(!record(a)||!record(b))return false;

 const keys=Object.keys(a);

 return keys.length===Object.keys(b).length &&
  keys.every(key=>
   Object.hasOwn(b,key) && equalJson(a[key],b[key])
  );
}

function uncertainWrite(){
 return new ReviewStoreError(
  'write-uncertain',
  'Sparningen kunde inte bekräftas. Läs in aktuell status innan du försöker igen.'
 );
}

export function createSupabaseReviewStore(
 transport:ReviewTransport,
 pageSize=500
):ReviewStore{
 if(!Number.isSafeInteger(pageSize) ||
    pageSize<1 || pageSize>1000){
  throw Error('Ogiltig sidstorlek.');
 }

 async function requireMembership(){
  let active:boolean;

  try{
   active=await transport.checkMembership();
  }catch{
   throw new ReviewStoreError(
    'read-failed',
    'Medlemskapet kunde inte kontrolleras.'
   );
  }

  if(!active){
   throw new ReviewStoreError(
    'access',
    'Du saknar aktiv behörighet till piloten.'
   );
  }
 }

 return {
  async load(){
   await requireMembership();

   const rows:ReviewRecord[]=[];
   const seen=new Set<string>();

   for(let from=0;;from+=pageSize){
    let result:DatabaseResult;

    try{
     result=await transport.readPage(
      from,from+pageSize-1
     );
    }catch{
     throw new ReviewStoreError(
      'read-failed',
      'Granskningarna kunde inte läsas in.'
     );
    }

    if(result.error){
     throw new ReviewStoreError(
      result.error.code==='42501'
       ?'access':'read-failed',
      'Granskningarna kunde inte läsas in.'
     );
    }

    const page=parseRows(result.data);

    if(page.length>pageSize){
     throw new ReviewStoreError(
      'invalid-response',
      'Databasen returnerade en ogiltig sida.'
     );
    }

    for(const row of page){
     const key=identity(row);

     if(seen.has(key)){
      throw new ReviewStoreError(
       'invalid-response',
       'Granskningsposter duplicerades vid inläsning.'
      );
     }

     seen.add(key);
     rows.push(row);
    }

    if(page.length<pageSize)break;
   }

   await requireMembership();
   return rows;
  },

  async save(changes){
   validateReviewChanges(changes);

   const snapshot=structuredClone(changes);
   await requireMembership();

   let result:DatabaseResult;

   try{
    result=await transport.saveRecords(snapshot);
   }catch{
    throw uncertainWrite();
   }

   if(result.error){
    if(result.error.code==='40001'){
     throw new ReviewStoreError(
      'conflict',
      'Granskningen har ändrats av en annan användare.'
     );
    }

    if(result.error.code==='42501'){
     throw new ReviewStoreError(
      'access',
      'Du saknar behörighet att spara.'
     );
    }

    throw uncertainWrite();
   }

   try{
    const rows=parseRows(result.data);

    if(rows.length!==snapshot.length){
     throw uncertainWrite();
    }

    const expected=new Map(
     snapshot.map(change=>[identity(change),change])
    );

    for(const row of rows){
     const change=expected.get(identity(row));

     if(!change ||
        row.version!==change.expected_version+1 ||
        row.deleted!==(change.deleted===true) ||
        !equalJson(
         row.payload,
         change.deleted===true
          ?{}
          :JSON.parse(JSON.stringify(change.payload))
        )){
      throw uncertainWrite();
     }

     expected.delete(identity(row));
    }

    if(expected.size!==0){
     throw uncertainWrite();
    }

    return rows;
   }catch{
    throw uncertainWrite();
   }
  }
 };
}
