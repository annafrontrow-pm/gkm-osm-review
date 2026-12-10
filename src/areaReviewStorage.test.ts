import {describe,it,expect,vi} from 'vitest';
import {readAreaReview,saveAreaReview,type AreaReview} from './areaReviewStorage';
import {captureMergeSnapshot} from './reviewMerge';
const storage=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};};
const review=():AreaReview=>{
 const state={drafts:{0:{coordinates:[[0,0],[10,0]],anchors:[{coordinates:[0,0],endpoint:0,wayId:'1',nodeId:'2'},{coordinates:[5,0],endpoint:2,wayId:'',nodeId:null,suggestedWayId:'3'}]}},decisions:{0:'keep' as const},hidden:{1:0},rejected:{0:[[7,0]]}};
 return {...state,signature:'sig',history:[captureMergeSnapshot(0,1,state)]};
};
describe('area review persistence',()=>{
 it('round trips complete review including history and anchor metadata',()=>{const s=storage(),r=review();saveAreaReview(s,'A',r);expect(readAreaReview(s,'A','sig')).toEqual(r);});
 it('returns null for missing review',()=>expect(readAreaReview(storage(),'A','sig')).toBeNull());
 it('isolates areas',()=>{const s=storage();saveAreaReview(s,'A',review());expect(readAreaReview(s,'B','sig')).toBeNull();});
 it('preserves existing storage key',()=>{const s=storage();saveAreaReview(s,'A',review());expect(s.getItem('gkm-area-review-v1:A')).not.toBeNull();});
 it('rejects changed signature without altering saved data',()=>{const s=storage();saveAreaReview(s,'A',review());const raw=s.getItem('gkm-area-review-v1:A');expect(()=>readAreaReview(s,'A','new')).toThrow('kandidatunderlaget har ändrats');expect(s.getItem('gkm-area-review-v1:A')).toBe(raw);});
 it('accepts legacy missing optional collections',()=>{const s=storage();s.setItem('gkm-area-review-v1:A',JSON.stringify({signature:'sig'}));expect(readAreaReview(s,'A','sig')).toEqual({signature:'sig',drafts:{},decisions:{},hidden:{},rejected:{},history:[]});});
 it('rejects malformed JSON',()=>{const s=storage();s.setItem('gkm-area-review-v1:A','{');expect(()=>readAreaReview(s,'A','sig')).toThrow();});
 it.each([null,[],42,{}, {signature:42}])('rejects invalid root %j',value=>{const s=storage();s.setItem('gkm-area-review-v1:A',JSON.stringify(value));expect(()=>readAreaReview(s,'A','sig')).toThrow('Ogiltig');});
 it.each([{drafts:[]},{drafts:{x:{}}},{drafts:{0:{coordinates:[[0,0]],anchors:[]}}},{drafts:{0:{coordinates:[[0,0],[null,0]],anchors:[]}}},{drafts:{0:{coordinates:[[0,0],[1,0]],anchors:[{}]}}},{decisions:{0:'approved'}},{hidden:{0:-1}},{rejected:{0:[[0]]}},{history:{}},{history:[{first:0,second:1}]}])('rejects malformed collection %j',patch=>{const s=storage();s.setItem('gkm-area-review-v1:A',JSON.stringify({...review(),...patch}));expect(()=>readAreaReview(s,'A','sig')).toThrow('Ogiltig');});
 it('propagates read failure',()=>expect(()=>readAreaReview({getItem:()=>{throw Error('denied');},setItem:vi.fn()},'A','sig')).toThrow('denied'));
 it('propagates quota failure',()=>expect(()=>saveAreaReview({getItem:()=>null,setItem:()=>{throw Error('quota');}},'A',review())).toThrow('quota'));
});
