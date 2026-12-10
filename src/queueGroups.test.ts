import {describe,it,expect} from 'vitest';
import {groupQueue} from './queueGroups';
import type {QueueEntry} from './reviewQueue';
const entry:QueueEntry={status:'approved',note:'',updatedAt:'2026-12-09',coordinates:[],highway:'footway',surface:''};
describe('queue grouping',()=>{
 it('groups area corridors by identity and displays one-based corridor labels',()=>{
 const groups=groupQueue({a:{...entry,areaIdentity:{area:'123',signature:'x',corridor:0}},b:{...entry,areaIdentity:{area:'123',signature:'x',corridor:4}}},{'123':'Berzeliigatan'},{});
 expect(groups).toHaveLength(1);
 expect(groups[0].name).toBe('Berzeliigatan');
 expect(groups[0].items.map(i=>i.label)).toEqual(['Korridor 1','Korridor 5']);
 });
 it('keeps stale legacy entries separate without changing their status',()=>{
 const groups=groupQueue({'area:old':{...entry,status:'stale'}},{},{});
 expect(groups[0].items[0].entry.status).toBe('stale');
 expect(groups[0].name).toBe('Äldre områdesförslag');
 });
 it('groups route entries only when case area is unambiguous',()=>{
 const groups=groupQueue({a:{...entry,caseId:'c'},b:{...entry,caseId:'d'}},{'123':'Amhult'},{c:['123'],d:['123','456']});
 expect(groups.map(g=>g.name)).toContain('Amhult');
 expect(groups.map(g=>g.name)).toContain('Övriga sträckförslag');
 });
});
