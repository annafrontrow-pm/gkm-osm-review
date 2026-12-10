import {toLonLat} from 'ol/proj';
import {getDistance} from 'ol/sphere';
export const NODE_TOLERANCE_METERS=0.05;
import type { VerifiedWay } from './osmChange';
export async function verifyOsmWay(wayId:string,vertices:number[][]|undefined,rawIds:unknown,request:typeof fetch=fetch,parse:(xml:string)=>Document=xml=>new DOMParser().parseFromString(xml,'application/xml')):Promise<VerifiedWay>{
        if(!vertices||!Array.isArray(rawIds)||vertices.length!==rawIds.length||!rawIds.every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0))throw new Error('OSM-way '+wayId+' saknar komplett lokalt nodunderlag.');
        const response=await request('https://api.openstreetmap.org/api/0.6/way/'+wayId+'/full');
        if(!response.ok)throw new Error('OSM API HTTP '+response.status+' för '+wayId);
        const doc=parse(await response.text());
        if(doc.querySelector('parsererror'))throw new Error('Ogiltigt OSM XML för '+wayId);
        const way=Array.from(doc.getElementsByTagName('way')).find(w=>w.getAttribute('id')===wayId);
        const version=way?.getAttribute('version');
        if(!way||!version||!/^\d+$/.test(version))throw new Error('Version saknas för OSM-way '+wayId);
        const ids=Array.from(way.getElementsByTagName('nd')).map(n=>n.getAttribute('ref')??'');
        if(ids.join(',')!==rawIds.map(String).join(','))throw new Error('OSM-way '+wayId+' har ändrats sedan underlaget skapades.');
        const nodes=new Map(Array.from(doc.getElementsByTagName('node')).map(n=>[n.getAttribute('id'),n]));
        for(const [index,id] of ids.entries()){
          const node=nodes.get(id);
          if(!node)throw new Error('OSM-nod '+id+' saknas i aktuellt underlag.');
          const lon=node.getAttribute('lon'),lat=node.getAttribute('lat');
          const local=vertices[index];
          if(lon===null||lat===null||!lon.trim()||!lat.trim()||!Number.isFinite(Number(lon))||!Number.isFinite(Number(lat))||Math.abs(Number(lon))>180||Math.abs(Number(lat))>90||!local||local.length<2||!local.every(Number.isFinite))throw new Error('Ogiltiga koordinater för OSM-nod '+id+'.');
          const distance=getDistance(toLonLat(local),[Number(lon),Number(lat)]);
          if(!Number.isFinite(distance)||distance>NODE_TOLERANCE_METERS)throw new Error('OSM-nod '+id+' har flyttats sedan underlaget skapades.');
        }
        const tags=Array.from(way.getElementsByTagName('tag')).map(t=>[t.getAttribute('k')??'',t.getAttribute('v')??''] as [string,string]);

 return {ids,vertices,version,tags};
}

export const REVIEW_TAG_KEYS=['highway','access','foot','layer','bridge','tunnel','bus','psv','access:conditional','foot:conditional','level','covered','crossing'] as const;
export function verifyReviewTags(wayId:string,local:Record<string,unknown>,current:Array<[string,string]>):void{
 const tags=new Map(current);
 for(const key of REVIEW_TAG_KEYS){
  const before=local[key]==null?undefined:String(local[key]);
  if(before!==tags.get(key))throw new Error('OSM-way '+wayId+': taggen '+key+' har ändrats sedan underlaget skapades. Granska på nytt.');
 }
}
