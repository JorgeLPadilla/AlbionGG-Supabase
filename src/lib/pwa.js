import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';

// ---- Instalar la app ----
let installEvent = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// El navegador avisa una sola vez, a veces antes de que cargue React.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  emit();
});
window.addEventListener('appinstalled', () => {
  installEvent = null;
  emit();
});

/** true si aquí se puede ofrecer "Instalar app". En iPhone no hay aviso del navegador: se explican los pasos. */
export function useCanInstall() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => !isStandalone() && (Boolean(installEvent) || isIos()),
  );
}

export async function installApp() {
  if (!installEvent) {
    toast.info('Para instalarla en iPhone o iPad', {
      description: 'Toca Compartir y luego "Agregar a pantalla de inicio".',
      duration: 12_000,
    });
    return;
  }
  const event = installEvent;
  installEvent = null; // el aviso solo sirve una vez
  await event.prompt();
  await event.userChoice;
  emit();
}

// ---- Versión nueva ----
const CHECK_MS = 10 * 60_000;
const scriptOf = (html) => html.match(/\/assets\/index-[^"']+\.js/)?.[0];

// La app instalada puede pasar días abierta: se compara la versión publicada con la que está corriendo.
function watchVersion() {
  const current = scriptOf(document.documentElement.innerHTML);
  if (!current) return;
  let last = Date.now();
  let notified = null;
  const check = async () => {
    last = Date.now();
    try {
      const res = await fetch('/', { cache: 'no-store' });
      const next = res.ok && scriptOf(await res.text());
      if (!next || next === current || next === notified) return;
      notified = next;
      toast.info('Hay una versión nueva de AlbionGG', {
        id: 'app-version',
        duration: Infinity,
        closeButton: true,
        action: { label: 'Actualizar', onClick: () => window.location.reload() },
      });
    } catch {
      // Sin conexión: se intenta en la siguiente revisión.
    }
  };
  setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - last > 60_000) check();
  });
}

export function startPwa() {
  if (!import.meta.env.PROD) return; // en desarrollo estorbaría a los cambios en vivo
  watchVersion();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
