import {useState} from 'react';
import {inventoryLegacyReviews,queueKey,reviewsKey} from './legacyReviewInventory';

const messages:Record<string,string>={
 'missing-identity':'Koppling till område eller sträcka saknas',
 'mixed-identity':'Har både områdes- och sträckidentitet',
 'route-only':'Sträckförslag utan områdeskoppling',
 'duplicate-identity':'Flera köposter för samma korridor',
 'missing-area':'Områdesgranskningen saknas eller kan inte läsas',
 'changed-signature':'Kandidatunderlaget skiljer sig',
 'invalid-candidate-reference':'Korridoren kan inte verifieras mot kandidatunderlaget',
 'merged':'Korridoren har sammanfogats',
 'not-kept':'Beslut att behålla korridoren saknas',
 'missing-draft':'Utkast saknas',
 tags:'Attributen skiljer sig',geometry:'Sträckningen skiljer sig',
 anchors:'Anslutningarna skiljer sig','incomplete-anchors':'Ofullständiga eller dubbla anslutningar'
};
const statuses={approved:'Godkänd',draft:'Påbörjad',rejected:'Avvisad',stale:'Behöver godkännas på nytt'};
type Report=ReturnType<typeof inventoryLegacyReviews>;

export function ReviewInventory({names}:{names:Record<string,string>}){
 const [report,setReport]=useState<Report|null>(null);
 const [failed,setFailed]=useState(false);
 const [open,setOpen]=useState(false);
 function refresh(){
  try{setReport(inventoryLegacyReviews(localStorage));setFailed(false);}
  catch{setReport(null);setFailed(true);}
 }
 const areaName=(id:string)=>Object.hasOwn(names,id)?names[id]:id;
 const flagged=report?.comparisons.filter(c=>c.issues.length>0).length;
 return <div style={{marginBottom:16,border:'1px solid #d0d5dd',borderRadius:10,background:'white',overflowWrap:'anywhere'}}>
  <button type="button" aria-expanded={open} aria-controls="saved-review-inventory"
   style={{padding:'14px 16px',width:'100%',background:'transparent',color:'#344054',border:0,textAlign:'left',fontWeight:600,cursor:'pointer'}}
   onClick={()=>{if(!open)refresh();setOpen(!open);}}>
   <span aria-hidden="true" style={{float:'right'}}>{open?'−':'+'}</span> Inventering av sparade granskningar
  </button>
  <div id="saved-review-inventory" hidden={!open} style={{padding:'0 16px 16px',fontSize:14,lineHeight:1.55}}>
   <button type="button" style={{float:'right',margin:'0 0 10px 8px',border:'1px solid #d0d5dd',borderRadius:7,background:'white',padding:'6px 12px',fontWeight:600,color:'#344054',cursor:'pointer'}} onClick={refresh}>Läs in igen</button>
   <p style={{marginTop:0}}>Skrivskyddad översikt över alla lokalt sparade poster, oavsett statusfilter.</p>
   {failed&&<p role="alert">Det gick inte att läsa webbläsarens lagring. Inga uppgifter visas.</p>}
   {report&&<>
    {report.invalid.length>0&&<div role="alert" style={{color:'#912018'}}>
     <strong>Vissa uppgifter kunde inte verifieras. Översikten kan vara ofullständig.</strong>
     <ul>{report.invalid.map(({key,entryId},i)=><li key={i}>
      {key===queueKey?'Granskningskö':key===reviewsKey?'Sträckbedömningar':'Område '+areaName(key.slice('gkm-area-review-v1:'.length))}
      {entryId&&' · '+entryId}
     </li>)}</ul>
    </div>}
    <div role="status" style={{clear:'both',background:'#f2f4f7',padding:12,borderRadius:8}}>
     Köposter med avvikelser eller oklar koppling <strong>{flagged} av {report.queue.size}</strong>
     <br/>Utkast utan köpost <strong>{report.unqueuedDrafts.length}</strong> · Sträckbedömningar <strong>{report.caseReviews.size}</strong>
    </div>
    {!report.invalid.length&&!report.queue.size&&!report.areas.size&&!report.caseReviews.size&&<p>Inga sparade granskningar hittades.</p>}
    {!!report.queue.size&&<>
     <p>Köposterna saknar nod-ID. Även när uppgifterna stämmer överens går det inte att bekräfta att samma OSM-noder användes.</p>
     {report.comparisons.map(({entryId,status,issues})=>{
      const entry=report.queue.get(entryId)!;
      const i=entry.areaIdentity;
      return <div key={entryId} style={{padding:'10px 0',borderTop:'1px solid #eaecf0'}}>
       <strong>{i?areaName(i.area)+' · Korridor '+(i.corridor+1):entry.caseId||entryId}</strong> · {statuses[status]}
       <div style={{color:issues.length?'#92400e':'#475467'}}>{issues.length?issues.map(k=>messages[k]).join(' · '):'De jämförbara uppgifterna stämmer överens.'}</div>
       {entryId!==entry.caseId&&<small style={{color:'#667085'}}>Köpost {entryId}</small>}
      </div>;
     })}
    </>}
    {!!report.areas.size&&<><h3>Områdesgranskningar</h3>
     {Array.from(report.areas,([area,r])=><div key={area} style={{padding:'8px 0',borderTop:'1px solid #eaecf0'}}>
      <strong>{areaName(area)}</strong> · Utkast {Object.keys(r.drafts).length} · Beslut {Object.keys(r.decisions).length} · Sammanfogningar {r.history.length}
     </div>)}
    </>}
    {!!report.unqueuedDrafts.length&&<><h3>Utkast utan köpost</h3>
     <ul>{report.unqueuedDrafts.map(({area,corridor})=><li key={area+':'+corridor}>{areaName(area)} · Korridor {corridor+1}</li>)}</ul>
    </>}
   </>}
  </div>
 </div>;
}
