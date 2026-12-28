import { supabase } from '@/lib/supabase';
import { eventTime } from '@/lib/killboard';
import { loadItemNames } from '@/lib/itemNames';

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
export const isHealerWeapon = (type) => /HOLYSTAFF|DIVINESTAFF|NATURESTAFF|WILDSTAFF/.test(weaponBase(type) ?? '');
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
    capped: members.some(isCapped) || isReduced(e),
  };
}

// ---- Nivel de equipo ----

// Tier + encantamiento: 8.3 y 7.4 valen lo mismo (11).
export function gearLevel(type) {
  const m = /^T(\d)_[^@]*(?:@(\d))?/.exec(type ?? '');
  return m ? Number(m[1]) + Number(m[2] ?? 0) : 0;
}
// Lo mejor entre el arma y la armadura de los jugadores.
export const bestGear = (members) =>
  Math.max(0, ...members.flatMap((m) => [gearLevel(m.Equipment?.MainHand?.Type), gearLevel(m.Equipment?.Armor?.Type)]));

export const GEAR_LEVELS = [
  { value: 0, label: 'Cualquiera' },
  { value: 8, label: '8.0 o equivalente' },
  { value: 9, label: '8.1 o equivalente' },
  { value: 10, label: '8.2 o equivalente' },
  { value: 11, label: '8.3 o equivalente' },
  { value: 12, label: '8.4 o equivalente' },
];

// ---- IP rebajado (Profundidades, Hellgate...) ----

// IP que da el ítem por sí solo, sin contar la especialización del jugador.
const QUALITY_IP = [0, 0, 20, 40, 60, 100];
function itemIp(item) {
  const m = /^T(\d)_[^@]*(?:@(\d))?/.exec(item?.Type ?? '');
  return m ? 300 + 100 * Number(m[1]) + 100 * Number(m[2] ?? 0) + (QUALITY_IP[item.Quality] ?? 0) : 0;
}
function gearIp(eq) {
  const weapon = itemIp(eq?.MainHand);
  const offhand = /_2H_/.test(eq?.MainHand?.Type ?? '') ? weapon : itemIp(eq?.OffHand);
  return (weapon + offhand + itemIp(eq?.Head) + itemIp(eq?.Armor) + itemIp(eq?.Shoes) + itemIp(eq?.Cape)) / 6;
}
// La especialización siempre suma: en kills reales de más de 1300 el IP normal queda 200 o más por encima del
// equipo, y donde el juego lo rebaja queda por debajo (todo 8.4 da 1560 y sale 1350).
const MIN_SPEC_IP = 100;
export const isCapped = (m) => m.AverageItemPower > 0 && m.AverageItemPower < gearIp(m.Equipment) + MIN_SPEC_IP;

// En Hellgate el rebajado es parejo para los dos bandos: ahí a nadie le suma 200 la especialización, y fuera de ahí lo normal
// es de 300 a 450. Con equipo barato no se puede saber: por debajo de 1200 casi no se rebaja.
const REDUCED_SPEC_IP = 200;
const REDUCED_FROM = 1200;
export function isReduced(e) {
  const known = [e.Killer, ...(e.Participants ?? []), e.Victim].filter((p) => p.AverageItemPower > 0);
  return (
    new Set(known.map((p) => p.Id)).size > 1 &&
    known.some((p) => p.AverageItemPower >= REDUCED_FROM) &&
    known.every((p) => p.AverageItemPower < gearIp(p.Equipment) + REDUCED_SPEC_IP)
  );
}

// ---- Mundo abierto ----

// Señales de que un jugador no está en Duo Mists. Pelea con más gente que el dúo: { id, time, size (su grupo), outsiders (ajenos al grupo), weapon (la suya) }.
// Devuelve [idDelJugador, pelea] de cada uno; vacío = pelea limpia o en solitario. Si el grupo era de 3 o más,
// también cuenta para la víctima.
export function crowdOf(e) {
  const size = e.groupMemberCount ?? 1;
  if (size < 2) return [];
  const group = [e.Killer, ...(e.GroupMembers ?? [])];
  const ids = new Set(group.map((m) => m.Id));
  const outsiders = (e.Participants ?? []).filter((p) => !ids.has(p.Id)).length;
  if (size === 2 && !outsiders) return [];
  const all = [...(e.Participants ?? []), ...group];
  const rows = [...ids].map((id) => {
    const weapon = weaponBase(weaponOf(all.find((p) => p.Id === id && weaponOf(p))));
    return [id, { id: e.EventId, time: eventTime(e), size, outsiders, weapon }];
  });
  if (size > 2) rows.push([e.Victim.Id, { id: e.EventId, time: eventTime(e), size, outsiders, weapon: null }]);
  return rows;
}

// Batallas grandes: Albion agrupa con BattleId las kills de una misma pelea. En Duo Mists se han visto hasta 9.
export const BIG_BATTLE = 10;
export const battleFight = (id, time, battle, party = 1) => ({ id: `b${id}`, time, battle, party });

// Sin el recolector se van juntando aquí, con las mismas reglas que collector_battles():
// - battles: BattleId -> { players: Map(jugador -> última vez), party: el grupo más grande que se vio en ella }
// - parties: jugador -> { time, size } de la última vez que iba en un grupo de 3 o más
export const newBattles = () => ({ battles: new Map(), parties: new Map() });
const SAME_PARTY = 20 * 60e3; // cuánto se supone que alguien sigue en el grupo en el que se le vio
export function battlesOf(events, { battles, parties }) {
  const touched = new Set();
  const grouped = new Set();
  for (const e of events) {
    if (e.groupMemberCount > 2) {
      for (const { Id } of [e.Killer, ...(e.GroupMembers ?? [])]) {
        grouped.add(Id);
        if (!(parties.get(Id)?.time >= eventTime(e))) parties.set(Id, { time: eventTime(e), size: e.groupMemberCount });
      }
    }
    if (!e.BattleId) continue; // las kills del recolector no lo traen: él ya lleva la cuenta
    const b = battles.get(e.BattleId) ?? { players: new Map(), party: 1 };
    const { players } = b;
    b.party = Math.max(b.party, e.groupMemberCount ?? 1);
    for (const p of [e.Killer, e.Victim, ...(e.Participants ?? []), ...(e.GroupMembers ?? [])]) {
      players.set(p.Id, Math.max(players.get(p.Id) ?? 0, eventTime(e)));
    }
    battles.set(e.BattleId, b);
    touched.add(e.BattleId);
  }
  for (const [id, b] of battles) if ([...b.players.keys()].some((p) => grouped.has(p))) touched.add(id);
  return [...touched].flatMap((id) => {
    const b = battles.get(id);
    for (const [p, time] of b.players) {
      const seen = parties.get(p);
      if (seen && Math.abs(seen.time - time) <= SAME_PARTY) b.party = Math.max(b.party, seen.size);
    }
    if (b.players.size < BIG_BATTLE && b.party < 3) return [];
    return [...b.players].map(([p, time]) => [p, battleFight(id, time, b.players.size, b.party)]);
  });
}

// En Duo Mists nadie va en grupo de 3 o más (en Ávalon son hasta 7) ni hay batallas grandes: una sola señal de esas basta, hasta que
// el dúo vuelva a matar solo. Un metiche en la pelea pesa poco: le pasa a cualquiera, y solo cuenta si se repite.
const isSignal = (f) => f.battle >= BIG_BATTLE || f.party > 2 || f.size > 2;
export const CLEAN_KILLS = 2; // kills limpias para dar por bueno a un dúo
const OUTSIDER_WEIGHT = 0.5;
const MIN_EVIDENCE = 1.5; // tres peleas con metiches
const HALF_LIFE = 30 * 60e3; // lo reciente manda: si cambian de contenido, se nota pronto
export const EVIDENCE_WINDOW = 2 * 3600e3;

// Junta las kills limpias del dúo (`sightings`) con sus peleas con más gente:
// - openWorld: ¿hay una señal clara reciente, o últimamente pelean más con metiches que solos los dos?
// - exit: si es así, { time, fight } de la pelea que lo delató (sin fight: fueron varias con metiches).
// - lastFight: su pelea con metiches más reciente, si iban los dos en grupo de 2 y con las armas de siempre.
//   Vale como haberlos visto otra vez.
// Un DPS + healer casi nunca lleva esas mismas armas a otro contenido: para ellos una pelea con metiches cuenta como
// de Duo Mists, y basta con que la última haya sido de los dos solos en grupo para no darlos por idos.
export function assessDuo(members, sightings, crowd) {
  const lists = members.map((m) => new Map((crowd.get(m.Id) ?? []).map((f) => [f.id, f])));
  const usual = members.map(
    (m) => new Set([m, ...sightings.flatMap((s) => s.members).filter((x) => x.Id === m.Id)].map((x) => weaponBase(weaponOf(x))).filter(Boolean)),
  );
  // Si no se sabe el arma se da por buena.
  const sameBuild = (f) =>
    f.size === 2 &&
    lists.every((l, i) => {
      const mine = l.get(f.id);
      return mine && (!mine.weapon || !usual[i].size || usual[i].has(mine.weapon));
    });
  const fights = [...new Map(lists.flatMap((l) => [...l])).values()];
  const together = fights.filter(sameBuild);
  const lastFight = together.reduce((a, f) => (!a || f.time > a.time ? f : a), null);
  if (!fights.length) return { openWorld: false, lastFight };

  const healer = duoTags(members).includes('healer');
  const clean = [...sightings.map((s) => s.time), ...(healer ? together.map((f) => f.time) : [])];
  const last = Math.max(...clean, ...fights.map((f) => f.time));

  const signal = fights.filter((f) => isSignal(f) && last - f.time <= EVIDENCE_WINDOW).reduce((a, f) => (!a || f.time > a.time ? f : a), null);
  if (signal && sightings.filter((s) => s.time > signal.time).length < CLEAN_KILLS) {
    return { openWorld: true, lastFight, exit: { time: signal.time, fight: signal } };
  }

  const against = fights.filter((f) => !isSignal(f) && !(healer && together.includes(f)));
  if (healer && Math.max(0, ...clean) > Math.max(0, ...against.map((f) => f.time))) {
    return { openWorld: false, lastFight };
  }
  const recent = against.filter((f) => last - f.time <= EVIDENCE_WINDOW);
  const decay = (t) => 0.5 ** ((last - t) / HALF_LIFE);
  const openWorld =
    recent.length * OUTSIDER_WEIGHT >= MIN_EVIDENCE &&
    recent.reduce((n, f) => n + OUTSIDER_WEIGHT * decay(f.time), 0) > clean.reduce((n, t) => n + decay(t), 0);
  return { openWorld, lastFight, exit: openWorld ? { time: Math.max(...recent.map((f) => f.time)) } : undefined };
}

// Por qué se fue un dúo del radar, en pocas palabras. `deaths`: sus muertes, por si la señal fue una de ellas.
export function exitReason({ capped, fight }, deaths = []) {
  if (capped) return 'IP rebajado: Hellgate o Profundidades';
  if (!fight) return 'Varias peleas con más gente';
  if (fight.battle >= BIG_BATTLE) return `Batalla de ${fight.battle} jugadores`;
  const size = fight.party > 2 ? fight.party : fight.size;
  if (deaths.some((d) => d.event.EventId === fight.id)) return `Lo mató un grupo de ${size}`;
  return `Pelea con un grupo de ${size}`;
}

// Muerte como las de Duo Mists: los mató un grupo de 2 o alguien solo, sin más gente en la pelea. Aunque antes anduvieran en
// otro lado, esa caída sí interesa.
export function isCleanDeath({ event: e, time }, crowd) {
  if ((e.groupMemberCount ?? 1) > 2) return false;
  const ids = new Set([e.Killer.Id, ...(e.GroupMembers ?? []).map((m) => m.Id)]);
  if ((e.Participants ?? []).some((p) => !ids.has(p.Id))) return false;
  return !(crowd.get(e.Victim.Id) ?? []).some((f) => isSignal(f) && Math.abs(f.time - time) <= SAME_FIGHT);
}

// ---- Dúos caídos ----

const PARTNER_TTL = 3 * 3600e3; // cuánto se confía en una pareja vista
const SAME_FIGHT = 90e3; // dos muertes contra el mismo grupo en este lapso son la misma pelea
const SAME_DUO = 10 * 60e3; // los dos del dúo pueden caer con minutos de diferencia
export const MAX_KILLER_GROUP = 5; // los grupos grandes son ZvZ

// Quiénes hicieron la kill: primero el del golpe final, luego los que participaron y al final
// los del grupo que no participaron (de esos la API da, si acaso, el arma). A estos se les completa el equipo
// con las otras muertes de la misma pelea (`others`).
export function killersIn(e, others = []) {
  const byId = new Map();
  for (const p of [e.Killer, ...(e.Participants ?? []), ...(e.GroupMembers ?? [])]) {
    if (p?.Id && p.Id !== e.Victim.Id && !byId.has(p.Id)) byId.set(p.Id, p);
  }
  const known = others.flatMap((o) => [o.Killer, ...(o.Participants ?? [])]).filter((p) => p?.AverageItemPower > 0);
  return [...byId.values()].map((k) => (k.AverageItemPower > 0 ? k : (known.find((p) => p.Id === k.Id) ?? k)));
}

// Junta las muertes en dúos. La API no dice el grupo de la víctima, así que se deduce:
// - confirmado: el feed ya vio a la víctima matando en un grupo de 2 (`partners`)
// - probable: el mismo grupo mató exactamente a 2 jugadores con segundos de diferencia
// Los rastreados salen siempre, aunque no se conozca su compañero.
export function buildFallen(deaths, partners, isTracked) {
  const list = [...deaths].sort((a, b) => a.time - b.time);
  const groups = [];
  const open = new Map(); // pairKey -> último grupo
  const loose = [];

  for (const d of list) {
    const v = d.event.Victim;
    const known = partners.get(v.Id);
    if (!known || Math.abs(d.time - known.time) > PARTNER_TTL) {
      loose.push(d);
      continue;
    }
    const key = pairKey(v.Id, known.mate.Id);
    let g = open.get(key);
    if (!g || d.time - g.time > SAME_DUO) {
      g = { key: `${key}|${d.event.EventId}`, members: [v, known.mate], fallen: new Map(), probable: false };
      open.set(key, g);
      groups.push(g);
    }
    g.fallen.set(v.Id, d);
    g.members = g.members.map((m) => (m.Id === v.Id ? v : m));
    g.time = d.time;
  }

  const killersOf = (d) => new Set([d.event.Killer.Id, ...(d.event.GroupMembers ?? []).map((m) => m.Id)]);
  const used = new Set();
  for (const d of loose) {
    if (used.has(d)) continue;
    const ks = killersOf(d);
    const fight = list.filter(
      (x) => Math.abs(x.time - d.time) <= SAME_FIGHT && [...killersOf(x)].some((id) => ks.has(id)) && !ks.has(x.event.Victim.Id),
    );
    const victims = new Set(fight.map((x) => x.event.Victim.Id));
    const mate = fight.find((x) => x !== d && x.event.Victim.Id !== d.event.Victim.Id);
    if (victims.size === 2 && mate && loose.includes(mate) && !used.has(mate)) {
      used.add(d).add(mate);
      groups.push({
        key: `p|${d.event.EventId}`,
        members: [d.event.Victim, mate.event.Victim],
        fallen: new Map([d, mate].map((x) => [x.event.Victim.Id, x])),
        probable: true,
        time: Math.max(d.time, mate.time),
      });
    } else if (isTracked(d.event.Victim.Id)) {
      used.add(d);
      groups.push({
        key: `t|${d.event.EventId}`,
        members: [d.event.Victim],
        fallen: new Map([[d.event.Victim.Id, d]]),
        probable: false,
        time: d.time,
      });
    }
  }

  return groups
    .map((g) => ({ ...g, reduced: [...g.fallen.values()].every((d) => isReduced(d.event)), tags: duoTags(g.members), gear: bestGear(g.members), tracked: g.members.some((m) => isTracked(m.Id)) }))
    .sort((a, b) => b.time - a.time);
}

// Qué dúos caídos se muestran. Los rastreados pasan siempre.
export function matchesFallen(g, { deathPreset, deathGear, minIp, hideCapped }) {
  if (g.tracked) return true;
  if (hideCapped && (g.reduced || g.members.some(isCapped))) return false;
  if (deathPreset === 'tagged' ? !g.tags.length : deathPreset !== 'all' && !g.tags.includes(deathPreset)) return false;
  if (minIp && g.members.some((m) => m.AverageItemPower > 0 && m.AverageItemPower < minIp)) return false;
  return g.gear >= (deathGear || 0);
}

const fold = (s) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ¿El dúo pasa los filtros del radar?
export function matchesFilters(duo, { preset, weapon1, weapon2, minIp, minGear }, names) {
  if (minGear && bestGear(duo.members) < minGear) return false;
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
  const clean = (name) => name.replace(/\s+del anciano$/i, '');
  // Al catálogo de builds le faltan algunas armas: se completan con los nombres oficiales de T8.
  const all = await loadItemNames().catch(() => ({}));
  weaponNames = {};
  for (const [id, name] of Object.entries(all)) {
    const m = /^T8_((?:MAIN|2H)_(?!TOOL).+)$/.exec(id);
    if (m) weaponNames[m[1]] = clean(name);
  }
  for (const it of Object.values(best)) weaponNames[it.base_id] = clean(it.name_es || it.name_en || it.base_id);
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
