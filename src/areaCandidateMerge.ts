import LineString from 'ol/geom/LineString';
import type { OsmCandidate } from './osmCandidateAnalysis';

export type MergedAreaCandidate = OsmCandidate & { sourceIndices: number[] };
type End = { index: number; atStart: boolean; point: number[]; outward: number[] };
const distance = (a: number[], b: number[]) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const direction = (a: number[], b: number[]) => {
  const d=distance(a,b);
  return d ? [(b[0]-a[0])/d,(b[1]-a[1])/d] : [0,0];
};
const dot = (a: number[],b: number[]) => a[0]*b[0]+a[1]*b[1];

// Merge fragments only at matching endpoints with a compatible tangent.
// Crossings in the middle of a line are never treated as connections.
// The resulting center of a joined endpoint is an approximation, not OSM geometry.
export function mergeAreaCandidates(input: OsmCandidate[], endpointTolerance=1.5): MergedAreaCandidate[] {
  const lines: MergedAreaCandidate[]=input.filter(c=>c.line.getLength()>0).map((c,i)=>({...c,sourceIndices:[i]}));
  const endpoints=(items:MergedAreaCandidate[]):End[]=>items.flatMap((item,index)=>{
    const coords=item.line.getCoordinates();
    if(coords.length<2)return [];
    return [
      {index,atStart:true,point:coords[0],outward:direction(coords[1],coords[0])},
      {index,atStart:false,point:coords[coords.length-1],outward:direction(coords[coords.length-2],coords[coords.length-1])}
    ];
  });
  // Iterative chain merging stops at ambiguous junctions and near-parallel paths.
  for(let pass=0;pass<input.length;pass++){
    const ends=endpoints(lines);
    const matches=new Map<string,Array<{ other:End; distance:number }>>();
    const id=(e:End)=>e.index+':'+(e.atStart?'s':'e');
    for(let i=0;i<ends.length;i++)for(let j=i+1;j<ends.length;j++){
      const a=ends[i],b=ends[j];
      if(a.index===b.index)continue;
      const d=distance(a.point,b.point);
      // Outward tangents should point in opposite directions at a join.
      if(d>endpointTolerance||dot(a.outward,b.outward)>-0.85)continue;
      matches.set(id(a),[...(matches.get(id(a))??[]),{other:b,distance:d}]);
      matches.set(id(b),[...(matches.get(id(b))??[]),{other:a,distance:d}]);
    }
    let joined=false;
    for(const a of ends){
      const options=matches.get(id(a))??[];
      if(options.length!==1)continue;
      const b=options[0].other;
      const reverse=matches.get(id(b))??[];
      if(reverse.length!==1||reverse[0].other.index!==a.index)continue;
      const first=lines[a.index],second=lines[b.index];
      const ac=first.line.getCoordinates(),bc=second.line.getCoordinates();
      const left=a.atStart?[...ac].reverse():ac;
      const right=b.atStart?bc:[...bc].reverse();
      const junction=[(left[left.length-1][0]+right[0][0])/2,(left[left.length-1][1]+right[0][1])/2];
      const coords=[...left.slice(0,-1),junction,...right.slice(1)];
      const mergedLine=new LineString(coords);
      const merged:MergedAreaCandidate={...first,line:mergedLine,length:mergedLine.getLength(),endWay:second.endWay,sourceIndices:[...first.sourceIndices,...second.sourceIndices]};
      lines.splice(Math.max(a.index,b.index),1);
      lines.splice(Math.min(a.index,b.index),1);
      lines.push(merged);
      joined=true;
      break;
    }
    if(!joined)break;
  }
  // Collapse nearly coincident complete paths into one sampled centerline.
  // Partial overlaps and branching paths deliberately remain separate.
  const used=new Set<number>();
  const centered:MergedAreaCandidate[]=[];
  const samples=(line:LineString,count:number)=>Array.from({length:count+1},(_,i)=>line.getCoordinateAt(i/count));
  const parallel=(a:LineString,b:LineString)=>{
    const aa=a.getCoordinates(),bb=b.getCoordinates();
    const av=direction(aa[0],aa[aa.length-1]),bv=direction(bb[0],bb[bb.length-1]);
    return Math.abs(dot(av,bv))>=0.94;
  };
  for(let i=0;i<lines.length;i++){
    if(used.has(i))continue;
    const base=lines[i],group=[base];
    used.add(i);
    const baseLength=base.line.getLength();
    for(let j=i+1;j<lines.length;j++){
      if(used.has(j))continue;
      const other=lines[j],otherLength=other.line.getLength();
      if(Math.abs(baseLength-otherLength)>Math.max(2,baseLength*0.15)||!parallel(base.line,other.line))continue;
      const a=samples(base.line,Math.max(4,Math.ceil(baseLength/2)));
      const b=other.line;
      const bCoords=b.getCoordinates();
      const reversed=distance(a[0],bCoords[bCoords.length-1])<distance(a[0],bCoords[0]);
      const bs=samples(b,a.length-1);
      if(reversed)bs.reverse();
      const offsets=a.map((p,k)=>distance(p,bs[k]));
      if(Math.max(...offsets)>1.5)continue;
      group.push(other);
      used.add(j);
    }
    if(group.length===1){centered.push(base);continue;}
    const count=Math.max(4,Math.ceil(baseLength/2));
    const reference=samples(base.line,count);
    const aligned=group.map(item=>{
      const coords=item.line.getCoordinates();
      const reverse=distance(reference[0],coords[coords.length-1])<distance(reference[0],coords[0]);
      const points=samples(item.line,count);
      return reverse?points.reverse():points;
    });
    const coords=reference.map((_,k)=>[
      aligned.reduce((sum,points)=>sum+points[k][0],0)/aligned.length,
      aligned.reduce((sum,points)=>sum+points[k][1],0)/aligned.length
    ]);
    const line=new LineString(coords);
    centered.push({...base,line,length:line.getLength(),sourceIndices:[...new Set(group.flatMap(item=>item.sourceIndices))]});
  }
  return centered;
}
