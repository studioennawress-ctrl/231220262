import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initOfflinePWA } from './utils/pwaOffline';

// Register Service Worker and request persistent offline storage immediately
initOfflinePWA();

const rootEl = document.getElementById('root')!;

const showBootErrorFallback = (message: string) => {
  if (rootEl.childElementCount > 0) return;
  const box = document.createElement('div');
  box.style.cssText =
    'min-height:100vh;background:#020617;color:#f8fafc;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;';
  const card = document.createElement('div');
  card.style.cssText =
    'max-width:420px;width:100%;background:#0f172a;border:1px solid rgba(244,63,94,0.5);border-radius:16px;padding:20px;text-align:center;';
  const title = document.createElement('h2');
  title.textContent = 'Erreur de démarrage';
  title.style.cssText = 'margin:0 0 8px;font-size:15px;font-weight:800;color:#fff;';
  const detail = document.createElement('p');
  detail.textContent = message;
  detail.style.cssText =
    'margin:0 0 16px;font-size:12px;color:#fda4af;word-break:break-word;background:#020617;padding:10px;border-radius:10px;';
  const btn = document.createElement('button');
  btn.textContent = "Recharger l'application";
  btn.style.cssText =
    'width:100%;padding:10px 16px;background:#f59e0b;color:#020617;border:none;border-radius:10px;font-weight:800;font-size:12px;cursor:pointer;';
  btn.onclick = () => window.location.reload();
  card.appendChild(title);
  card.appendChild(detail);
  card.appendChild(btn);
  box.appendChild(card);
  rootEl.appendChild(box);
};

window.addEventListener('error', (ev) => {
  showBootErrorFallback(ev.message || 'Erreur JavaScript inattendue.');
});
window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason;
  const msg = reason instanceof Error ? reason.message : String(reason || 'Promesse rejetée.');
  showBootErrorFallback(msg);
});

createRoot(rootEl).render(<App />);
