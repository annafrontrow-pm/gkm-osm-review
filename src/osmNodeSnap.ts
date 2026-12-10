type NodeMarker={id:string;coordinates:number[];wayIds:string[]};
export function nearestOsmNode(position:number[],nodes:NodeMarker[],resolution:number):NodeMarker|null{
 if(!Number.isFinite(resolution)||resolution<=0)return null;
 let best:NodeMarker|null=null;
 let distance=Math.min(8*resolution,12);
 for(const node of nodes){
  if(!node.wayIds.length)continue;
  const d=Math.hypot(node.coordinates[0]-position[0],node.coordinates[1]-position[1]);
  if(Number.isFinite(d)&&d<=distance){best=node;distance=d;}
 }
 return best;
}
export function anchorColor(wayId:string,nodeId:string|null):string{
 return !wayId?'#b91c1c':nodeId?'#027a48':'#f59e0b';
}
