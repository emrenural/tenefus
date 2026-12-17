import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/dm-sans';
import './app.css';

export function mount() {
  createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
}
