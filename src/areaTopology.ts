import LineString from 'ol/geom/LineString';
import { getDistance } from 'ol/sphere';
import { toLonLat } from 'ol/proj';
export type TopologyAnchor={endpoint:number;position:number[]|undefined;wayId:string};
export type TopologyWay={geometry:LineString|undefined;ids:unknown};
const validPosition=(p:number[]|undefined):p is number[]=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const validLine=(line:LineString)=>{const coords=line.getCoordinates();return coords.length>=2&&coords.every(validPosition)&&Number.isFinite(line.getLength())&&line.getLength()>0;};
export function topologyErrors(line:LineString,anchors:TopologyAnchor[],findWay:(index:number,wayId:string)=>TopologyWay|undefined):string[]{
 if(!validLine(line))return ['Korridoren saknar giltig geometri eller positiv längd.'];
 const coords=line.getCoordinates();
    const errors:string[]=[];
    for(const endpoint of [0,1])if(anchors.filter(a=>a.endpoint===endpoint).length!==1)errors.push('Ändpunkt '+(endpoint+1)+' saknas eller är dubbel.');
    const seen=new Set<number>();
    for(const anchor of anchors){
      const index=anchor.endpoint;
      if(!Number.isSafeInteger(index)||index<0){errors.push('Ogiltigt anslutningsindex.');continue;}
      if(index>=2&&seen.has(index))errors.push('Dubbelt internt anslutningsindex '+index+'.');
      seen.add(index);
      const label=index<2?'Ändpunkt '+(index+1):'Intern anslutning '+(index-1);
      const position=anchor.position;
      const wayId=anchor.wayId;
      if(!position||!/^\d+$/.test(wayId)){errors.push(label+': inte bekräftad.');continue;}
      if(!validPosition(position)){errors.push(label+': ogiltig koordinat.');continue;}
      const way=findWay(index,wayId);
      const geometry=way?.geometry;
      const ids=way?.ids;
      if(!geometry||!validLine(geometry)||!Array.isArray(ids)||ids.length!==geometry.getCoordinates().length||!ids.every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0)){errors.push(label+': OSM-nodunderlag saknas.');continue;}
      const target=index===0?coords[0]:index===1?coords[coords.length-1]:line.getClosestPoint(position);
      if(getDistance(toLonLat(target),toLonLat(position))>0.001)errors.push(label+': ligger inte på korridoren.');
      if(getDistance(toLonLat(geometry.getClosestPoint(position)),toLonLat(position))>0.001)errors.push(label+': ligger inte på vald OSM-väg.');
    }
 return errors;
}
