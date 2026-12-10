import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import { App } from './app/App.js';

const el = document.getElementById('root');
if (!el) throw new Error('missing #root');
createRoot(el).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
