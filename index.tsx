import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './AuthContext';
import './styles.css';
import './vite-env.d.ts';

function migrateHashToPath() {
  const { hash, search } = window.location;
  if (hash && hash.startsWith('#/')) {
    const hashWithoutSymbol = hash.slice(1);
    const [hashPath, hashQuery] = hashWithoutSymbol.split('?');
    const query = hashQuery ? `?${hashQuery}` : search;
    const newUrl = `${hashPath || '/'}${query || ''}`;
    window.history.replaceState(null, '', newUrl);
  }
}

migrateHashToPath();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const app = (
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);

if (rootElement.hasChildNodes()) {
  hydrateRoot(rootElement, app);
} else {
  createRoot(rootElement).render(app);
}
