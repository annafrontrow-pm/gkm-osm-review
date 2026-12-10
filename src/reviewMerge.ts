import {toLonLat} from 'ol/proj';
import {getDistance} from 'ol/sphere';
export function previewMerge(a:number[][],b:number[][]):{gap:number;coordinates:number[][]|null}{
 if(a.length<2||b.length<2)return {gap:Infinity,coordinates:null};
 const options=[[a,b],[a,[...b].reverse()],[[...a].reverse(),b],[[...a].reverse(),[...b].reverse()]];
 const distance=(x:number[][],y:number[][])=>getDistance(toLonLat(x[x.length-1]),toLonLat(y[0]));
 options.sort((x,y)=>distance(x[0],x[1])-distance(y[0],y[1]));
 const [left,right]=options[0];
 const gap=distance(left,right);
 if(!Number.isFinite(gap)||gap>5)return {gap,coordinates:null};
 return {gap,coordinates:[...left,...(gap<0.000001?right.slice(1):right)].map(p=>[...p])};
}

export type MergeAnchor={coordinates:number[];endpoint:number;wayId:string;nodeId:string|null;suggestedWayId?:string};
export function mergeAnchors(coordinates:number[][],previous:MergeAnchor[]):MergeAnchor[]{
 const near=(a:number[],b:number[])=>getDistance(toLonLat(a),toLonLat(b))<0.001;
 const anchors:MergeAnchor[]=[coordinates[0],coordinates[coordinates.length-1]].map((p,endpoint)=>{
  const match=previous.find(a=>near(a.coordinates,p)&&a.wayId);
  return {coordinates:[...p],endpoint,wayId:match?.wayId??'',nodeId:match?.nodeId??null};
 });
 for(const a of previous){
  if(!a.wayId&&a.endpoint<2)continue;
  if(anchors.some(b=>(b.wayId||b.suggestedWayId)===(a.wayId||a.suggestedWayId)&&near(b.coordinates,a.coordinates)))continue;
  anchors.push({...a,coordinates:[...a.coordinates],endpoint:anchors.length});
 }
 return anchors;
}

export type MergeReviewState={
 drafts:Record<number,{coordinates:number[][];anchors:MergeAnchor[];highway?:string;surface?:string}>;
 decisions:Record<number,'keep'|'reject'>;
 hidden:Record<number,number>;
 rejected:Record<number,number[][]>;
};
export type MergeSnapshot=MergeReviewState&{first:number;second:number};
export function captureMergeSnapshot(first:number,second:number,state:MergeReviewState):MergeSnapshot{
 return structuredClone({first,second,...state});
}
export function undoMerge(history:MergeSnapshot[]):MergeSnapshot|undefined{
 return history.pop();
}
export function mergedDecisions(decisions:MergeReviewState['decisions'],first:number,second:number):MergeReviewState['decisions']{
 const next={...decisions};delete next[first];delete next[second];return next;
}
