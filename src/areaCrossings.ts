import {toLonLat} from 'ol/proj';
import {getDistance} from 'ol/sphere';
export type CrossingWay={wayId:string;vertices:number[][];bridge?:unknown;tunnel?:unknown;layer?:unknown};
export type CrossingAnchor={position:number[];wayId?:string;suggestedWayId?:string};
export function findAreaCrossings(coords:number[][],ways:CrossingWay[],existing:CrossingAnchor[]=[],rejected:number[][]=[]):CrossingAnchor[]{
 const result:CrossingAnchor[]=[];
 if(coords.length<2)return result;
 const near=(a:number[],b:number[])=>getDistance(toLonLat(a),toLonLat(b))<0.15;
 for(const way of ways){
  if(['yes','viaduct','movable'].includes(String(way.bridge))||['yes','culvert'].includes(String(way.tunnel))||Number(way.layer??0)!==0)continue;
  const {vertices,wayId}=way;
  if(!wayId)continue;
  for(let i=1;i<coords.length;i++)for(let j=1;j<vertices.length;j++){
   const a=coords[i-1],b=coords[i],c=vertices[j-1],d=vertices[j];
   const rx=b[0]-a[0],ry=b[1]-a[1],sx=d[0]-c[0],sy=d[1]-c[1];
   const det=rx*sy-ry*sx;
   if(Math.abs(det)<1e-9)continue;
   const qx=c[0]-a[0],qy=c[1]-a[1];
   const t=(qx*sy-qy*sx)/det,u=(qx*ry-qy*rx)/det;
   if(t<0||t>1||u<0||u>1)continue;
   const position=[a[0]+t*rx,a[1]+t*ry];
   if(rejected.some(p=>near(p,position)))continue;
   if([coords[0],coords[coords.length-1]].some(p=>near(p,position)))continue;
   if([...existing,...result].some(f=>(f.wayId===wayId||f.suggestedWayId===wayId)&&near(f.position,position)))continue;
   result.push({position,suggestedWayId:wayId});
  }
 }
 return result;
}
