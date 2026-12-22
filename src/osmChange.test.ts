import {describe,it,expect} from 'vitest';
import {generateOsmChange,requiredWayIds,type ExportEntry,type VerifiedWay} from './osmChange';
const proposal=():ExportEntry=>({id:'a',entry:{coordinates:[[0,0],[10,0],[20,0]],highway:'footway',surface:'asphalt',anchors:[{endpoint:0,wayId:'1',position:[0,0]},{endpoint:1,wayId:'2',position:[20,0]}]}});
const ways=()=>new Map<string,VerifiedWay>([
 ['1',{ids:['101','102'],vertices:[[0,0],[0,10]],version:'3',tags:[['highway','footway']]}],
 ['2',{ids:['201','202'],vertices:[[20,-10],[20,10]],version:'7',tags:[['highway','service'],['name','A & B']]}],
 ['3',{ids:['301','302'],vertices:[[10,-10],[10,10]],version:'2',tags:[['access','no'],['bus','yes']]}]
]);
describe('OSMChange',()=>{
 it('collects unique required ways',()=>expect([...requiredWayIds([proposal(),proposal()])]).toEqual(['1','2']));
 it('creates a valid change envelope',()=>{const {xml}=generateOsmChange([proposal()],ways());expect(xml).toContain('<osmChange version="0.6"');expect(xml).toContain('</osmChange>');expect(xml).not.toContain('<delete>');});
 it('reuses existing endpoint node',()=>expect(generateOsmChange([proposal()],ways()).xml).toContain('<nd ref="101" />'));
 it('modifies only ways receiving new nodes',()=>{const r=generateOsmChange([proposal()],ways());expect(r.modifiedWayCount).toBe(1);expect(r.xml).toContain('<way id="2" version="7"');expect(r.xml).not.toContain('<way id="1" version=');});
 it('preserves and escapes original tags',()=>expect(generateOsmChange([proposal()],ways()).xml).toContain('v="A &amp; B"'));
 it('preserves new way tags',()=>{const {xml}=generateOsmChange([proposal()],ways());expect(xml).toContain('k="highway" v="footway"');expect(xml).toContain('k="surface" v="asphalt"');});
 it('shares an inserted endpoint node with the existing way',()=>{const {xml}=generateOsmChange([proposal()],ways());const modified=xml.split('<modify>')[1];const id=modified.match(/<nd ref="(-\d+)" /)?.[1];expect(id).toBeDefined();expect(xml.split('</create>')[0]).toContain('<nd ref="'+id+'" />');});
 it('shares internal crossing node and preserves bus restrictions',()=>{const p=proposal();p.entry.anchors!.push({endpoint:2,wayId:'3',position:[10,0]});const r=generateOsmChange([p],ways());expect(r.modifiedWayCount).toBe(2);const road=r.xml.split('<way id="3"')[1];const id=road.match(/<nd ref="(-\d+)" /)?.[1];expect(id).toBeDefined();expect(r.xml.split('</create>')[0]).toContain('<nd ref="'+id+'" />');expect(road).toContain('k="access" v="no"');expect(road).toContain('k="bus" v="yes"');});
 it('deduplicates shared anchors across proposals',()=>{const r=generateOsmChange([proposal(),{...proposal(),id:'b'}],ways());expect(r.modifiedWayCount).toBe(1);expect(r.xml.split('<modify>')[1].match(/<nd ref="-\d+"/g)).toHaveLength(1);});
 it('does not mutate verified input',()=>{const w=ways();const before=JSON.stringify([...w]);generateOsmChange([proposal()],w);expect(JSON.stringify([...w])).toBe(before);});
 it('rejects missing geometry',()=>{const p=proposal();p.entry.coordinates=[];expect(()=>generateOsmChange([p],ways())).toThrow('ogiltig sparad geometri');});
 it('rejects missing anchors',()=>{const p=proposal();p.entry.anchors=[];expect(()=>generateOsmChange([p],ways())).toThrow('OSM-anslutningar');});
 it('rejects duplicate anchor index',()=>{const p=proposal();p.entry.anchors!.push(p.entry.anchors![0]);expect(()=>generateOsmChange([p],ways())).toThrow('OSM-anslutningar');});
 it('rejects missing verified way',()=>expect(()=>generateOsmChange([proposal()],new Map())).toThrow('OSM-way saknas'));
 it('rejects anchor away from existing way',()=>{const p=proposal();p.entry.anchors![1].position=[25,0];expect(()=>generateOsmChange([p],ways())).toThrow('ligger inte på OSM-way');});
 it('rejects internal anchor away from corridor',()=>{const p=proposal();p.entry.anchors!.push({endpoint:2,wayId:'3',position:[10,5]});expect(()=>generateOsmChange([p],ways())).toThrow('intern anslutning ligger inte på korridoren');});
 it('rejects missing highway tag',()=>{const p=proposal();p.entry.highway='';expect(()=>generateOsmChange([p],ways())).toThrow('vägtyp saknas');});
});

describe('Explicit OSM node identity',()=>{
 const withNode=(nodeId:string)=>{
  const p=proposal();
  p.entry.anchors![0]={
   ...p.entry.anchors![0],
   nodeId
  };
  return p;
 };

 it('uses the explicitly selected node instead of a nearby node',()=>{
  const w=ways();
  w.get('1')!.vertices=[[0,0],[0,0.1],[0,10]];
  w.get('1')!.ids=['101','103','102'];
  const r=generateOsmChange([withNode('103')],w);
  expect(r.xml).toContain('<nd ref="103" />');
  expect(r.xml).not.toContain('<nd ref="101" />');
 });

 it('rejects a selected node missing from the verified way',()=>{
  expect(()=>generateOsmChange([withNode('999')],ways()))
   .toThrow(/OSM-nod/);
 });

 it('rejects a selected node that has moved',()=>{
  const w=ways();
  w.get('1')!.vertices=[[0,0],[0,10]];
  expect(()=>generateOsmChange([withNode('102')],w))
   .toThrow(/OSM-nod/);
 });

 it('preserves explicit node identity at internal crossings',()=>{
  const p=proposal();
  const anchor={
   endpoint:2,wayId:'3',position:[10,0],nodeId:'303'
  };
  p.entry.anchors!.push(anchor);
  const w=ways();
  w.get('3')!.vertices=[[10,-10],[10,0],[10,10]];
  w.get('3')!.ids=['301','303','302'];
  const r=generateOsmChange([p],w);
  expect(r.xml).toContain('<nd ref="303" />');
  expect(r.modifiedWayCount).toBe(1);
 });

 it('rejects invalid explicit node identity',()=>{
  expect(()=>requiredWayIds([withNode('invalid')]))
   .toThrow();
 });

 it('retains geometric matching for legacy proposals',()=>{
  const r=generateOsmChange([proposal()],ways());
  expect(r.xml).toContain('<nd ref="101" />');
  expect(r.modifiedWayCount).toBe(1);
 });

 it('does not bypass explicit identity validation for shared anchors',()=>{
  const first=proposal();
  first.entry.anchors![0].position=[0,5];
  first.entry.coordinates[0]=[0,5];

  const second=withNode('999');
  second.id='b';
  second.entry.anchors![0].position=[0,5];
  second.entry.coordinates[0]=[0,5];

  expect(()=>generateOsmChange([first,second],ways()))
   .toThrow(/OSM-nod/);
 });
});
