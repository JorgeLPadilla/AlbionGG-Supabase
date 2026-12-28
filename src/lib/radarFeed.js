import { supabase } from '@/lib/supabase';
import { battleFight } from '@/lib/radar';
import { mapLimit } from '@/lib/killboard';

// Kills que junta el recolector de Supabase (supabase/functions/collect-kills): una sola lectura de
// Albion por minuto para todos. Si no está instalado o se atrasó, el radar lee la API por su cuenta.

export const HISTORY_HOURS = 24; // lo que se guarda

// El recolector no repite a quien ya va en Participants: aquí se vuelve a armar la kill como la da Albion.
function hydrate(e) {
  const parts = new Map(e.Participants.map((p) => [p.Id, p]));
  const full = (p) => parts.get(p.Id) ?? p;
  return { ...e, Killer: full(e.Killer), GroupMembers: e.GroupMembers.map(full) };
}

const SLICE = 30 * 60e3; // el historial se pide en partes: todo junto, Supabase corta la consulta por tardada
const MIN_SLICE = 4 * 60e3;
const MAX_EVENTS = 8000;

// Kills entre `from` y `to` (null = hasta la más nueva). Si la parte falla, se intenta en mitades.
async function fetchSlice(server, from, to, minIp) {
  const { data, error } = await supabase.rpc('radar_feed_slice', {
    p_server: server,
    p_from: new Date(from).toISOString(),
    p_to: to && new Date(to).toISOString(),
    p_min_ip: minIp || 0,
  });
  if (!error) return [data];
  const end = to ?? Date.now();
  if (error.code === 'PGRST202' || end - from < MIN_SLICE) throw error;
  const mid = Math.round((from + end) / 2);
  return [...(await fetchSlice(server, mid, to, minIp)), ...(await fetchSlice(server, from, mid, minIp))];
}

// Todo el historial desde `from`, de lo más nuevo a lo más viejo. null = falta la migración radar_feed_slice.
async function fetchHistory(server, from, minIp) {
  const now = Date.now();
  const cuts = [];
  for (let to = null; (to ?? now) > from; to = cuts.at(-1).from) cuts.push({ from: Math.max(from, (to ?? now) - SLICE), to });
  let count = 0;
  const results = await mapLimit(cuts, 3, async (c) => {
    if (count >= MAX_EVENTS) return [];
    const parts = await fetchSlice(server, c.from, c.to, minIp);
    count += parts.reduce((n, p) => n + p.events.length, 0);
    return parts;
  });
  const failed = results.find((r) => !r.ok)?.error;
  if (failed?.code === 'PGRST202') return null;
  if (failed) throw failed;
  const parts = results.flatMap((r) => r.value);
  return {
    ...parts[0],
    // La lectura más vieja: lo que haya entrado mientras se pedían las partes se vuelve a pedir después.
    seq: Math.min(...parts.map((p) => p.seq)),
    events: parts.flatMap((p) => p.events),
  };
}

// Kills desde `from` (ms) y posteriores a `after`. null = el recolector no está disponible.
export async function fetchRadarFeed(server, { from, after = 0, minIp = 0 }) {
  const history = after ? null : await fetchHistory(server, from, minIp);
  const { data, error } = history ? { data: history } : await supabase.rpc('radar_feed', {
    p_server: server,
    p_from: new Date(from).toISOString(),
    p_after: after,
    p_min_ip: minIp || 0,
  });
  if (error || !data?.active) return null;
  return {
    events: data.events.map(hydrate),
    seq: data.seq,
    readAt: new Date(data.finished_at).getTime(),
    newest: data.newest_at ? new Date(data.newest_at).getTime() : null,
  };
}

// Sin las señales se colarían los de mundo abierto: si Supabase anda lento se insiste antes de seguir sin ellas.
async function rpcRetry(name, args) {
  for (let attempt = 0; ; attempt++) {
    const res = await supabase.rpc(name, args);
    if (!res.error || res.error.code === 'PGRST202' || attempt >= 2) return res;
    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
  }
}

// Peleas con más gente y batallas grandes o con grupos de 3 o más de esos jugadores: Map id -> [{ id, time, size, outsiders, weapon }] o
// [{ id, time, battle, party }]. weapon no viene si falta la migración radar_crowd_weapon, ni las batallas si falta radar_battles.
export async function fetchRadarCrowd(server, players) {
  if (!players.length) return new Map();
  const args = { p_server: server, p_players: players.slice(0, 3000) };
  const [crowd, battles] = await Promise.all([rpcRetry('radar_crowd_of', args), rpcRetry('radar_battles_of', args)]);
  if (crowd.error) throw crowd.error;
  const out = new Map(
    Object.entries(crowd.data ?? {}).map(([id, list]) => [id, list.map(([event, at, size, outsiders, weapon]) => ({ id: event, time: at * 1000, size, outsiders, weapon }))]),
  );
  for (const [id, list] of Object.entries(battles.data ?? {})) {
    out.set(id, [...(out.get(id) ?? []), ...list.map(([battle, at, size, party]) => battleFight(battle, at * 1000, size, party))]);
  }
  return out;
}

export async function fetchRadarInventory(server, eventId) {
  const { data, error } = await supabase.rpc('radar_inventory', { p_server: server, p_event: eventId });
  if (error) throw error;
  return data ?? [];
}
