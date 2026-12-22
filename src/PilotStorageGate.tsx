import {usePilotSafety} from './PilotSafetyContext';
import {getReviewSafety} from './reviewSafety';
import {
  Fragment,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode
} from 'react';

import type {ReviewStore} from './reviewStore';

import {
  createSharedReviewSession,
  type SharedReviewSession
} from './sharedReviewSession';

type Props = {
  store: ReviewStore;
  children: (session: SharedReviewSession) => ReactNode;
};

export default function PilotStorageGate({
  store,
  children
}: Props) {
  const [session] = useState(
    () => createSharedReviewSession(store)
  );

  const [restoring,setRestoring] = useState(false);
  const [restoreFailed,setRestoreFailed] = useState(false);

  const {registerSession} = usePilotSafety();

  useEffect(()=>registerSession(session),[session,registerSession]);

  const state = useSyncExternalStore(
    session.subscribe,
    session.getState
  );

  useEffect(() => {
    void session.load();
  }, [session]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void session.sync();
    };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [session]);

  if (state.status === 'load-error') {
    return (
      <div className="pilot-auth-screen">
        <section className="pilot-auth-card">
          <h1>Gemensam lagring</h1>
          <p role="alert" className="pilot-auth-error">
            Granskningarna kunde inte läsas in.
            Kontrollera anslutningen och försök igen.
          </p>
          <p>
            Granskningsappen öppnas inte förrän
            gemensam lagring är tillgänglig.
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => void session.load()}
          >
            Försök igen
          </button>
        </section>
      </div>
    );
  }

  if (
    state.status === 'idle' ||
    state.status === 'loading'
  ) {
    return (
      <div className="pilot-auth-screen">
        <section className="pilot-auth-card">
          <h1>Gemensam lagring</h1>
          <p role="status">
            Läser in gemensamma granskningar...
          </p>
        </section>
      </div>
    );
  }

  const safety=getReviewSafety(state);
  const denied=state.errorCode==='access';

  function downloadRecoveryPackage(){
    const recovery=session.createRecoveryPackage();

    const blob=new Blob(
      [JSON.stringify(recovery,null,2)],
      {type:'application/json'}
    );

    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');

    link.href=url;
    link.download=
      'gkm-review-recovery-'+
      recovery.createdAt.replace(/[:.]/g,'-')+
      '.json';

    document.body.appendChild(link);

    try{
      link.click();
    }finally{
      link.remove();
      window.setTimeout(
        ()=>URL.revokeObjectURL(url),
        1000
      );
    }
  }

  async function restoreSavedReviews(){
    if(restoring) return;
    if(!window.confirm('Osparade ändringar ersätts med sparade granskningar. En återställningsfil laddas ner först. Vill du fortsätta?')) return;
    setRestoring(true);
    setRestoreFailed(false);
    try {
      downloadRecoveryPackage();
      if(!await session.reloadForRecovery()) setRestoreFailed(true);
    } catch {
      setRestoreFailed(true);
    } finally {
      setRestoring(false);
    }
  }

  return (
    <>
      <div
        className={
          'pilot-save-status' +
          (state.status==='save-error'?' pilot-save-error':'')
        }
        role={state.status==='save-error'?'alert':'status'}
      >
        <strong>{safety.label}</strong>

        {!denied && state.status==='ready' && state.error && (
          <span role="alert">
            {' '}Synkroniseringen misslyckades. Visar senast inlästa granskningar.
            Nytt försök görs automatiskt.
          </span>
        )}

        {state.status==='save-error' && (
          <>
            <span>
              {' '}
              Ditt arbete finns kvar i den öppna appen.
              Stäng inte sidan.
            </span>

            <button
              type="button"
              className="pilot-recovery-button"
              onClick={downloadRecoveryPackage}
            >
              Ladda ner osparade ändringar
            </button>
            <button
              type="button"
              className="pilot-recovery-button"
              disabled={restoring}
              onClick={()=>void restoreSavedReviews()}
            >
              Hämta sparade granskningar
            </button>
            {restoring && <span>Hämtar sparade granskningar...</span>}
            {restoreFailed && <span>Återställningen misslyckades. Ditt arbete finns kvar.</span>}
          </>
        )}
      </div>

      {denied ? (
        <p role="alert">Du saknar aktiv behörighet till piloten.</p>
      ) : (
        <Fragment key={state.recoveryRevision ?? 0}>
          {children(session)}
        </Fragment>
      )}
    </>
  );
}
