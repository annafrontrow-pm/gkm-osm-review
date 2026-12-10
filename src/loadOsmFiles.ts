type OsmFeature={type?:string;geometry?:{type?:string;coordinates?:number[][]};properties?:Record<string,string|number|number[]>};
type OsmCollection={type:'FeatureCollection';features:OsmFeature[]};
export async function loadOsmFiles(files:readonly string[],fetcher:typeof fetch=fetch):Promise<OsmCollection>{
 if(!files.length)throw new Error('OSM-underlag saknas.');
 const collections=await Promise.all([...new Set(files)].map(async file=>{
  const response=await fetcher(import.meta.env.BASE_URL+file,{cache:'no-store'});
  if(!response.ok)throw new Error('Kunde inte läsa '+file+' (HTTP '+response.status+').');
  const data=await response.json() as OsmCollection;
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw new Error('Ogiltig GeoJSON FeatureCollection: '+file);
  return data.features;
 }));
 const ways=new Map<string,OsmFeature>();
 for(const feature of collections.flat()){
  if(feature.geometry?.type!=='LineString')continue;
  const id=feature.properties?.osm_id;
  if(typeof id!=='number'&&typeof id!=='string')throw new Error('OSM-väg saknar ID.');
  const key=String(id),previous=ways.get(key);
  if(previous){
   const canonical=(f:OsmFeature)=>JSON.stringify([f.geometry,Object.entries(f.properties??{}).sort(([a],[b])=>a.localeCompare(b))]);
   if(canonical(previous)!==canonical(feature))throw new Error('Motstridiga OSM-vägar: '+key);
  }else ways.set(key,feature);
 }
 return {type:'FeatureCollection',features:[...ways.values()]};
}
