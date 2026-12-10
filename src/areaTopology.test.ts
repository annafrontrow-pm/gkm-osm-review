import { describe, expect, it } from 'vitest';
import LineString from 'ol/geom/LineString';
import { topologyErrors, type TopologyAnchor, type TopologyWay } from './areaTopology';
const line=new LineString([[0,0],[20,0]]);
const anchors:TopologyAnchor[]=[{endpoint:0,position:[0,0],wayId:'1'},{endpoint:1,position:[20,0],wayId:'2'}];
const ways:Record<string,TopologyWay>=Object.fromEntries([0,20,10].map((x,i)=>[String(i+1),{geometry:new LineString([[x,-5],[x,5]]),ids:[10+i*2,11+i*2]}]));
const find=(index:number,id:string)=>index<2&&id==='3'?undefined:ways[id];
const check=(a=anchors)=>topologyErrors(line,a,find);
describe('local topology validation',()=>{
 it('accepts two valid endpoints',()=>expect(check()).toEqual([]));
 it('accepts confirmed internal crossing',()=>expect(check([...anchors,{endpoint:2,position:[10,0],wayId:'3'}])).toEqual([]));
 it('rejects missing start',()=>expect(check([anchors[1]]).join(' ')).toContain('Ändpunkt 1 saknas'));
 it('rejects missing end',()=>expect(check([anchors[0]]).join(' ')).toContain('Ändpunkt 2 saknas'));
 it('rejects duplicate endpoint',()=>expect(check([...anchors,anchors[0]]).join(' ')).toContain('dubbel'));
 it.each(['','abc','1.2'])('rejects unconfirmed way %s',wayId=>expect(check([{...anchors[0],wayId},anchors[1]]).join(' ')).toContain('inte bekräftad'));
 it('rejects missing position',()=>expect(check([{...anchors[0],position:undefined},anchors[1]]).join(' ')).toContain('inte bekräftad'));
 it('rejects missing way',()=>expect(check([{...anchors[0],wayId:'99'},anchors[1]]).join(' ')).toContain('OSM-nodunderlag saknas'));
 it.each([undefined,[],[1],[1,2,3],[1,0],[1,-2],[1,1.5],[1,'2']])('rejects invalid node IDs %j',ids=>{
  expect(topologyErrors(line,anchors,(i,id)=>id==='1'?{...ways[id],ids}:find(i,id)).join(' ')).toContain('OSM-nodunderlag saknas');
 });
 it('rejects endpoint away from corridor endpoint',()=>expect(check([{...anchors[0],position:[0,1]},anchors[1]]).join(' ')).toContain('ligger inte på korridoren'));
 it('rejects internal anchor off corridor',()=>expect(check([...anchors,{endpoint:2,position:[10,1],wayId:'3'}]).join(' ')).toContain('ligger inte på korridoren'));
 it('rejects anchor off selected OSM way',()=>expect(check([...anchors,{endpoint:2,position:[11,0],wayId:'3'}]).join(' ')).toContain('ligger inte på vald OSM-väg'));
 it('uses separate way eligibility for endpoints and internal crossings',()=>expect(check([{...anchors[0],wayId:'3'},anchors[1]]).join(' ')).toContain('OSM-nodunderlag saknas'));
});

describe('additional topology safeguards',()=>{
 it.each([[],[[0,0]],[[0,0],[0,0]],[[0,0],[NaN,0]],[[0,0],[Infinity,0]]])('rejects invalid corridor %j',(...coords)=>{
  expect(topologyErrors(new LineString(coords),anchors,find).join(' ')).toContain('Korridoren saknar giltig geometri');
 });
 it.each([-1,1.5,NaN,Infinity])('rejects invalid anchor index %s',endpoint=>expect(check([...anchors,{endpoint,position:[10,0],wayId:'3'}]).join(' ')).toContain('Ogiltigt anslutningsindex'));
 it('rejects duplicate internal index',()=>{
  const a={endpoint:2,position:[10,0],wayId:'3'};
  expect(check([...anchors,a,a]).join(' ')).toContain('Dubbelt internt anslutningsindex');
 });
 it.each([[NaN,0],[0,Infinity],[0],[]])('rejects invalid anchor coordinate %j',(...position)=>{
  expect(check([{...anchors[0],position},anchors[1]]).join(' ')).toContain('ogiltig koordinat');
 });
 it('rejects degenerate OSM way geometry',()=>expect(topologyErrors(line,anchors,(i,id)=>id==='1'?{geometry:new LineString([[0,0],[0,0]]),ids:[1,2]}:find(i,id)).join(' ')).toContain('OSM-nodunderlag saknas'));
});
