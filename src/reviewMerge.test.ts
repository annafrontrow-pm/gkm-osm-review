import {describe,it,expect} from 'vitest';
import {previewMerge,mergeAnchors,type MergeAnchor,captureMergeSnapshot,undoMerge,mergedDecisions,type MergeReviewState} from './reviewMerge';
const a=[[0,0],[10,0]],b=[[10,0],[20,0]];
describe('specialist merge preview',()=>{
 it.each([false,true])('handles first line reversal %s',reverse=>expect(previewMerge(reverse?[...a].reverse():a,b).coordinates).toEqual([[0,0],[10,0],[20,0]]));
 it.each([false,true])('handles second line reversal %s',reverse=>expect(previewMerge(a,reverse?[...b].reverse():b).coordinates).toEqual([[0,0],[10,0],[20,0]]));
 it('handles both reversed',()=>expect(previewMerge([...a].reverse(),[...b].reverse()).coordinates).toEqual([[0,0],[10,0],[20,0]]));
 it('retains both ends when gap is nonzero',()=>{const result=previewMerge(a,[[12,0],[20,0]]);expect(result.gap).toBeCloseTo(2,2);expect(result.coordinates).toEqual([[0,0],[10,0],[12,0],[20,0]]);});
 it('rejects gap greater than five meters',()=>expect(previewMerge(a,[[16,0],[20,0]]).coordinates).toBeNull());
 it('accepts gap below five meters',()=>expect(previewMerge(a,[[14.9,0],[20,0]]).coordinates).not.toBeNull());
 it('rejects empty first line',()=>expect(previewMerge([],b).coordinates).toBeNull());
 it('rejects one-point second line',()=>expect(previewMerge(a,[[10,0]]).coordinates).toBeNull());
 it('does not mutate or share input coordinates',()=>{const x=structuredClone(a),y=structuredClone(b);const result=previewMerge(x,y);result.coordinates![0][0]=99;expect(x).toEqual(a);expect(y).toEqual(b);});
});

describe('merged corridor anchors',()=>{
 const line=[[0,0],[10,0],[20,0]];
 const anchor=(x:number,endpoint:number,wayId='',nodeId:string|null=null,suggestedWayId?:string):MergeAnchor=>({coordinates:[x,0],endpoint,wayId,nodeId,suggestedWayId});
 it('creates two unconfirmed endpoints when none exist',()=>expect(mergeAnchors(line,[])).toEqual([{coordinates:[0,0],endpoint:0,wayId:'',nodeId:null},{coordinates:[20,0],endpoint:1,wayId:'',nodeId:null}]));
 it('preserves confirmed outer endpoints',()=>expect(mergeAnchors(line,[anchor(0,0,'1','11'),anchor(20,1,'2','22')]).map(a=>a.nodeId)).toEqual(['11','22']));
 it('preserves confirmed join as internal anchor',()=>expect(mergeAnchors(line,[anchor(10,1,'3','33')])[2]).toMatchObject({endpoint:2,wayId:'3',nodeId:'33'}));
 it('discards unconfirmed inner endpoints',()=>expect(mergeAnchors(line,[anchor(10,1)])).toHaveLength(2));
 it('preserves confirmed internal anchor',()=>expect(mergeAnchors(line,[anchor(5,8,'4')])[2]).toMatchObject({endpoint:2,wayId:'4'}));
 it('deduplicates confirmed join on same way',()=>expect(mergeAnchors(line,[anchor(10,1,'3'),anchor(10,0,'3')])).toHaveLength(3));
 it('preserves different ways at same position',()=>expect(mergeAnchors(line,[anchor(10,1,'3'),anchor(10,0,'4')])).toHaveLength(4));
 it('preserves distinct unconfirmed suggestions at same position',()=>expect(mergeAnchors(line,[anchor(10,2,'',null,'3'),anchor(10,3,'',null,'4')])).toHaveLength(4));
 it('deduplicates identical suggestions',()=>expect(mergeAnchors(line,[anchor(10,2,'',null,'3'),anchor(10,3,'',null,'3')])).toHaveLength(3));
 it('preserves suggestion metadata',()=>expect(mergeAnchors(line,[anchor(10,2,'',null,'3')])[2].suggestedWayId).toBe('3'));
 it('does not mutate previous anchors',()=>{const previous=[anchor(10,1,'3')];const result=mergeAnchors(line,previous);result[2].coordinates[0]=99;expect(previous[0].coordinates).toEqual([10,0]);expect(previous[0].endpoint).toBe(1);});
});

describe('merge history',()=>{
 const state=():MergeReviewState=>({drafts:{0:{coordinates:[[0,0],[10,0]],anchors:[{coordinates:[0,0],endpoint:0,wayId:'1',nodeId:'2',suggestedWayId:'1'}]}},decisions:{0:'keep',1:'reject',2:'keep'},hidden:{3:2},rejected:{0:[[5,0]]}});
 it('captures entire review state and corridor IDs',()=>{const s=state();expect(captureMergeSnapshot(0,1,s)).toEqual({first:0,second:1,...s});});
 it('isolates snapshot from subsequent geometry edits',()=>{const s=state();const snap=captureMergeSnapshot(0,1,s);s.drafts[0].coordinates[0][0]=99;expect(snap.drafts[0].coordinates[0][0]).toBe(0);});
 it('isolates anchor metadata',()=>{const s=state();const snap=captureMergeSnapshot(0,1,s);s.drafts[0].anchors[0].suggestedWayId='9';expect(snap.drafts[0].anchors[0].suggestedWayId).toBe('1');});
 it('isolates decisions',()=>{const s=state();const snap=captureMergeSnapshot(0,1,s);delete s.decisions[0];expect(snap.decisions[0]).toBe('keep');});
 it('isolates hidden corridors',()=>{const s=state();const snap=captureMergeSnapshot(0,1,s);s.hidden[1]=0;expect(snap.hidden[1]).toBeUndefined();});
 it('isolates dismissed crossings',()=>{const s=state();const snap=captureMergeSnapshot(0,1,s);s.rejected[0][0][0]=99;expect(snap.rejected[0][0][0]).toBe(5);});
 it('undoes merges in reverse order',()=>{const a=captureMergeSnapshot(0,1,state()),b=captureMergeSnapshot(2,3,state());const history=[a,b];expect(undoMerge(history)).toEqual(b);expect(undoMerge(history)).toEqual(a);expect(history).toEqual([]);});
 it('handles empty history',()=>expect(undoMerge([])).toBeUndefined());
 it('clears only decisions for merged corridors',()=>{const s=state();expect(mergedDecisions(s.decisions,0,1)).toEqual({2:'keep'});expect(s.decisions).toEqual({0:'keep',1:'reject',2:'keep'});});
 it('handles missing decisions',()=>expect(mergedDecisions({},0,1)).toEqual({}));
});
