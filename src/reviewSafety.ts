import type {SharedReviewState} from './sharedReviewSession';

export type ReviewSafety = {
  label:string;
  canSignOut:boolean;
  canExport:boolean;
  warnBeforeUnload:boolean;
};

function protectedState(label:string):ReviewSafety {
  return {
    label,
    canSignOut:false,
    canExport:false,
    warnBeforeUnload:true
  };
}

export function getReviewSafety(
  state:SharedReviewState|null
):ReviewSafety {
  if(state===null){
    return {
      label:'',
      canSignOut:true,
      canExport:true,
      warnBeforeUnload:false
    };
  }

  switch(state.status){
    case 'save-error':
      return protectedState(
        'Ändringarna kunde inte sparas'
      );

    case 'saving':
      return protectedState(
        'Sparar ändringar...'
      );

    case 'ready':
      if(state.dirty){
        return protectedState(
          'Osparade ändringar'
        );
      }

      return {
        label:state.error?'Export pausad tills granskningarna har synkroniserats':'Alla ändringar sparade',
        canSignOut:true,
        canExport:state.error===null && state.errorCode===null,
        warnBeforeUnload:false
      };

    case 'idle':
    case 'loading':
    case 'load-error':
      return {
        label:state.status==='load-error'
          ? 'Granskningarna kunde inte läsas in'
          : 'Läser in gemensamma granskningar...',
        canSignOut:true,
        canExport:false,
        warnBeforeUnload:false
      };
  }
}
