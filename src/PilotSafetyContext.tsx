import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode
} from 'react';

import type {SharedReviewSession, ReviewRecoveryPackage} from './sharedReviewSession';
import {getReviewSafety} from './reviewSafety';

type SafetyContext = {
  captureOnSignOut:()=>ReviewRecoveryPackage|null;
  canSignOut:boolean;
  checkSignOut:()=>boolean;
  registerSession:(session:SharedReviewSession)=>()=>void;
};

const Context = createContext<SafetyContext>({
  captureOnSignOut:()=>null,
  canSignOut:true,
  checkSignOut:()=>true,
  registerSession:()=>()=>{}
});

export function usePilotSafety(){
  return useContext(Context);
}

export function PilotSafetyProvider({
  children
}:{children:ReactNode}){
  const current=useRef<SharedReviewSession|null>(null);
  const [canSignOut,setCanSignOut]=useState(true);

  const captureOnSignOut=useCallback(()=>{
    const session=current.current;
    if(!session) return null;
    const recovery=session.createRecoveryPackage();
    session.close?.();
    return recovery.changes.length ? recovery : null;
  },[]);

  const checkSignOut=useCallback(()=>{
    return getReviewSafety(
      current.current?.getState()??null
    ).canSignOut;
  },[]);

  const registerSession=useCallback(
    (session:SharedReviewSession)=>{
      current.current=session;

      function sync(){
        setCanSignOut(
          getReviewSafety(session.getState()).canSignOut
        );
      }

      const unsubscribe=session.subscribe(sync);
      sync();

      return ()=>{
        unsubscribe();

        if(current.current===session){
          current.current=null;
          setCanSignOut(true);
        }
      };
    },[]
  );

  useEffect(()=>{
    function beforeUnload(event:BeforeUnloadEvent){
      const safety=getReviewSafety(
        current.current?.getState()??null
      );

      if(safety.warnBeforeUnload){
        event.preventDefault();
        event.returnValue='';
      }
    }

    window.addEventListener('beforeunload',beforeUnload);

    return ()=>{
      window.removeEventListener(
        'beforeunload',beforeUnload
      );
    };
  },[]);

  return (
    <Context.Provider value={{
      captureOnSignOut,
      canSignOut,
      checkSignOut,
      registerSession
    }}>
      {children}
    </Context.Provider>
  );
}
