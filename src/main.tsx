import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import WalkingRouteDrawingPrototype from './WalkingRouteDrawingPrototype';
import './styles.css';

// The existing review app remains the default. Open ?prototype=drawing to test.
const isDrawingPrototype = new URLSearchParams(window.location.search).get('prototype') === 'drawing';
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isDrawingPrototype ? <WalkingRouteDrawingPrototype /> : <App />}
  </React.StrictMode>
);
