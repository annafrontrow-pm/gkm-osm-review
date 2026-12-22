import type {ReviewRecoveryPackage} from './sharedReviewSession';
import {usePilotSafety} from './PilotSafetyContext';
import {
  useEffect,
  useState,
  useRef,
  type ReactNode,
  type FormEvent
} from 'react';

import type {
  PilotAuth,
  PilotAuthState
} from './pilotAuth';

type Props = {
  auth: PilotAuth;
  children: ReactNode;
  guest: ReactNode;
  subscribeToSignOut: (
    callback: () => void
  ) => () => void;
};

export default function PilotAuthGate({
  auth,
  children,
  guest,
  subscribeToSignOut
}: Props) {
  const [state, setState] =
    useState<PilotAuthState | null>(null);

  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(true);

  const operation = useRef(0);
  const safety = usePilotSafety();
  const [recovery,setRecovery]=useState<ReviewRecoveryPackage|null>(null);
  const {captureOnSignOut}=safety;

  useEffect(() => {
    const current = ++operation.current;

    setBusy(true);

    void auth.restore().then(result => {
      if (operation.current !== current) return;

      setState(result);
      setBusy(false);
    });

    const unsubscribe = subscribeToSignOut(() => {
      operation.current++;
      const captured=captureOnSignOut();
      if(captured) setRecovery(captured);
      setPassword('');
      setShowLogin(false);
      setState({ status: 'signed-out' });
      setBusy(false);
    });

    return () => {
      operation.current++;
      unsubscribe();
    };
  }, [auth, subscribeToSignOut, captureOnSignOut]);

  async function run(
    action: () => Promise<PilotAuthState>,
    lockAccess = false
  ) {
    const current = ++operation.current;

    setBusy(true);

    if (lockAccess) {
      setState(null);
    }

    const result = await action();

    if (operation.current !== current) return;

    setState(result);
    setBusy(false);
  }

  useEffect(()=>{
    if(!recovery) return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[recovery]);

  function continueAsGuest() {
    if (state !== null) return;

    operation.current++;
    setState({status:'signed-out'});
    setBusy(false);
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    const submittedPassword = password;
    setPassword('');

    void run(() =>
      auth.signIn(email, submittedPassword)
    );
  }

  if(recovery){
    return <div className="pilot-auth-screen">
      <section className="pilot-auth-card">
        <h1>Du har loggats ut</h1>
        <p role="alert">Du har osparade ändringar. En pågående sparning kan ha slutförts. Kontrollera sparade granskningar innan ändringarna återställs.</p>
        <button type="button" onClick={()=>{
          const url=URL.createObjectURL(new Blob([JSON.stringify(recovery,null,2)],{type:'application/json'}));
          const link=document.createElement('a');
          link.href=url;
          link.download='gkm-review-recovery-'+recovery.createdAt.replace(/[:.]/g,'-')+'.json';
          document.body.appendChild(link);
          try{link.click();}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
        }}>Ladda ner osparade ändringar</button>
        <button type="button" onClick={()=>{
          if(window.confirm('Har du tagit hand om återställningsfilen? Osparade ändringar i denna flik tas bort när du fortsätter.')) {setShowLogin(true);setRecovery(null);}
        }}>Fortsätt till inloggning</button>
      </section>
    </div>;
  }

  if (state === null && showLogin) {
    return (
      <div className="pilot-auth-screen">
        <section className="pilot-auth-card">
          <h1>Gånglänksgranskning</h1>
          <p role="status">
            Kontrollerar din behörighet...
          </p>
        </section>
      </div>
    );
  }

  if (!showLogin && (state === null || state.status === 'signed-out')) {
    return (
      <>
        <div className="pilot-session-bar">
          <span>
            <strong>Besöksläge</strong>
            {' | '}
            Tillfälligt arbete sparas inte och följer inte med vid inloggning.
          </span>
          <button
            type="button"
            onClick={() => setShowLogin(true)}
          >
            Logga in
          </button>
        </div>
        <div
          style={{display:'contents'}}
          onPointerDownCapture={continueAsGuest}
          onKeyDownCapture={continueAsGuest}
        >
          {guest}
        </div>
      </>
    );
  }

  if (state?.status === 'authenticated') {
    return (
      <>
        <div className="pilot-session-bar">
          <span>
            <strong>Pilot</strong>
            {' | '}
            {state.user.email}
          </span>
          <button
            type="button"
            disabled={busy || !safety.canSignOut}
            title={!safety.canSignOut
              ? 'Du har ändringar som ännu inte har sparats.'
              : undefined}
            onClick={() => {
              if(safety.checkSignOut()){
                setShowLogin(false);
                void run(() => auth.signOut(), true);
              }
            }}
          >
            Logga ut
          </button>
        </div>

        {children}
      </>
    );
  }

  return (
    <div className="pilot-auth-screen">
      <section
        className="pilot-auth-card"
        aria-labelledby="pilot-login-heading"
      >
        <div className="eyebrow">
          Gånglänksgranskning
        </div>

        <h1 id="pilot-login-heading">Logga in</h1>

        <p>
          Logga in med ditt pilotkonto för att
          granska gångförbindelser och arbeta
          med gemensamma granskningsförslag.
        </p>

        {(state?.status === 'error' ||
          state?.status === 'denied') && (
          <p className="pilot-auth-error" role="alert">
            {state.message}
          </p>
        )}

        <form onSubmit={login}>
          <label htmlFor="pilot-email">
            E-postadress
          </label>
          <input
            id="pilot-email"
            type="email"
            autoComplete="username"
            value={email}
            disabled={busy}
            required
            onChange={event =>
              setEmail(event.target.value)
            }
          />

          <label htmlFor="pilot-password">
            Lösenord
          </label>
          <input
            id="pilot-password"
            type="password"
            autoComplete="current-password"
            value={password}
            disabled={busy}
            required
            onChange={event =>
              setPassword(event.target.value)
            }
          />

          <button
            className="primary"
            type="submit"
            disabled={busy}
          >
            {busy ? 'Loggar in...' : 'Logga in'}
          </button>
        </form>

        {(state?.status === 'error' ||
          state?.status === 'denied') && (
          <div className="pilot-auth-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => auth.restore())
              }
            >
              Kontrollera behörighet igen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => auth.signOut(), true)
              }
            >
              Logga ut
            </button>
          </div>
        )}

        <button
          type="button" className="pilot-guest-button"
          disabled={busy}
          onClick={() => {
            operation.current++;
            setPassword('');
            setShowLogin(false);
            setState({status:'signed-out'});
            setBusy(false);
          }}
        >
          Fortsätt utan inloggning
        </button>

        <p className="pilot-auth-help">
          Sparande och gemensam granskning kräver ett aktivt pilotkonto. Tillfälligt arbete i besöksläget följer inte med vid inloggning.
          Kontakta pilotansvarig om du saknar
          behörighet.
        </p>
      </section>
    </div>
  );
}
