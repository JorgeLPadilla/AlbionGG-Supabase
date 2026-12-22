// Islas: parcelas, cultivos y animales con su timer.
// El catálogo viene de los datos oficiales del juego (scripts/build-farming.mjs).
import farming from '@/data/farming.json';
import { supabase } from '@/lib/supabase';

export const POSITIONS = Array.from({ length: 16 }, (_, i) => i + 1);

export const PARCEL_TYPES = ['FARM', 'GARDEN', 'PASTURE', 'CAGE', 'HOUSE'];

export const CROPS = farming.crops;
export const ANIMALS = farming.animals;
const CROP_BY_ID = new Map(CROPS.map((c) => [c.id, c]));
const ANIMAL_BY_ID = new Map(ANIMALS.map((a) => [a.id, a]));
const ANIMAL_BY_GROWN = new Map(ANIMALS.map((a) => [a.grownId, a]));

// Íconos que se pueden elegir para una isla: productos de cultivo y animales adultos.
export const ISLAND_ICONS = [
  ...CROPS.map((c) => ({ id: c.product, name: c.name })),
  ...ANIMALS.filter((a) => a.parcel === 'PASTURE').map((a) => ({ id: a.grownId, name: a.name })),
];

// Lo que cabe en cada tipo de parcela.
export function optionsFor(parcelType) {
  if (parcelType === 'FARM' || parcelType === 'GARDEN') {
    return CROPS.filter((c) => c.parcel === parcelType).map((c) => ({
      key: `crop:${c.id}`, phase: 'crop', contentId: c.id, name: c.name, sub: c.seedName,
      image: c.product, tier: c.tier, mins: c.growMins, focus: c.focus,
    }));
  }
  if (parcelType === 'PASTURE' || parcelType === 'CAGE') {
    const list = [];
    for (const a of ANIMALS.filter((x) => x.parcel === parcelType)) {
      list.push({
        key: `breeding:${a.id}`, phase: 'breeding', contentId: a.id, name: a.name, sub: 'Cría · crece hasta adulto',
        image: a.grownId, tier: a.tier, mins: a.growMins, focus: a.focus,
      });
      if (a.product) {
        list.push({
          key: `production:${a.grownId}`, phase: 'production', contentId: a.grownId, name: a.productName,
          sub: `${a.name} adulto · producto`, image: a.product, tier: a.tier, mins: a.productMins,
          focus: { ...a.focus, maxCycles: 1 },
        });
      }
    }
    return list;
  }
  return [];
}

// Datos del contenido de una parcela (o null si está vacía).
export function contentInfo(parcel) {
  if (!parcel?.content_id) return null;
  if (parcel.phase === 'crop') {
    const c = CROP_BY_ID.get(parcel.content_id);
    if (!c) return null;
    return { kind: 'crop', name: c.name, image: c.product, tier: c.tier, mins: c.growMins, focus: c.focus, productKey: c.product };
  }
  if (parcel.phase === 'breeding') {
    const a = ANIMAL_BY_ID.get(parcel.content_id);
    if (!a) return null;
    return {
      kind: 'animal', name: a.name, image: a.grownId, tier: a.tier, mins: a.growMins, focus: a.focus,
      badge: 'Cría', productKey: a.grownId, canProduce: !!a.product,
    };
  }
  if (parcel.phase === 'production') {
    const a = ANIMAL_BY_GROWN.get(parcel.content_id);
    if (!a?.product) return null;
    return {
      kind: 'animal', name: a.productName, image: a.product, tier: a.tier, mins: a.productMins,
      focus: { ...a.focus, maxCycles: 1 }, badge: a.name, productKey: a.product,
    };
  }
  return null;
}

export function isReady(parcel, now = Date.now()) {
  return !!parcel?.ready_at && new Date(parcel.ready_at).getTime() <= now;
}

// Foco (regar o alimentar con foco): una vez por ciclo de 22 h, hasta el máximo de ciclos
// que permite el juego para ese cultivo o animal, y nunca después de que esté listo.
export function focusState(parcel, now = Date.now()) {
  const info = contentInfo(parcel);
  if (!info || isReady(parcel, now)) return { available: false, watered: false };
  const cycleMs = (info.focus.cycleMins || 1320) * 60_000;
  const planted = new Date(parcel.planted_at).getTime();
  const cycleStart = planted + Math.floor(Math.max(0, now - planted) / cycleMs) * cycleMs;
  const last = parcel.last_focus_at ? new Date(parcel.last_focus_at).getTime() : 0;
  const wateredThisCycle = last >= cycleStart;
  const remaining = (info.focus.maxCycles || 1) - (parcel.focus_count || 0);
  return {
    available: !wateredThisCycle && remaining > 0,
    watered: wateredThisCycle || (remaining <= 0 && (parcel.focus_count || 0) > 0),
    count: parcel.focus_count || 0,
    max: info.focus.maxCycles || 1,
    cost: info.focus.cost,
    bonusPct: info.focus.bonusPct,
  };
}

export function timeLeftLabel(readyAt, now = Date.now()) {
  if (!readyAt) return '';
  const ms = new Date(readyAt).getTime() - now;
  if (ms <= 0) return 'Lista';
  const mins = Math.ceil(ms / 60_000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function fmtDuration(mins) {
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m';
}

// Resumen por producto de un conjunto de parcelas: cuántas hay, cuántas listas y
// cuándo termina la última.
export function summarize(parcels, now = Date.now()) {
  const groups = new Map();
  for (const p of parcels) {
    const info = contentInfo(p);
    if (!info) continue;
    const g = groups.get(info.productKey) ?? { key: info.productKey, name: info.name, image: info.image, count: 0, ready: 0, nextAt: null, lastAt: null };
    g.count += 1;
    if (isReady(p, now)) g.ready += 1;
    else {
      const t = new Date(p.ready_at).getTime();
      if (!g.nextAt || t < g.nextAt) g.nextAt = t;
      if (!g.lastAt || t > g.lastAt) g.lastAt = t;
    }
    groups.set(info.productKey, g);
  }
  return [...groups.values()].sort((a, b) => b.ready - a.ready || b.count - a.count);
}

export function islandStats(parcels, now = Date.now()) {
  let ready = 0, growing = 0, focusable = 0, nextAt = null;
  for (const p of parcels) {
    if (!p.content_id) continue;
    if (isReady(p, now)) ready += 1;
    else {
      growing += 1;
      const t = new Date(p.ready_at).getTime();
      if (!nextAt || t < nextAt) nextAt = t;
    }
    if (focusState(p, now).available) focusable += 1;
  }
  return { ready, growing, focusable, nextAt };
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------
const PARCEL_COLS = 'id, island_id, position, parcel_type, content_id, phase, planted_at, ready_at, focus_count, last_focus_at';

export async function fetchIslands() {
  const { data, error } = await supabase
    .from('islands')
    .select(`id, name, image_item, created_at, parcels (${PARCEL_COLS})`)
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function fetchIsland(id) {
  const { data, error } = await supabase
    .from('islands')
    .select(`id, name, image_item, created_at, parcels (${PARCEL_COLS})`)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createIsland({ name, image_item }) {
  const { data, error } = await supabase.from('islands').insert({ name, image_item: image_item || null }).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function updateIsland(id, { name, image_item }) {
  const { error } = await supabase.from('islands').update({ name, image_item: image_item || null }).eq('id', id);
  if (error) throw error;
}

export async function deleteIsland(id) {
  const { error } = await supabase.from('islands').delete().eq('id', id);
  if (error) throw error;
}

export async function addParcels(islandId, positions, parcelType) {
  if (!positions.length) return;
  const rows = positions.map((position) => ({ island_id: islandId, position, parcel_type: parcelType }));
  const { error } = await supabase.from('parcels').insert(rows);
  if (error) throw error;
}

export async function removeParcels(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('parcels').delete().in('id', ids);
  if (error) throw error;
}

const EMPTY = { content_id: null, phase: null, planted_at: null, ready_at: null, focus_count: 0, last_focus_at: null };

// Planta o coloca el mismo contenido en varias parcelas, con el timer desde ahora.
export async function setContent(ids, { phase, contentId, mins }) {
  if (!ids.length) return;
  const now = new Date();
  const row = {
    content_id: contentId, phase,
    planted_at: now.toISOString(),
    ready_at: new Date(now.getTime() + mins * 60_000).toISOString(),
    focus_count: 0, last_focus_at: null,
  };
  const { error } = await supabase.from('parcels').update(row).in('id', ids);
  if (error) throw error;
}

export async function clearContent(ids) {
  if (!ids.length) return;
  const { error } = await supabase.from('parcels').update(EMPTY).in('id', ids);
  if (error) throw error;
}

// Cosecha y vuelve a plantar lo mismo. Los animales en producción siguen en su parcela
// y empiezan otro ciclo; las crías que terminan de crecer pasan a producción si dan producto.
export async function harvestAndReplant(parcels) {
  const groups = new Map();
  for (const p of parcels) {
    const info = contentInfo(p);
    if (!info) continue;
    let next;
    if (p.phase === 'breeding') {
      const a = ANIMAL_BY_ID.get(p.content_id);
      next = { phase: 'breeding', contentId: a.id, mins: a.growMins };
    } else {
      next = { phase: p.phase, contentId: p.content_id, mins: info.mins };
    }
    const k = `${next.phase}:${next.contentId}`;
    const g = groups.get(k) ?? { ...next, ids: [] };
    g.ids.push(p.id);
    groups.set(k, g);
  }
  await Promise.all([...groups.values()].map((g) => setContent(g.ids, g)));
}

// Pasa crías adultas a producción (huevos o leche).
export async function startProduction(parcels) {
  const groups = new Map();
  for (const p of parcels) {
    const a = ANIMAL_BY_ID.get(p.content_id);
    if (p.phase !== 'breeding' || !a?.product || p.parcel_type !== 'PASTURE') continue;
    const g = groups.get(a.grownId) ?? { phase: 'production', contentId: a.grownId, mins: a.productMins, ids: [] };
    g.ids.push(p.id);
    groups.set(a.grownId, g);
  }
  await Promise.all([...groups.values()].map((g) => setContent(g.ids, g)));
}

export async function applyFocus(parcels) {
  const now = new Date().toISOString();
  await Promise.all(parcels.map(async (p) => {
    const { error } = await supabase
      .from('parcels')
      .update({ focus_count: (p.focus_count || 0) + 1, last_focus_at: now })
      .eq('id', p.id);
    if (error) throw error;
  }));
}

// ---------------------------------------------------------------------------
// Avisos del navegador cuando algo queda listo (mientras la app esté abierta).
// ---------------------------------------------------------------------------
const ALERT_KEY = 'albion-island-alerts';

export function alertsEnabled() {
  return typeof Notification !== 'undefined' && Notification.permission === 'granted' && localStorage.getItem(ALERT_KEY) === '1';
}

export async function setAlertsEnabled(on) {
  if (!on) {
    localStorage.removeItem(ALERT_KEY);
    return false;
  }
  if (typeof Notification === 'undefined') throw new Error('Este navegador no permite notificaciones');
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('No diste permiso de notificaciones al navegador');
  localStorage.setItem(ALERT_KEY, '1');
  return true;
}
