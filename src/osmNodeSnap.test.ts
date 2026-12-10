import {describe,it,expect} from 'vitest';
import {nearestOsmNode,anchorColor} from './osmNodeSnap';
const nodes=[{id:'1',coordinates:[10,0],wayIds:['20']},{id:'2',coordinates:[4,0],wayIds:['30']}];
describe('node snapping',()=>{
 it('chooses nearest node within eight pixels',()=>expect(nearestOsmNode([0,0],nodes,1)?.id).toBe('2'));
 it('allows new nodes outside tolerance when zoomed in',()=>expect(nearestOsmNode([0,0],nodes,0.25)).toBeNull());
 it('rejects invalid resolution',()=>expect(nearestOsmNode([0,0],nodes,0)).toBeNull());
 it('distinguishes existing, new and unattached anchors',()=>{
 expect(anchorColor('20','1')).toBe('#027a48');
 expect(anchorColor('20',null)).toBe('#f59e0b');
 expect(anchorColor('',null)).toBe('#b91c1c');
 });
});
