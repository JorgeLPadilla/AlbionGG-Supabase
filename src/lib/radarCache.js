// Copia local de lo que ya cargó el radar (solo kills públicas), para que al recargar la página salga al
// instante. Va en IndexedDB porque pesa varios MB y localStorage no da para tanto.

const VERSION = 3; // subir si cambia la forma de lo guardado
const MAX_AGE = 24 * 3600e3;

let db = null;
const open = () =>
  (db ??= new Promise((ok, no) => {
    const req = indexedDB.open('albion-radar', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('radar');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  }));

const run = async (mode, fn) => {
  const store = (await open()).transaction('radar', mode).objectStore('radar');
  return new Promise((ok, no) => {
    const req = fn(store);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
};

// null si no hay copia, es vieja o el navegador no deja guardar (p. ej. modo privado).
export async function loadRadarCache(server) {
  try {
    const c = await run('readonly', (s) => s.get(server));
    return c?.version === VERSION && Date.now() - c.savedAt < MAX_AGE ? c : null;
  } catch {
    return null;
  }
}

export async function saveRadarCache(server, data) {
  try {
    await run('readwrite', (s) => s.put({ ...data, version: VERSION, savedAt: Date.now() }, server));
  } catch {
    // Sin espacio o sin permiso: el radar funciona igual, solo que sin copia.
  }
}
