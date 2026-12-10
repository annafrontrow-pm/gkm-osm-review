import {toLonLat} from 'ol/proj';
import {describe,it,expect,vi} from 'vitest';
import {verifyOsmWay,verifyReviewTags,REVIEW_TAG_KEYS} from './osmVerification';
const vertices=[[0,0],[20,0]];
const ids=[101,102];
const element=(attrs:Record<string,string>,children:Record<string,unknown[]>={})=>({getAttribute:(key:string)=>attrs[key]??null,getElementsByTagName:(key:string)=>children[key]??[]});
function fixture(options:{version?:string;refs?:string[];missing?:boolean;malformed?:boolean;status?:number;nodes?:Record<string,string>[] }={}){
 const way=element({id:'1',version:options.version??'7'},{nd:(options.refs??['101','102']).map(ref=>element({ref})),tag:[element({k:'access',v:'no'}),element({k:'bus',v:'yes'})]});
 const nodes=(options.nodes??vertices.map((p,i)=>{const [lon,lat]=toLonLat(p);return {id:String(ids[i]),lon:String(lon),lat:String(lat)};})).map(n=>element(n));
 const parse=vi.fn(()=>({querySelector:()=>options.malformed?{}:null,getElementsByTagName:(key:string)=>key==='node'?nodes:options.missing?[]:[way]}) as unknown as Document);
 const request=vi.fn(async()=>new Response('<osm/>',{status:options.status??200}));
 return {request,parse};
}
describe('current OSM way verification',()=>{
 it('returns verified version, geometry, IDs and tags',async()=>{
  const {request,parse}=fixture();
  expect(await verifyOsmWay('1',vertices,ids,request,parse)).toEqual({version:'7',vertices,ids:['101','102'],tags:[['access','no'],['bus','yes']]});
  expect(request).toHaveBeenCalledWith('https://api.openstreetmap.org/api/0.6/way/1/full');
 });
 it.each([undefined,[],[101],[101,0],[101,-2],[101,1.5],[101,'102']])('rejects invalid local node data %j',async(...args)=>{
  const raw=args.length===1&&args[0]===undefined?undefined:args;
  const {request,parse}=fixture();
  await expect(verifyOsmWay('1',vertices,raw,request,parse)).rejects.toThrow('komplett lokalt nodunderlag');
  expect(request).not.toHaveBeenCalled();
 });
 it('rejects missing local geometry',async()=>{const {request,parse}=fixture();await expect(verifyOsmWay('1',undefined,ids,request,parse)).rejects.toThrow('komplett lokalt nodunderlag');});
 it.each([404,429,500])('rejects HTTP %s',async status=>{const {request,parse}=fixture({status});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('HTTP '+status);expect(parse).not.toHaveBeenCalled();});
 it('rejects malformed XML',async()=>{const {request,parse}=fixture({malformed:true});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('Ogiltigt OSM XML');});
 it('rejects missing way',async()=>{const {request,parse}=fixture({missing:true});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('Version saknas');});
 it.each(['','abc','1.5'])('rejects invalid version %s',async version=>{const {request,parse}=fixture({version});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('Version saknas');});
 it.each([['102','101'],['101','103'],['101','102','103'],['101']])('rejects changed node sequence %j',async(...refs)=>{const {request,parse}=fixture({refs});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('har ändrats');});
 it('propagates network failure',async()=>{const {parse}=fixture();const request=vi.fn(async()=>{throw new Error('offline');});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('offline');});
});

describe('node coordinate verification',()=>{
 const nodes=(offset=0)=>vertices.map((p,i)=>{const [lon,lat]=toLonLat([p[0]+(i===0?offset:0),p[1]]);return {id:String(ids[i]),lon:String(lon),lat:String(lat)};});
 it('accepts rounding within tolerance',async()=>{const {request,parse}=fixture({nodes:nodes(0.02)});await expect(verifyOsmWay('1',vertices,ids,request,parse)).resolves.toBeDefined();});
 it('rejects moved node with unchanged ID',async()=>{const {request,parse}=fixture({nodes:nodes(0.1)});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('har flyttats');});
 it('rejects missing node',async()=>{const {request,parse}=fixture({nodes:nodes().slice(1)});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('saknas i aktuellt underlag');});
 it.each(['','NaN','Infinity','181'])('rejects invalid longitude %s',async lon=>{const n=nodes();n[0].lon=lon;const {request,parse}=fixture({nodes:n});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('Ogiltiga koordinater');});
 it('rejects invalid latitude',async()=>{const n=nodes();n[0].lat='91';const {request,parse}=fixture({nodes:n});await expect(verifyOsmWay('1',vertices,ids,request,parse)).rejects.toThrow('Ogiltiga koordinater');});
 it('rejects invalid local coordinates',async()=>{const {request,parse}=fixture();await expect(verifyOsmWay('1',[[NaN,0],vertices[1]],ids,request,parse)).rejects.toThrow('Ogiltiga koordinater');});
});

describe('review tag conflicts',()=>{
 it('accepts unchanged tags and unrelated name changes',()=>expect(()=>verifyReviewTags('1',{highway:'service',access:'no',name:'Old'},[['highway','service'],['access','no'],['name','New']])).not.toThrow());
 it.each([...REVIEW_TAG_KEYS])('rejects added tag %s',key=>expect(()=>verifyReviewTags('1',{},[[key,'yes']])).toThrow('taggen '+key));
 it('rejects removed tag',()=>expect(()=>verifyReviewTags('1',{foot:'no'},[])).toThrow('taggen foot'));
 it('rejects changed tag',()=>expect(()=>verifyReviewTags('1',{access:'yes'},[['access','no']])).toThrow('taggen access'));
 it('accepts numeric local layer matching string API value',()=>expect(()=>verifyReviewTags('1',{layer:0},[['layer','0']])).not.toThrow());
});
