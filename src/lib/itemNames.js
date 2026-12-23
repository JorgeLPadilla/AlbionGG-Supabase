import { useEffect, useState } from 'react';

// Nombres oficiales en español de todos los ítems (public/item-names.json). Se descargan una sola vez.
let names = null;
let loading = null;

export function loadItemNames() {
  loading ??= fetch('/item-names.json')
    .then((r) => {
      if (!r.ok) throw new Error(`item-names.json: ${r.status}`);
      return r.json();
    })
    .then((data) => (names = data))
    .catch((e) => {
      loading = null; // se reintenta la próxima vez
      throw e;
    });
  return loading;
}

// "T4_MAIN_MACE@2" -> "Maza del iniciado". null si no se conoce o aún no cargan.
export const itemName = (type) => names?.[(type ?? '').split('@')[0]] ?? null;

// Carga los nombres cuando `active` es verdadero y vuelve a pintar al llegar.
export function useItemNames(active) {
  const [, setReady] = useState(!!names);
  useEffect(() => {
    if (active && !names) loadItemNames().then(() => setReady(true)).catch(() => {});
  }, [active]);
}
