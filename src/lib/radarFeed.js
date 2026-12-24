import { supabase } from '@/lib/supabase';

// Kills que junta el recolector de Supabase (supabase/functions/collect-kills): una sola lectura de
// Albion por minuto para todos. Si no está instalado o se atrasó, el radar lee la API por su cuenta.

export const HISTORY_HOURS = 24; // lo que se guarda

// El recolector no repite a quien ya va en Participants: aquí se vuelve a armar la kill como la da Albion.
function hydrate(e) {
  const parts = new Map(e.Participants.map((p) => [p.Id, p]));
  const full = (p) => parts.get(p.Id) ?? p;
  return { ...e, Killer: full(e.Killer), GroupMembers: e.GroupMembers.map(full) };
}

// Kills desde `from` (ms) y posteriores a `after`. null = el recolector no está disponible.
export async function fetchRadarFeed(server, { from, after = 0, minIp = 0 }) {
  const { data, error } = await supabase.rpc('radar_feed', {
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

export async function fetchRadarInventory(server, eventId) {
  const { data, error } = await supabase.rpc('radar_inventory', { p_server: server, p_event: eventId });
  if (error) throw error;
  return data ?? [];
}
