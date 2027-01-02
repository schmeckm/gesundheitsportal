import React from 'react';
import { createRoot } from 'react-dom/client';
import { Chart, registerables } from 'chart.js';
import './styles.css';
import { applyTheme, savedTheme } from './theme.js';
import App from './App.jsx';
import './mobile.css'; // zuletzt, damit die Regeln fürs Handy gelten

applyTheme(savedTheme(), false);
Chart.register(...registerables);

createRoot(document.getElementById('root')).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
