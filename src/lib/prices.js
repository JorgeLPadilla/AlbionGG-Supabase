import { useEffect, useState } from 'react';

// Precios de mercado del Albion Online Data Project (datos de la comunidad, aproximados).
// La API de Albion no da el valor en plata: se suma el precio de cada ítem.
export const HOSTS = {
  americas: 'https://west.albion-online-data.com',
  europe: 'https://europe.albion-online-data.com',
  asia: 'https://east.albion-online-data.com',
};
const CITIES = ['Caerleon', 'Bridgewatch', 'Martlock', 'Lymhurst', 'FortSterling', 'Thetford', 'Brecilien'];
const TTL = 3 * 60 * 60 * 1000; // 3 h
const MAX_AGE = 14 * 24 * 60 * 60 * 1000; // ofertas con más de 2 semanas no cuentan
const HISTORY_DAYS = 30; // días de ventas que se promedian (como killboard-1)
const MAX_URL_IDS = 1800; // caracteres de IDs por petición, para no pasar el límite de la URL

const memory = {}; // server -> { type: { t, q: { quality: precio }, a: precio de cualquier calidad } }
const pending = {}; // server -> Set de tipos por pedir
const waiters = {}; // server -> [resolve]
const timers = {};
const failed = {}; // server -> Set de tipos que no se pudieron pedir (solo en memoria)
const listeners = new Set();

function cache(server) {
  if (!memory[server]) {
    try {
      memory[server] = JSON.parse(localStorage.getItem(`albion-prices-v3-${server}`) || '{}');
    } catch {
      memory[server] = {};
    }
  }
  return memory[server];
}

function save(server) {
  try {
    localStorage.setItem(`albion-prices-v3-${server}`, JSON.stringify(memory[server]));
  } catch {
    // Sin espacio: se queda solo en memoria.
  }
}

const fresh = (entry) => entry && Date.now() - entry.t < TTL;

function chunks(types) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const t of types) {
    if (len + t.length + 1 > MAX_URL_IDS && cur.length) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(t);
    len += t.length + 1;
  }
  if (cur.length) out.push(cur);
  return out;
}

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`precios ${res.status}`);
  return JSON.parse(await res.text()); // si la API frena, responde texto y esto falla
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

// Promedio de ventas reales ponderado por cantidad vendida, sin ventas absurdas
// (más de 3 veces arriba o abajo de la mediana, típicas de errores o trampas).
function salesAverage(points) {
  if (!points.length) return null;
  const m = median(points.map((p) => p.avg_price));
  const ok = points.filter((p) => p.avg_price >= m / 3 && p.avg_price <= m * 3);
  const n = ok.reduce((s, p) => s + p.item_count, 0);
  return n ? Math.round(ok.reduce((s, p) => s + p.avg_price * p.item_count, 0) / n) : null;
}

// Precio de cada ítem: promedio de lo que se vendió en las ciudades los últimos 30 días.
// El precio de venta más bajo de ahora engaña (una oferta suelta baja, o nadie vendiendo),
// así que solo se usa cuando no hubo ventas.
async function fetchChunk(server, types) {
  const ids = types.map(encodeURIComponent).join(',');
  const from = new Date(Date.now() - HISTORY_DAYS * 864e5);
  const date = `${from.getUTCMonth() + 1}-${from.getUTCDate()}-${from.getUTCFullYear()}`;
  const history = await getJson(
    `${HOSTS[server]}/api/v2/stats/history/${ids}?time-scale=24&locations=${CITIES.join(',')}&date=${date}`,
  );

  const now = Date.now();
  const byType = {};
  for (const s of history) {
    const pts = s.data.filter((p) => p.item_count > 0 && p.avg_price > 0);
    ((byType[s.item_id] ??= {})[s.quality] ??= []).push(...pts);
  }

  const c = cache(server);
  const noSales = [];
  for (const t of types) {
    const q = {};
    for (const [quality, pts] of Object.entries(byType[t] ?? {})) {
      const avg = salesAverage(pts);
      if (avg) q[quality] = avg;
    }
    const all = salesAverage(Object.values(byType[t] ?? {}).flat());
    c[t] = { t: now, q, a: all };
    if (all == null) noSales.push(t);
  }

  if (!noSales.length) return;
  const rows = await getJson(
    `${HOSTS[server]}/api/v2/stats/prices/${noSales.map(encodeURIComponent).join(',')}?locations=${CITIES.join(',')}`,
  );
  for (const r of rows) {
    if (!(r.sell_price_min > 0)) continue;
    if (now - new Date(`${r.sell_price_min_date}Z`).getTime() > MAX_AGE) continue;
    const entry = c[r.item_id];
    if (!entry) continue;
    const prev = entry.q[r.quality];
    if (!prev || r.sell_price_min < prev) entry.q[r.quality] = r.sell_price_min;
    if (entry.a == null || r.sell_price_min < entry.a) entry.a = r.sell_price_min;
  }
}

async function flush(server) {
  const types = [...(pending[server] ?? [])];
  const done = waiters[server] ?? [];
  pending[server] = new Set();
  waiters[server] = [];
  failed[server] ??= new Set();
  for (const group of chunks(types)) {
    try {
      await fetchChunk(server, group);
    } catch {
      // La API frena con 429 si se le pide mucho: se espera y se reintenta una vez.
      await new Promise((r) => setTimeout(r, 3000));
      try {
        await fetchChunk(server, group);
      } catch {
        // Sin precio por ahora; se vuelve a pedir la próxima vez que se abra la página.
        group.forEach((t) => failed[server].add(t));
      }
    }
  }
  save(server);
  done.forEach((r) => r());
  listeners.forEach((l) => l());
}

// Pide precios de varios tipos (con encantamiento, p. ej. "T6_2H_SPEAR@1").
// Las peticiones de varias tarjetas se juntan en un solo lote.
export function requestPrices(server, types) {
  if (!HOSTS[server]) return Promise.resolve();
  const c = cache(server);
  const missing = types.filter((t) => t && !fresh(c[t]) && !failed[server]?.has(t));
  if (!missing.length) return Promise.resolve();
  pending[server] ??= new Set();
  missing.forEach((t) => pending[server].add(t));
  return new Promise((resolve) => {
    (waiters[server] ??= []).push(resolve);
    clearTimeout(timers[server]);
    timers[server] = setTimeout(() => flush(server), 60);
  });
}

// Precio de un ítem con su calidad. Si no hay dato para esa calidad, usa el promedio
// de todas las calidades. null = sin precio conocido.
export function itemPrice(server, item) {
  if (!item?.Type) return 0;
  const entry = cache(server)[item.Type];
  if (!entry) return null;
  const q = entry.q;
  const unit = q[item.Quality] ?? entry.a ?? null;
  return unit == null ? null : unit * (item.Count || 1);
}

// Suma de una lista de ítems. `partial` indica si a alguno le faltó precio.
export function sumValue(server, items) {
  let total = 0;
  let partial = false;
  let any = false;
  for (const it of items) {
    if (!it?.Type) continue;
    any = true;
    const p = itemPrice(server, it);
    if (p == null) partial = true;
    else total += p;
  }
  return { total, partial, empty: !any };
}

export const equipmentItems = (equipment) => Object.values(equipment ?? {}).filter((it) => it?.Type);

// Carga los precios de los ítems y vuelve a pintar cuando llegan.
export function usePrices(server, items, enabled = true) {
  const [, setTick] = useState(0);
  const key = items.map((it) => it?.Type).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!enabled || !key) return;
    let alive = true;
    const rerender = () => alive && setTick((n) => n + 1);
    listeners.add(rerender);
    requestPrices(server, key.split(',')).then(rerender);
    return () => {
      alive = false;
      listeners.delete(rerender);
    };
  }, [server, key, enabled]);
  const c = cache(server);
  return key ? key.split(',').every((t) => c[t] || failed[server]?.has(t)) : true;
}
