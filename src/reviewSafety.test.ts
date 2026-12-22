import {describe,it,expect} from 'vitest';
import {getReviewSafety} from './reviewSafety';
import type {SharedReviewState} from './sharedReviewSession';

function state(
  status:SharedReviewState['status']='ready',
  dirty=false,
  errorCode:string|null=null
):SharedReviewState {
  return {
    status,
    dirty,
    errorCode,
    error:errorCode?'Test error':null,
    snapshot:{
      case_review:{},
      area_review:{},
      queue_entry:{}
    }
  };
}

describe('review safety',()=>{
  it('preserves the local prototype workflow',()=>{
    expect(getReviewSafety(null)).toMatchObject({
      canSignOut:true,
      canExport:true,
      warnBeforeUnload:false
    });
  });

  it('allows actions after confirmed persistence',()=>{
    expect(getReviewSafety(state())).toMatchObject({
      label:'Alla ändringar sparade',
      canSignOut:true,
      canExport:true,
      warnBeforeUnload:false
    });
  });

  it('protects pending changes',()=>{
    expect(getReviewSafety(state('ready',true))).toMatchObject({
      label:'Osparade ändringar',
      canSignOut:false,
      canExport:false,
      warnBeforeUnload:true
    });
  });

  it.each([true,false])(
    'protects an ongoing save even when dirty is %s',
    dirty=>{
      expect(getReviewSafety(state('saving',dirty))).toMatchObject({
        label:'Sparar ändringar...',
        canSignOut:false,
        canExport:false,
        warnBeforeUnload:true
      });
    }
  );

  it.each([
    'conflict',
    'write-uncertain',
    'access',
    'batch-too-large',
    'unknown'
  ])('protects work after %s',code=>{
    expect(getReviewSafety(state('save-error',true,code))).toMatchObject({
      label:'Ändringarna kunde inte sparas',
      canSignOut:false,
      canExport:false,
      warnBeforeUnload:true
    });
  });

  it('protects work even if a failed session is no longer dirty',()=>{
    expect(getReviewSafety(state('save-error',false,'conflict'))).toMatchObject({
      canSignOut:false,
      canExport:false,
      warnBeforeUnload:true
    });
  });

  it.each(['idle','loading','load-error'] as const)(
    'blocks export while storage is %s',
    status=>{
      expect(getReviewSafety(state(status))).toMatchObject({
        canSignOut:true,
        canExport:false,
        warnBeforeUnload:false
      });
    }
  );
});

it.each(['access','read-failed'])('blocks export after failed sync (%s)',code=>{
  expect(getReviewSafety(state('ready',false,code))).toMatchObject({
    canExport:false,canSignOut:true
  });
});
