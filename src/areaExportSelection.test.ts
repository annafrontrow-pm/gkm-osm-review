import {describe,it,expect} from 'vitest';
import {areaExportSelection} from './areaExportSelection';
import type {QueueEntry} from './reviewQueue';
const entry=(area='123',signature='current',corridor=0,status:QueueEntry['status']='approved'):QueueEntry=>({status,areaIdentity:{area,signature,corridor},note:'',updatedAt:'',coordinates:[],highway:'footway',surface:''});
describe('areaExportSelection',()=>{
  it('includes only current retained approved corridors in the selected area',()=>{
    const queue={a:entry(),b:entry('123','current',1),other:entry('456'),old:entry('123','old'),stale:entry('123','current',2,'stale'),rejected:entry('123','current',3),merged:entry('123','current',4),outside:entry('123','current',99)};
    expect(areaExportSelection(queue,'123','current',5,{0:'keep',1:'keep',2:'keep',3:'reject',4:'keep',99:'keep'},{4:0})).toEqual(['a','b']);
  });
  it('excludes legacy route approvals and missing analysis signatures',()=>{
    const queue={a:entry(),legacy:{...entry(),areaIdentity:undefined}};
    expect(areaExportSelection(queue,'123','current',1,{0:'keep'},{})).toEqual(['a']);
    expect(areaExportSelection(queue,'123','',1,{0:'keep'},{})).toEqual([]);
  });
});
