import LineString from 'ol/geom/LineString';
import type { OsmCandidate } from './osmCandidateAnalysis';

export type CorridorCandidate = OsmCandidate & { sourceIndices: number[] };
type Piece = { a: number[]; b: number[]; mid: number[]; dir: number[]; source: number };
type Group = { pieces: Piece[]; axis: number[]; origin: number[]; min: number; max: number; source: Set<number> };
const dist=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1];
const sub=(a:number[],b:number[])=>[a[0]-b[0],a[1]-b[1]];
const project=(p:number[],g:Group)=>dot(sub(p,g.origin),g.axis);
const lateral=(p:number[],g:Group)=>Math.abs(dot(sub(p,g.origin),[-g.axis[1],g.axis[0]]));

// Preliminary corridor grouping for display, not a topological OSM network.
// Only nearly collinear, close, overlapping pieces share a corridor.
// Distinct branches, crossings and gaps remain separate.
export function buildCandidateCorridors(input:OsmCandidate[], corridorWidth=1.25):CorridorCandidate[] {
  const pieces:Piece[]=[];
  input.forEach((candidate,source)=>{
    const line=candidate.line, length=line.getLength();
    const count=Math.max(1,Math.ceil(length/2));
    for(let i=0;i<count;i++){
      const a=line.getCoordinateAt(i/count),b=line.getCoordinateAt((i+1)/count);
      const d=dist(a,b);
      if(d<0.05)continue;
      pieces.push({a,b,mid:[(a[0]+b[0])/2,(a[1]+b[1])/2],dir:[(b[0]-a[0])/d,(b[1]-a[1])/d],source});
    }
  });
  const groups:Group[]=[];
  // Grouping short pieces is independent of original candidate boundaries.
  for(const piece of pieces){
    let best:Group|undefined;
    let score=Infinity;
    for(const group of groups){
      const angle=Math.abs(dot(piece.dir,group.axis));
      if(angle<0.97)continue;
      const cross=lateral(piece.mid,group);
      if(cross>corridorWidth)continue;
      const t=project(piece.mid,group);
      const gap=Math.max(group.min-t,t-group.max,0);
      if(gap>2.5)continue;
      const cost=cross+gap;
      if(cost<score){score=cost;best=group;}
    }
    if(!best){
      const axis=piece.dir;
      const length=dist(piece.a,piece.b);
      groups.push({pieces:[piece],axis,origin:piece.a,min:0,max:length,source:new Set([piece.source])});
    }else{
      best.pieces.push(piece);
      best.source.add(piece.source);
      best.min=Math.min(best.min,project(piece.a,best),project(piece.b,best));
      best.max=Math.max(best.max,project(piece.a,best),project(piece.b,best));
    }
  }
  // Merge only unambiguously collinear corridor groups, including partial overlaps.
  let changed=true;
  while(changed){
    changed=false;
    outer:for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
      const a=groups[i],b=groups[j];
      if(Math.abs(dot(a.axis,b.axis))<0.97)continue;
      if(lateral(b.origin,a)>corridorWidth)continue;
      const b0=project(b.origin,a),b1=b0+dot(b.axis,a.axis)*b.max;
      const b2=b0+dot(b.axis,a.axis)*b.min;
      const lo=Math.min(b1,b2),hi=Math.max(b1,b2);
      if(Math.max(a.min-lo,lo-a.max,a.min-hi,hi-a.max,0)>2.5 && (hi<a.min-2.5||lo>a.max+2.5))continue;
      for(const p of b.pieces){
        a.pieces.push(p);a.source.add(p.source);
        a.min=Math.min(a.min,project(p.a,a),project(p.b,a));
        a.max=Math.max(a.max,project(p.a,a),project(p.b,a));
      }
      groups.splice(j,1);changed=true;break outer;
    }
  }
  const result:CorridorCandidate[]=[];
  for(const group of groups){
    const step=2;
    const n=Math.max(1,Math.ceil((group.max-group.min)/step));
    const coords:number[][]=[];
    for(let i=0;i<=n;i++){
      const t=group.min+(group.max-group.min)*i/n;
      const nearby=group.pieces.filter(p=>{
        const x=project(p.a,group),y=project(p.b,group);
        return t>=Math.min(x,y)-1.1&&t<=Math.max(x,y)+1.1;
      });
      if(!nearby.length){
        if(coords.length>1){
          const line=new LineString(coords);
          const sourceIndices=[...group.source];
          const original=input[sourceIndices[0]];
          result.push({...original,line,length:line.getLength(),sourceIndices});
        }
        coords.length=0;
        continue;
      }
      let sum=0;
      for(const piece of nearby){
        const x=project(piece.a,group),y=project(piece.b,group);
        const fraction=Math.abs(y-x)<0.001?0.5:Math.max(0,Math.min(1,(t-x)/(y-x)));
        const p=[piece.a[0]+fraction*(piece.b[0]-piece.a[0]),piece.a[1]+fraction*(piece.b[1]-piece.a[1])];
        sum+=dot(sub(p,group.origin),[-group.axis[1],group.axis[0]]);
      }
      const offset=sum/nearby.length;
      coords.push([group.origin[0]+t*group.axis[0]-offset*group.axis[1],group.origin[1]+t*group.axis[1]+offset*group.axis[0]]);
    }
    if(coords.length>1){
      const line=new LineString(coords);
      const sourceIndices=[...group.source];
      const original=input[sourceIndices[0]];
      result.push({...original,line,length:line.getLength(),sourceIndices});
    }
  }
  return result;
}
