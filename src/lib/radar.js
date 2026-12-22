import { supabase } from '@/lib/supabase';
import { eventTime } from '@/lib/killboard';

// Armas que el usuario considera de combo oneshot (sin el tier): no significa que siempre lo
// jueguen así, solo que vale la pena guardarlos para revisarlos.
export const ONESHOT_WEAPONS = new Set([
  'MAIN_DAGGER', // Daga
  '2H_QUARTERSTAFF_AVALON', // Buscador de grial
  '2H_ROCKSTAFF_KEEPER', // Bastón de equilibrio
  '2H_GLACIALSTAFF', // Bastón glacial
  '2H_INFERNOSTAFF_MORGANA', // Bastón flamígero
  'MAIN_CURSEDSTAFF_AVALON', // Invocador oscuro (Shadowcaller)
  '2H_CROSSBOW_CANNON_AVALON', // Modelador de energía
  '2H_TWINSCYTHE_HELL', // Guadaña de almas
  'MAIN_MACE', // Maza
  '2H_POLEHAMMER', // Martillo largo
  '2H_HAMMER_UNDEAD', // Martillo de la tumba
]);

export const weaponBase = (type) => (type ? type.replace(/^T\d_/, '').split('@')[0] : null);
export const isHealerWeapon = (type) => /HOLYSTAFF|NATURESTAFF/.test(weaponBase(type) ?? '');
export const isOneshotWeapon = (type) => ONESHOT_WEAPONS.has(weaponBase(type));
export const weaponOf = (p) => p?.Equipment?.MainHand?.Type ?? null;

// Etiquetas del dúo: "healer" si uno de los dos cura; "oneshot" si ninguno cura y alguno lleva arma de la lista.
export function duoTags(members) {
  const weapons = members.map(weaponOf);
  if (weapons.some(isHealerWeapon)) return ['healer'];
  if (weapons.some(isOneshotWeapon)) return ['oneshot'];
  return [];
}

export const pairKey = (a, b) => [a, b].sort().join('|');

// Fama normal de una kill según el IP de la víctima (ajustada con kills reales de dúos en mundo abierto:
// ~23k con IP 1100, ~35k con IP 1250). En zonas no letales la kill da 0 de fama, y en zonas naranjas o
// reducidas da muchísimo menos de lo esperado para ese equipo.
const expectedFame = (ip) => 23000 * Math.exp(0.0028 * (ip - 1100));
export function fameOk(e) {
  const fame = e.TotalVictimKillFame ?? 0;
  if (fame <= 0) return false;
  const ip = e.Victim?.AverageItemPower ?? 0;
  return !ip || fame >= 0.2 * expectedFame(ip);
}

// Un dúo es un grupo de exactamente 2 jugadores del lado del asesino (aunque en esa kill solo pegara uno).
// Si en la kill participó alguien de fuera del dúo, se ignora: tarde o temprano matarán solos.
export function duoFromEvent(e) {
  if (e.groupMemberCount !== 2 || e.GroupMembers?.length !== 2) return null;
  const groupIds = new Set(e.GroupMembers.map((m) => m.Id));
  if ((e.Participants ?? []).some((p) => !groupIds.has(p.Id))) return null;
  const parts = new Map((e.Participants ?? []).map((p) => [p.Id, p]));
  // Se usa el equipo del participante si pegó (es el más fiel); si no, el del grupo.
  const members = e.GroupMembers.map((m) => ({ ...m, ...(parts.get(m.Id) ?? {}) }));
  members.sort((x, y) => (y.Id === e.Killer.Id) - (x.Id === e.Killer.Id)); // asesino primero
  return {
    key: pairKey(members[0].Id, members[1].Id),
    members,
    event: e,
    time: eventTime(e),
    tags: duoTags(members),
    fameOk: fameOk(e),
  };
}

const fold = (s) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ¿El dúo pasa los filtros del radar?
export function matchesFilters(duo, { preset, weapon1, weapon2, minIp }, names) {
  if (preset === 'healer' && !duo.tags.includes('healer')) return false;
  if (preset === 'oneshot' && !duo.tags.includes('oneshot')) return false;
  // El IP solo se conoce de quien pegó: el compañero que no participó viene en 0 y no cuenta.
  if (minIp && duo.members.some((m) => m.AverageItemPower > 0 && m.AverageItemPower < minIp)) return false;
  const w = duo.members.map((m) => fold(names?.[weaponBase(weaponOf(m))] ?? weaponBase(weaponOf(m))));
  const q1 = fold(weapon1).trim();
  const q2 = fold(weapon2).trim();
  const has = (i, q) => !q || w[i].includes(q);
  return (has(0, q1) && has(1, q2)) || (has(1, q1) && has(0, q2));
}

// Nombres en español de las armas (sin "del anciano"), para buscar y para las sugerencias.
let weaponNames = null;
export async function fetchWeaponNames() {
  if (weaponNames) return weaponNames;
  const { data, error } = await supabase.from('items').select('base_id, name_es, name_en, tier').eq('slot', 'mainhand');
  if (error) throw error;
  const best = {};
  for (const it of data) if (!best[it.base_id] || it.tier > best[it.base_id].tier) best[it.base_id] = it;
  weaponNames = Object.fromEntries(
    Object.values(best).map((it) => [it.base_id, (it.name_es || it.name_en || it.base_id).replace(/\s+del anciano$/i, '')]),
  );
  return weaponNames;
}

// ---- Pre-rastreados ----

export const SCOUT_DAYS = 3;
const COLS =
  'id, server, player_id, name, guild_name, partner_id, partner_name, weapon, partner_weapon, ip, tags, kills, first_seen_at, last_seen_at';

// Filas para guardar a los dos miembros de cada dúo.
export function scoutRows(duos) {
  return duos.flatMap((d) =>
    d.members.map((m, i) => {
      const o = d.members[1 - i];
      return {
        player_id: m.Id,
        name: m.Name,
        guild_name: m.GuildName || null,
        partner_id: o.Id,
        partner_name: o.Name,
        weapon: weaponOf(m),
        partner_weapon: weaponOf(o),
        ip: Math.round(m.AverageItemPower ?? 0) || null,
        tags: d.tags,
        event_id: d.event.EventId,
        seen_at: d.event.TimeStamp,
      };
    }),
  );
}

export async function saveScouted(server, duos) {
  const rows = scoutRows(duos);
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.rpc('scout_players', { p_server: server, p_players: rows.slice(i, i + 200) });
    if (error) throw error;
  }
}

export async function fetchScouted() {
  const since = new Date(Date.now() - SCOUT_DAYS * 864e5).toISOString();
  // Lo que pasó de 3 días se borra (la función también limpia al guardar).
  await supabase.from('scouted_players').delete().lt('last_seen_at', since);
  const { data, error } = await supabase
    .from('scouted_players')
    .select(COLS)
    .gte('last_seen_at', since)
    .order('last_seen_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function removeScouted(ids) {
  const { error } = await supabase.from('scouted_players').delete().in('id', ids);
  if (error) throw error;
}

// Junta a los pre-rastreados en dúos: cada fila con su compañero, si el compañero también está guardado.
export function groupScouted(rows) {
  const byPlayer = new Map(rows.map((r) => [`${r.server}/${r.player_id}`, r]));
  const used = new Set();
  const groups = [];
  for (const r of rows) {
    if (used.has(r.id)) continue;
    used.add(r.id);
    const mate = r.partner_id && byPlayer.get(`${r.server}/${r.partner_id}`);
    if (mate && !used.has(mate.id) && mate.partner_id === r.player_id) {
      used.add(mate.id);
      groups.push({ key: r.id, members: [r, mate] });
    } else {
      groups.push({ key: r.id, members: [r] });
    }
  }
  return groups;
}
