import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { alertsEnabled, contentInfo, fetchIslands } from '@/lib/islands';

const SEEN_KEY = 'albion-island-alerts-seen';
const REFRESH_MS = 5 * 60_000;

// Avisa con una notificación del navegador cuando una parcela queda lista.
// Solo funciona mientras la app esté abierta en alguna pestaña.
export function IslandAlerts() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return undefined;
    let timer = null;
    let refresh = null;
    let stopped = false;

    const seen = () => new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
    const markSeen = (keys) => {
      const s = seen();
      keys.forEach((k) => s.add(k));
      localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-500)));
    };

    async function check() {
      clearTimeout(timer);
      if (stopped || !alertsEnabled()) return;
      let islands;
      try {
        islands = await fetchIslands();
      } catch {
        return;
      }
      const now = Date.now();
      const done = seen();
      const fresh = new Map();
      let next = null;
      for (const isl of islands) {
        for (const p of isl.parcels ?? []) {
          if (!p.ready_at || !contentInfo(p)) continue;
          const t = new Date(p.ready_at).getTime();
          const key = `${p.id}:${p.ready_at}`;
          if (t <= now) {
            // Solo avisa de lo que quedó listo hace menos de un día.
            if (!done.has(key) && now - t < 86_400_000) {
              const list = fresh.get(isl.id) ?? { name: isl.name, keys: [] };
              list.keys.push(key);
              fresh.set(isl.id, list);
            }
          } else if (!next || t < next) {
            next = t;
          }
        }
      }
      for (const { name, keys } of fresh.values()) {
        new Notification('¡Tu isla está lista para cosechar!', {
          body: `${name}: ${keys.length} ${keys.length === 1 ? 'parcela lista' : 'parcelas listas'}`,
          tag: `isla-${name}`,
        });
        markSeen(keys);
      }
      if (next) timer = setTimeout(check, Math.min(next - now + 2000, 2 ** 31 - 1));
    }

    check();
    refresh = setInterval(check, REFRESH_MS);
    const onChange = () => check();
    window.addEventListener('islands-changed', onChange);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(refresh);
      window.removeEventListener('islands-changed', onChange);
    };
  }, [user]);

  return null;
}

// Para que los avisos se reprogramen al plantar, cosechar o regar.
export function notifyIslandsChanged() {
  window.dispatchEvent(new Event('islands-changed'));
}
