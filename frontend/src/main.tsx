import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.scss';
import App from './App';
import { initNativeMobile, isNativeMobileApp } from './utils/nativeMobile';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Initialize Capacitor native StatusBar, SplashScreen, and Android Back button
void initNativeMobile();

// Register PWA Service Worker on web browsers (skipped inside Capacitor native shell)
if (
  'serviceWorker' in navigator &&
  window.location.protocol.startsWith('http') &&
  !isNativeMobileApp()
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
