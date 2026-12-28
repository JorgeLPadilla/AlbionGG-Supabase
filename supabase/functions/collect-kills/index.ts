// Recolector del radar de dúos. pg_cron lo llama cada minuto (ver la migración radar_collector).
// Lee las kills nuevas del servidor, se queda con las útiles para el radar y las guarda en la base.
// Va en un solo archivo y sin dependencias para poder pegarlo en el editor de Supabase.
// Se publica con "Verify JWT" apagado: quien la llame de más no logra nada, porque collector_claim
// solo deja una lectura cada 40 segundos.

const SERVER = 'americas';
const API = 'https://gameinfo.albiononline.com/api/gameinfo';
const PAGE = 51;
const STEP = 45; // las páginas se enciman: si dos seguidas no comparten kills, entre ellas falta algo
const MIN_PAGES = 6; // siempre se releen ~270 kills: Albion publica algunas con retraso
const MAX_PAGES = 21; // la API no deja ir más atrás
const TIME_LIMIT = 45_000;

// Mínimo amplio: cada quien ajusta el suyo en la página.
const MIN_IP = 1100;
const MAX_KILLER_GROUP = 5; // los grupos grandes son ZvZ
const SAME_FIGHT = 90_000;

const SLOTS = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Bag', 'Mount', 'Food', 'Potion'];

const time = (e) => new Date(e.TimeStamp).getTime();

// Misma regla que fameOk() en src/lib/radar.js.
function fameOk(e) {
  const fame = e.TotalVictimKillFame ?? 0;
  if (fame <= 0) return false;
  const ip = e.Victim?.AverageItemPower ?? 0;
  return !ip || fame >= 0.2 * 23000 * Math.exp(0.0028 * (ip - 1100));
}
const lowIp = (p) => p.AverageItemPower > 0 && p.AverageItemPower < MIN_IP;

const slimItem = (it) => ({ Type: it.Type, Quality: it.Quality, Count: it.Count });
function slimPlayer(p) {
  const Equipment = {};
  for (const s of SLOTS) if (p.Equipment?.[s]?.Type) Equipment[s] = slimItem(p.Equipment[s]);
  const out: Record<string, unknown> = { Id: p.Id, Name: p.Name, AverageItemPower: Math.round(p.AverageItemPower ?? 0), Equipment };
  if (p.GuildName) out.GuildName = p.GuildName;
  if (p.AllianceName) out.AllianceName = p.AllianceName;
  if (p.AllianceTag) out.AllianceTag = p.AllianceTag;
  if (p.DamageDone) out.DamageDone = Math.round(p.DamageDone);
  if (p.SupportHealingDone) out.SupportHealingDone = Math.round(p.SupportHealingDone);
  return out;
}

// La kill con solo lo que usa la app. Quien ya va en Participants no se repite entero en Killer
// ni en GroupMembers: la app lo vuelve a armar (hydrate() en src/lib/radarFeed.js).
export function slim(e) {
  const parts = new Set((e.Participants ?? []).map((p) => p.Id));
  const ref = (p) => (parts.has(p.Id) ? { Id: p.Id } : slimPlayer(p));
  return {
    EventId: e.EventId,
    TimeStamp: e.TimeStamp,
    TotalVictimKillFame: e.TotalVictimKillFame,
    KillArea: e.KillArea,
    numberOfParticipants: e.numberOfParticipants,
    groupMemberCount: e.groupMemberCount,
    Killer: ref(e.Killer),
    Victim: slimPlayer(e.Victim),
    Participants: (e.Participants ?? []).map(slimPlayer),
    GroupMembers: (e.GroupMembers ?? []).map(ref),
  };
}

// Parejas vistas: cualquier kill en grupo de 2 dice quién juega con quién.
export function partnersIn(events) {
  const out = new Map();
  for (const e of events) {
    if (e.groupMemberCount !== 2 || e.GroupMembers?.length !== 2) continue;
    const parts = new Map((e.Participants ?? []).map((p) => [p.Id, p]));
    const [a, b] = e.GroupMembers.map((m) => slimPlayer(parts.get(m.Id) ?? m));
    for (const [me, mate] of [[a, b], [b, a]]) {
      const prev = out.get(me.Id);
      if (!prev || prev.at < e.TimeStamp) out.set(me.Id, { player_id: me.Id, mate, at: e.TimeStamp });
    }
  }
  return out;
}

const isDuoKill = (e) => {
  if (e.groupMemberCount !== 2 || e.GroupMembers?.length !== 2) return false;
  const ids = new Set(e.GroupMembers.map((m) => m.Id));
  return (e.Participants ?? []).every((p) => ids.has(p.Id)) && ![e.Killer, ...(e.Participants ?? [])].some(lowIp);
};
const isDeath = (e) => (e.groupMemberCount ?? 1) <= MAX_KILLER_GROUP && fameOk(e);
const killersOf = (e) => [e.Killer.Id, ...(e.GroupMembers ?? []).map((m) => m.Id)];

// ¿El mismo grupo mató a exactamente 2 jugadores en segundos? Entonces probablemente eran dúo.
function probableDuo(e, deaths) {
  const ks = new Set(killersOf(e));
  const victims = new Set(
    deaths
      .filter((x) => Math.abs(time(x) - time(e)) <= SAME_FIGHT && !ks.has(x.Victim.Id) && killersOf(x).some((id) => ks.has(id)))
      .map((x) => x.Victim.Id),
  );
  return victims.size === 2;
}

// IP con el que se filtra: el más bajo del dúo que mató o el del caído, el que sea mayor. Si nadie
// trae IP, o si es la muerte de un rastreado, sale siempre.
const ALWAYS = 9999;
function rowIp(e, duo, death, tracked) {
  if (death && tracked.has(e.Victim.Id)) return ALWAYS;
  const known = e.GroupMembers.map((m) => (e.Participants ?? []).find((p) => p.Id === m.Id) ?? m)
    .map((p) => p.AverageItemPower)
    .filter((ip) => ip > 0);
  const duoIp = !duo ? 0 : known.length ? Math.min(...known) : ALWAYS;
  const deathIp = !death ? 0 : e.Victim.AverageItemPower || ALWAYS;
  return Math.ceil(Math.max(duoIp, deathIp));
}

export function pick(events, seenPartners, tracked) {
  const deaths = events.filter(isDeath);
  const rows = [];
  for (const e of events) {
    const v = e.Victim.Id;
    const known = isDeath(e) ? seenPartners[v] : null;
    const death = isDeath(e) && (tracked.has(v) || (!lowIp(e.Victim) && (known || probableDuo(e, deaths))));
    const duo = isDuoKill(e);
    if (!duo && !death) continue;
    const data: Record<string, unknown> = slim(e);
    if (known) data.VictimMate = { ...known.mate, seenAt: known.at };
    const bag = (e.Victim.Inventory ?? []).filter((it) => it?.Type).map(slimItem);
    if (bag.length) data.hasInventory = true;
    rows.push({ event_id: e.EventId, at: e.TimeStamp, ip: rowIp(e, duo, death, tracked), data, inventory: bag.length ? bag : null });
  }
  return rows;
}

// Peleas con más gente: en grupo de 3 o más, o en dúo con gente ajena. Misma regla que crowdOf() en src/lib/radar.js.
export function crowdRows(events) {
  const rows = [];
  for (const e of events) {
    const size = e.groupMemberCount ?? 1;
    if (size < 2) continue;
    const ids = new Set([e.Killer.Id, ...(e.GroupMembers ?? []).map((m) => m.Id)]);
    const outsiders = (e.Participants ?? []).filter((p) => !ids.has(p.Id)).length;
    if (size === 2 && !outsiders) continue;
    const all = [...(e.Participants ?? []), e.Killer, ...(e.GroupMembers ?? [])];
    for (const player_id of ids) {
      // El arma, sin tier: con ella se sabe si el dúo sigue con la build con la que se le detectó.
      const type = all.find((p) => p.Id === player_id && p.Equipment?.MainHand?.Type)?.Equipment.MainHand.Type;
      const weapon = type ? type.replace(/^T\d_/, '').split('@')[0] : null;
      rows.push({ player_id, event_id: e.EventId, at: e.TimeStamp, size, outsiders, weapon });
    }
    // A quien mató un grupo de 3 o más tampoco estaba en Duo Mists.
    if (size > 2) rows.push({ player_id: e.Victim.Id, event_id: e.EventId, at: e.TimeStamp, size, outsiders, weapon: null });
  }
  return rows;
}

// Jugadores de cada batalla, con los segundos de la última vez que salió cada uno, y su grupo más grande.
export function battleRows(events) {
  const out = new Map();
  for (const e of events) {
    if (!e.BattleId) continue;
    const b = out.get(e.BattleId) ?? { battle_id: e.BattleId, at: e.TimeStamp, players: {}, party: 1 };
    if (e.TimeStamp > b.at) b.at = e.TimeStamp;
    b.party = Math.max(b.party, e.groupMemberCount ?? 1);
    const at = Math.floor(time(e) / 1000);
    for (const p of [e.Killer, e.Victim, ...(e.Participants ?? []), ...(e.GroupMembers ?? [])]) b.players[p.Id] = Math.max(b.players[p.Id] ?? 0, at);
    out.set(e.BattleId, b);
  }
  return [...out.values()];
}

// Quiénes iban en un grupo de 3 o más, y cuándo se les vio así por última vez.
export function partyRows(events) {
  const out = new Map();
  for (const e of events) {
    if (!(e.groupMemberCount > 2)) continue;
    for (const { Id } of [e.Killer, ...(e.GroupMembers ?? [])]) {
      if (!(out.get(Id)?.at >= e.TimeStamp)) out.set(Id, { player_id: Id, at: e.TimeStamp, size: e.groupMemberCount });
    }
  }
  return [...out.values()];
}

// ---- Red ----

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(i, deadline, limit = PAGE) {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch(`${API}/events?limit=${limit}&offset=${i * STEP}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) return await res.json();
      status = res.status;
      await res.body?.cancel();
    } catch {
      // Se reintenta igual que un error del servidor.
    }
    if (attempt >= 3 || Date.now() > deadline) throw new Error(`Albion respondió ${status || 'sin conexión'} en la página ${i}`);
    await sleep([1500, 4000, 8000][attempt]);
  }
}

// De la más nueva hacia atrás hasta llegar a lo ya leído. Si una página falla, se guarda lo que haya.
// Albion a veces responde una página de hace un minuto junto a otra recién hecha, y las kills de en medio no salen en
// ninguna: se nota porque dejan de encimarse. Esa página se pide otra vez, con otro límite para que no sea la misma copia.
export async function readFeed(lastId, deadline, getPage = fetchPage) {
  let prev = null; // la página anterior
  const events = new Map();
  let failed = null;
  let caughtUp = false;
  let gap = false;
  for (let start = 0; start < MAX_PAGES && !caughtUp && !failed && Date.now() < deadline; ) {
    const n = Math.min(start === 0 ? MIN_PAGES : 3, MAX_PAGES - start);
    const pages = await Promise.allSettled(Array.from({ length: n }, (_, k) => getPage(start + k, deadline)));
    for (const [k, p] of pages.entries()) {
      if (p.status === 'rejected') {
        failed = p.reason;
        prev = null;
        continue;
      }
      const add = (list) => list.forEach((e) => e?.EventId && events.set(e.EventId, e));
      const linked = (list) => !prev?.length || !list.length || list.some((e) => prev.some((x) => x.EventId === e.EventId));
      let list = p.value;
      add(list);
      for (let t = 1; t <= 2 && !linked(list) && Date.now() < deadline; t++) {
        const again = await getPage(start + k, deadline, PAGE - t).catch(() => null);
        if (again) add((list = again));
      }
      gap ||= !linked(list);
      prev = list;
    }
    caughtUp = [...events.keys()].some((id) => id <= lastId);
    start += n;
  }
  if (!events.size) throw failed ?? new Error('Albion no devolvió kills');
  return { events: [...events.values()], complete: !failed && !gap };
}

function dbKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  return Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'))[0] as string;
}

async function rpc(name, args) {
  const key = dbKey();
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // las llaves sb_secret_ solo van en apikey
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${name}: ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

Deno.serve(async () => {
  const p_server = SERVER;
  const started = Date.now();
  try {
    const lastId = await rpc('collector_claim', { p_server });
    if (lastId === null) return Response.json({ skipped: true });

    const { events, complete } = await readFeed(lastId, started + TIME_LIMIT);
    const partners = partnersIn(events);
    const victims = [...new Set(events.filter(isDeath).map((e) => e.Victim.Id))];
    const { partners: known, tracked } = await rpc('collector_lookup', { p_server, p_players: victims });
    // Lo visto en esta misma lectura cuenta si es más nuevo que lo guardado.
    for (const [id, p] of partners) if (!known[id] || known[id].at < p.at) known[id] = p;

    // Si falta la migración radar_crowd o radar_battles, el resto del radar sigue funcionando.
    await rpc('collector_crowd', { p_server, p_rows: crowdRows(events) }).catch((e) => console.error(e));
    await rpc('collector_battles', { p_server, p_rows: battleRows(events), p_parties: partyRows(events) }).catch((e) => console.error(e));

    const rows = pick(events, known, new Set(tracked));
    const saved = await rpc('collector_save', {
      p_server,
      p_events: rows,
      p_partners: [...partners.values()],
      p_newest: events.reduce((m, e) => (e.TimeStamp > m ? e.TimeStamp : m), ''),
      // Si faltó una página no se avanza la marca: la próxima lectura vuelve a buscar el hueco.
      p_last_event: complete ? events.reduce((m, e) => Math.max(m, e.EventId), 0) : 0,
    });
    return Response.json({ read: events.length, matched: rows.length, saved, ms: Date.now() - started });
  } catch (e) {
    console.error(e);
    await rpc('collector_fail', { p_server, p_error: String(e?.message ?? e) }).catch(() => {});
    return Response.json({ error: 'No se pudo leer la API de Albion' }, { status: 502 });
  }
});
