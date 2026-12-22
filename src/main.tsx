import {createMemoryReviewStorage} from './memoryReviewStorage';
import {PilotSafetyProvider} from './PilotSafetyContext';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import App from './App';
import WalkingRouteDrawingPrototype from './WalkingRouteDrawingPrototype';
import PilotAuthGate from './PilotAuthGate';
import PilotStorageGate from './PilotStorageGate';
import { readPilotConfig } from './pilotConfig';
import { createPilotAuth } from './pilotAuth';
import {
  createSupabasePilotAuthTransport
} from './supabasePilotAuthTransport';
import {
  createSupabaseReviewTransport
} from './supabaseReviewTransport';
import {
  createSupabaseReviewStore
} from './supabaseReviewStore';
import './styles.css';

const root = createRoot(
  document.getElementById('root')!
);

function GuestApplication() {
  const [storage] = React.useState(createMemoryReviewStorage);
  return <App reviewStorage={storage} guestMode />;
}

function renderApplication() {
  const config = readPilotConfig(import.meta.env);

  if (config.mode === 'local') {
    const isDrawingPrototype =
      new URLSearchParams(window.location.search)
        .get('prototype') === 'drawing';

    return isDrawingPrototype
      ? <WalkingRouteDrawingPrototype />
      : <App />;
  }

  const client = createClient(
    config.url,
    config.publishableKey
  );

  const auth = createPilotAuth(
    createSupabasePilotAuthTransport(client)
  );

  const store = createSupabaseReviewStore(
    createSupabaseReviewTransport(client)
  );

  function subscribeToSignOut(
    callback: () => void
  ) {
    const { data } = client.auth.onAuthStateChange(
      event => {
        if (event === 'SIGNED_OUT') {
          callback();
        }
      }
    );

    return () => data.subscription.unsubscribe();
  }

  return (
    <PilotSafetyProvider>
    <PilotAuthGate
      auth={auth}
      guest={<GuestApplication />}
      subscribeToSignOut={subscribeToSignOut}
    >
      <PilotStorageGate store={store}>
        {session => <App sharedSession={session} />}
      </PilotStorageGate>
    </PilotAuthGate>
    </PilotSafetyProvider>
  );
}

try {
  root.render(
    <React.StrictMode>
      {renderApplication()}
    </React.StrictMode>
  );
} catch {
  root.render(
    <div className="pilot-auth-screen">
      <section className="pilot-auth-card">
        <h1>Applikationen kunde inte startas</h1>
        <p role="alert">
          Lagringskonfigurationen är ogiltig.
          Kontakta pilotansvarig.
        </p>
      </section>
    </div>
  );
}
