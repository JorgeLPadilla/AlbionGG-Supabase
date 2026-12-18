import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

// API oficial del killboard de Albion. No permite llamadas directas desde el navegador,
// así que se usa un proxy: el de Vite en desarrollo (vite.config.js) o el que indique
// VITE_ALBION_API_BASE en producción (debe responder en <base>/<servidor>/...).
const API_BASE = (import.meta.env.VITE_ALBION_API_BASE || '/albion-api').replace(/\/$/, '');

export const SERVERS = [
  { id: 'americas', label: 'América', short: 'US' },
  { id: 'europe', label: 'Europa', short: 'EU' },
  { id: 'asia', label: 'Asia', short: 'AS' },
];
export const SERVER_SHORT = Object.fromEntries(SERVERS.map((s) => [s.id, s.short]));
export const isServer = (s) => SERVERS.some((x) => x.id === s);

const SERVER_KEY = 'albion-killboard-server';
export const lastServer = () => {
  const s = localStorage.getItem(SERVER_KEY);
  return isServer(s) ? s : 'americas';
};
export const rememberServer = (s) => localStorage.setItem(SERVER_KEY, s);

async function api(server, path, { retries = 1 } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`${API_BASE}/${server}${path}`, { headers: { Accept: 'application/json' } });
    } catch {
      if (attempt < retries) continue;
      throw new Error('No se pudo contactar la API de Albion');
    }
    // La API de Albion falla seguido con 5xx cuando está saturada: se reintenta una vez.
    if (res.status >= 500 && attempt < retries) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`La API de Albion respondió ${res.status}. Intenta de nuevo en un momento.`);
    return res.json();
  }
}

export async function searchPlayers(server, query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const data = await api(server, `/search?q=${encodeURIComponent(q)}`);
  const players = data?.players ?? [];
  // Primero la coincidencia exacta, luego por fama de kills.
  const lower = q.toLowerCase();
  return players.sort(
    (a, b) => (b.Name.toLowerCase() === lower) - (a.Name.toLowerCase() === lower) || (b.KillFame ?? 0) - (a.KillFame ?? 0),
  );
}

export const fetchPlayer = (server, id) => api(server, `/players/${encodeURIComponent(id)}`);

// Kills y muertes recientes del jugador (la API da las últimas 10 de cada una).
export async function fetchPlayerEvents(server, id) {
  const [kills, deaths] = await Promise.all([
    api(server, `/players/${encodeURIComponent(id)}/kills`),
    api(server, `/players/${encodeURIComponent(id)}/deaths`),
  ]);
  const tag = (list, kind) => (list ?? []).map((e) => ({ ...e, kind }));
  return [...tag(kills, 'kill'), ...tag(deaths, 'death')].sort((a, b) => eventTime(b) - eventTime(a));
}

export const eventTime = (e) => new Date(e.TimeStamp).getTime();

// Eventos recientes de un gremio (kills y muertes de sus miembros), de 51 en 51.
export async function fetchGuildEvents(server, guildId, pages = 1) {
  if (!guildId) return [];
  const all = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      api(server, `/events?limit=51&offset=${i * 51}&guildId=${encodeURIComponent(guildId)}`),
    ),
  );
  const seen = new Set();
  return all.flat().filter((e) => e && !seen.has(e.EventId) && seen.add(e.EventId));
}

// La API no tiene asistencias por jugador: su lista de kills solo trae las del golpe final.
// Se sacan de los eventos de su gremio: los que tienen al jugador entre los participantes
// sin ser el asesino ni la víctima. Solo aparecen si el asesino o la víctima son de su gremio.
export function assistsIn(events, playerId) {
  return events
    .filter((e) => e.Killer.Id !== playerId && e.Victim.Id !== playerId && e.Participants?.some((p) => p.Id === playerId))
    .map((e) => ({ ...e, kind: 'assist' }));
}

export async function fetchPlayerAssists(server, playerId, guildId, pages = 2) {
  return assistsIn(await fetchGuildEvents(server, guildId, pages), playerId);
}

export function mergeEvents(...lists) {
  const seen = new Set();
  return lists
    .flat()
    .filter((e) => !seen.has(`${e.kind}-${e.EventId}`) && seen.add(`${e.kind}-${e.EventId}`))
    .sort((a, b) => eventTime(b) - eventTime(a));
}

// Ejecuta tareas con un máximo de peticiones simultáneas, para no saturar la API.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { ok: true, value: await fn(items[i], i) };
      } catch (error) {
        out[i] = { ok: false, error };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------
const RENDER = 'https://render.albiononline.com/v1/item';

// El Type del evento ya trae el encantamiento (T6_2H_SPEAR@1); se usa la calidad real del ítem.
export function eventItemImage(item, size = 80) {
  if (!item?.Type) return null;
  const q = item.Quality > 0 ? item.Quality : 1;
  return `${RENDER}/${encodeURIComponent(item.Type)}.png?size=${size}&quality=${q}`;
}

export function itemTierLabel(type) {
  const m = /^T(\d)_.*?(?:@(\d))?$/.exec(type ?? '');
  if (!m) return '';
  return m[2] && m[2] !== '0' ? `T${m[1]}.${m[2]}` : `T${m[1]}`;
}

const nf = new Intl.NumberFormat('es-MX');
export const formatNumber = (n) => nf.format(Math.round(n ?? 0));
export function formatFame(n) {
  const v = n ?? 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return String(Math.round(v));
}

export function timeAgo(date, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(date).getTime()) / 1000));
  if (s < 60) return 'hace un momento';
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'hace 1 día' : `hace ${d} días`;
}

export const formatDateTime = (date) =>
  new Date(date).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

const AREA_LABEL = {
  OPEN_WORLD: 'Mundo abierto',
  HELLGATE: 'Hellgate',
  CORRUPTED_DUNGEON: 'Mazmorra corrupta',
  ARENA: 'Arena',
  CRYSTAL_LEAGUE: 'Liga de cristal',
  GVG: 'GvG',
  MISTS: 'Mists',
};
export function areaLabel(area) {
  if (!area) return null;
  return AREA_LABEL[area] ?? area.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

// Qué tan reciente es la última actividad conocida. La API no dice si alguien está conectado:
// solo se puede deducir por su última kill o muerte.
export function activityStatus(lastTime, now = Date.now()) {
  if (!lastTime) return { id: 'unknown', label: 'Sin actividad reciente', color: '#71717a' };
  const min = (now - lastTime) / 60000;
  if (min <= 30) return { id: 'hot', label: 'Activo', color: '#22c55e' };
  if (min <= 120) return { id: 'warm', label: 'Activo hace poco', color: '#eab308' };
  if (min <= 24 * 60) return { id: 'today', label: 'Hoy', color: '#f97316' };
  return { id: 'cold', label: 'Inactivo', color: '#71717a' };
}

export const playerPath = (server, id) => `/killboard/${server}/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------------------
// Supabase: personaje propio y rastreados
// ---------------------------------------------------------------------------
export function useMyCharacter() {
  const { user } = useAuth();
  const [state, setState] = useState({ loading: true, character: null });

  const load = useCallback(async () => {
    if (!user) return setState({ loading: false, character: null });
    const { data, error } = await supabase
      .from('profiles')
      .select('albion_server, albion_player_id, albion_name')
      .eq('id', user.id)
      .maybeSingle();
    const c = !error && data?.albion_player_id
      ? { server: data.albion_server, id: data.albion_player_id, name: data.albion_name }
      : null;
    setState({ loading: false, character: c });
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const setCharacter = useCallback(
    async (c) => {
      const { error } = await supabase
        .from('profiles')
        .update({
          albion_server: c?.server ?? null,
          albion_player_id: c?.id ?? null,
          albion_name: c?.name ?? null,
        })
        .eq('id', user.id);
      if (error) throw error;
      setState({ loading: false, character: c });
    },
    [user],
  );

  return { ...state, setCharacter, reload: load };
}

export async function fetchTracked() {
  const { data, error } = await supabase
    .from('tracked_players')
    .select('id, server, player_id, name, guild_name, note, created_at')
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function addTracked(server, player) {
  const { data, error } = await supabase
    .from('tracked_players')
    .insert({ server, player_id: player.Id, name: player.Name, guild_name: player.GuildName || null })
    .select('id, server, player_id, name, guild_name, note, created_at')
    .single();
  if (error) {
    if (error.code === '23505') throw new Error(`Ya rastreas a ${player.Name}`);
    throw error;
  }
  return data;
}

export async function updateTracked(id, patch) {
  const { error } = await supabase.from('tracked_players').update(patch).eq('id', id);
  if (error) throw error;
}

export async function removeTracked(id) {
  const { error } = await supabase.from('tracked_players').delete().eq('id', id);
  if (error) throw error;
}
