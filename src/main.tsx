import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: false,
    onNeedRefresh() {
      // Aucun rechargement automatique : la mise à jour se fait uniquement sur action de l'utilisateur.
      window.dispatchEvent(new CustomEvent('pyramide:sw-update-available'));
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
