import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/supabase';
import { addTracked, eventTime, fetchFeed, fetchTracked, lastServer, rememberServer, useMyCharacter } from '@/lib/killboard';
import {
  EVIDENCE_WINDOW,
  MAX_KILLER_GROUP,
  CLEAN_KILLS,
  assessDuo,
  battlesOf,
  newBattles,
  buildFallen,
  crowdOf,
  duoFromEvent,
  exitReason,
  fameOk,
  bestGear,
  fetchWeaponNames,
  isCleanDeath,
  isReduced,
  matchesFallen,
  matchesFilters,
  pairKey,
  saveScouted,
} from '@/lib/radar';
import { HISTORY_HOURS, fetchRadarCrowd, fetchRadarFeed } from '@/lib/radarFeed';
import { loadRadarCache, saveRadarCache } from '@/lib/radarCache';

const POLL_MS = 30 * 1000;
// Se piden también kills de menos IP que el del filtro: en Hellgate sale rebajado, y así se sabe quién se fue para allá.
const HELLGATE_IP = 1200;
const BACKFILL_PAGES = 12; // ~600 kills; pedir más hace que la API frene (429)
const CATCHUP_PAGES = 6;
const MAX_DUOS = 1500;
const MAX_SIGHTINGS = 20;
const MAX_DEATHS = 4000;
const MAX_FIGHTS = 12; // peleas con gente que se recuerdan de cada jugador
const FALLEN_WINDOW = 60 * 60e3; // como mínimo; con más historial, los caídos cubren lo mismo que los dúos
const NEW_MS = 30 * 1000; // cuánto queda iluminado lo recién llegado, desde que se ve en pantalla
const DEAD_MS = 30 * 1000; // con "Ocultar muertos", cuánto sigue a la vista quien acaba de caer
const PENDING_MS = 5 * 60e3; // cuánto espera un dúo nuevo a que abras su pestaña antes de dejar de ser novedad
const CACHE_MS = 60 * 1000; // cada cuánto se guarda la copia local
const CATCHUP_MS = 4 * 60e3; // con una copia más nueva que esto basta pedir lo que falta

const FILTER_KEY = 'albion-radar-filters-v4';
// Versiones anteriores y los valores iniciales que cambiaron desde entonces.
const OLD_FILTERS = [
  ['albion-radar-filters-v3', { deathGear: 9 }],
  ['albion-radar-filters-v2', { deathGear: 9, maxAge: 30 }],
];
const AUTOSAVE_KEY = 'albion-radar-autosave';
export const DEFAULT_FILTERS = {
  preset: 'all',
  weapon1: '',
  weapon2: '',
  minIp: 1300, // en Hellgate 2v2 el IP sale rebajado: así se quedan fuera
  minGear: 0,
  maxAge: 120, // minutos desde su última kill; 0 = todo lo guardado
  hideLowFame: true,
  hideOpen: true, // pelean en grupos de 3 o más, en batallas grandes o casi siempre con más gente: no están en Duo Mists
  onlyConfirmed: false, // exige varias kills limpias
  hideCapped: true, // IP muy bajo para el equipo que llevan: Profundidades o Hellgate
  hideDead: false, // quita de la lista a los dúos con una muerte después de su última kill
  deathPreset: 'tagged',
  deathGear: 8, // para los caídos y para los que se fueron
  soundDuo: false,
  soundKind: 'healer', // qué dúos nuevos suenan y se iluminan: 'all', 'healer' u 'oneshot'
  soundDeath: false,
};
const loadFilters = () => {
  try {
    const saved = localStorage.getItem(FILTER_KEY);
    if (saved) return { ...DEFAULT_FILTERS, ...JSON.parse(saved) };
    // Se conservan los filtros de antes, menos los que seguían en un valor inicial que ya cambió.
    const [key, changed] = OLD_FILTERS.find(([k]) => localStorage.getItem(k)) ?? [];
    const old = key ? JSON.parse(localStorage.getItem(key)) : {};
    for (const k in changed) if (old[k] === changed[k]) delete old[k];
    return { ...DEFAULT_FILTERS, ...old };
  } catch {
    return DEFAULT_FILTERS;
  }
};

// Avisos cortos: agudo y subiendo = dúo nuevo; grave y bajando = cayó un dúo.
let audio = null;
export function beep(kind) {
  try {
    audio ??= new AudioContext();
    audio.resume();
    (kind === 'duo' ? [660, 880] : [440, 262]).forEach((freq, i) => {
      const at = audio.currentTime + i * 0.16;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.15);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + 0.16);
    });
  } catch {
    // Sin audio disponible: no pasa nada.
  }
}

// Cuánto se muestra según el filtro de tiempo.
const windowMs = (maxAge) => Math.max(FALLEN_WINDOW, (maxAge || HISTORY_HOURS * 60) * 60e3);
// Y cuánto se pide: un dúo visto hace más de una hora puede seguir activo, peleando con metiches.
const feedMs = (maxAge) => Math.max(EVIDENCE_WINDOW, windowMs(maxAge));

// ¿Cuenta esta kill según los filtros de fama y de IP rebajado?
const validSighting = (s, f) => (s.fameOk || !f.hideLowFame) && !(s.capped && f.hideCapped);

// Vista del dúo: su última kill válida y cuántas lleva.
function viewDuo(d, f, crowd, lastDeath) {
  const valid = d.sightings.filter((s) => validSighting(s, f));
  if (!valid.length) return null;
  // Si a veces matan con equipo que no llega al IP mínimo, cuentan solo las que sí.
  const enoughIp = valid.filter((s) => !s.members.some((m) => m.AverageItemPower > 0 && m.AverageItemPower < (Number(f.minIp) || 0)));
  const ok = enoughIp.length ? enoughIp : valid;
  // De quien no pegó, la API solo da el arma: se completa con otra kill del dúo donde sí pegara.
  const members = ok[0].members.map((m) => {
    if (m.AverageItemPower > 0) return m;
    return d.sightings.flatMap((s) => s.members).find((x) => x.Id === m.Id && x.AverageItemPower > 0) ?? m;
  });
  const { openWorld, lastFight, exit } = assessDuo(members, ok, crowd);
  // Lo último que se supo fue una kill o una muerte con el IP rebajado: están en Hellgate o Profundidades.
  const reduced = [...d.sightings.filter((s) => s.capped), ...members.map((m) => lastDeath.get(m.Id)).filter((x) => x && isReduced(x.event))];
  const cappedAt = f.hideCapped ? Math.max(0, ...reduced.map((x) => x.time)) : 0;
  const capped = cappedAt > ok[0].time && { time: cappedAt };
  // Una pelea con metiches y las mismas armas también dice que siguen activos.
  const crowdFight = lastFight?.time > ok[0].time ? lastFight : null;
  return { ...ok[0], time: crowdFight?.time ?? ok[0].time, crowdFight, members, kills: ok.length, eventIds: ok.map((s) => s.event.EventId), openWorld, exit: capped ? { time: capped.time, capped: true } : exit, confirmed: ok.length >= CLEAN_KILLS };
}

// source: 'collector' (Supabase) o 'direct' (la API de Albion desde este navegador).
const EMPTY_STATS = { events: 0, lastPoll: null, newest: null, error: '', source: null };

const RadarContext = createContext(null);

// Datos del radar. Empieza a escuchar la primera vez que se abre su página y sigue aunque pases a otra sección de la app.
export function useRadar() {
  const ctx = useContext(RadarContext);
  const { start } = ctx;
  useEffect(() => start(), [start]);
  return ctx;
}
export const useTrackedSet = () => useContext(RadarContext);

export function RadarProvider({ children }) {
  const { user } = useAuth();
  const [started, setStarted] = useState(false);
  const [server, setServerState] = useState(lastServer);
  const [filters, setFilters] = useState(loadFilters);
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem(AUTOSAVE_KEY) !== '0');
  const [paused, setPaused] = useState(false);
  const [duos, setDuos] = useState(() => new Map());
  const [deaths, setDeaths] = useState([]);
  const [partners, setPartners] = useState(() => new Map()); // id -> { mate, time }
  const [crowd, setCrowd] = useState(() => new Map()); // id -> peleas con más gente
  const [stats, setStats] = useState(EMPTY_STATS);
  const [firstLoad, setFirstLoad] = useState(true); // hasta que responde la primera consulta, aunque haya copia local
  const [widening, setWidening] = useState(false); // un filtro pidió más historial y viene en camino
  const [names, setNames] = useState({});
  const [tracked, setTracked] = useState(() => new Set());
  const [savedCount, setSavedCount] = useState(0);
  const [now, setNow] = useState(Date.now());

  const seen = useRef(new Set());
  const live = useRef(new Map()); // EventId -> cuándo llegó (solo lo que llega después de la carga inicial)
  const battles = useRef(newBattles()); // batallas y grupos vistos, cuando se lee Albion directo
  const beeped = useRef(new Set());
  const shown = useRef(new Map()); // dúo nuevo -> cuándo se vio en pantalla por primera vez
  const run = useRef(0); // cambia con el servidor, para descartar respuestas viejas
  const busy = useRef(false);
  const loaded = useRef(null); // lo ya pedido al recolector: { from, minIp, seq, at }
  const savedAt = useRef(0);
  const latest = useRef({ duos, crowd });
  latest.current = { duos, crowd };
  const { character } = useMyCharacter();
  const myId = character?.server === server ? character.id : null; // tu personaje, si es de este servidor
  const opts = useRef({});
  opts.current = { filters, autoSave: autoSave && !!user, names, server, myId };

  const start = useCallback(() => setStarted(true), []);
  const setServer = useCallback((s) => {
    rememberServer(s);
    setServerState(s);
  }, []);
  const patchFilters = useCallback((patch) => setFilters((f) => ({ ...f, ...patch })), []);

  useEffect(() => {
    fetchWeaponNames().then(setNames).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return setTracked(new Set());
    const load = () =>
      fetchTracked()
        .then((rows) => setTracked(new Set(rows.map((t) => `${t.server}/${t.player_id}`))))
        .catch(() => {});
    load();
    window.addEventListener('tracked-changed', load);
    return () => window.removeEventListener('tracked-changed', load);
  }, [user]);

  useEffect(() => localStorage.setItem(FILTER_KEY, JSON.stringify(filters)), [filters]);
  useEffect(() => localStorage.setItem(AUTOSAVE_KEY, autoSave ? '1' : '0'), [autoSave]);

  const addCrowd = useCallback((more) => {
    if (!more.size) return;
    const next = new Map(latest.current.crowd);
    for (const [id, fights] of more) {
      const all = new Map([...(next.get(id) ?? []), ...fights].map((f) => [f.id, f]));
      next.set(id, [...all.values()].sort((a, b) => b.time - a.time).slice(0, MAX_FIGHTS));
    }
    latest.current = { ...latest.current, crowd: next };
    setCrowd(next);
  }, []);

  // Mete los eventos nuevos: kills de dúos, muertes y parejas vistas.
  const ingest = useCallback(async (events, initial) => {
    const fresh = [];
    for (const e of events) {
      if (!e || seen.current.has(e.EventId)) continue;
      seen.current.add(e.EventId);
      fresh.push(e);
    }
    if (!fresh.length) return;
    if (seen.current.size > 20000) seen.current = new Set([...seen.current].slice(-5000));
    if (!initial) {
      fresh.forEach((e) => live.current.set(e.EventId, Date.now()));
      setTimeout(() => setNow(Date.now()), Math.max(NEW_MS, DEAD_MS) + 100); // quita a los muertos y apaga el brillo a tiempo, sin esperar a la siguiente consulta
    }

    const fights = new Map();
    for (const [id, fight] of [...fresh.flatMap(crowdOf), ...battlesOf(fresh, battles.current)]) fights.set(id, [...(fights.get(id) ?? []), fight]);
    addCrowd(fights);

    const sightings = fresh.map(duoFromEvent).filter(Boolean);
    if (sightings.length) {
      setDuos((prev) => {
        const next = new Map(prev);
        for (const s of sightings) {
          const list = [s, ...(next.get(s.key)?.sightings ?? [])].sort((a, b) => b.time - a.time).slice(0, MAX_SIGHTINGS);
          next.set(s.key, { key: s.key, time: list[0].time, sightings: list });
        }
        if (next.size <= MAX_DUOS) return next;
        return new Map([...next.values()].sort((a, b) => b.time - a.time).slice(0, MAX_DUOS).map((d) => [d.key, d]));
      });
    }

    // Para saber de quién era pareja una víctima sirve cualquier kill en grupo de 2, aunque participara alguien más.
    const pairs = fresh.filter((e) => e.groupMemberCount === 2 && e.GroupMembers?.length === 2);
    if (pairs.length) {
      setPartners((prev) => {
        const next = new Map(prev);
        for (const e of pairs) {
          const time = eventTime(e);
          const parts = new Map((e.Participants ?? []).map((p) => [p.Id, p]));
          const [a, b] = e.GroupMembers.map((m) => ({ ...m, ...(parts.get(m.Id) ?? {}) }));
          for (const [me, mate] of [[a, b], [b, a]]) if (!(next.get(me.Id)?.time > time)) next.set(me.Id, { mate, time });
        }
        return next;
      });
    }
    // El recolector ya sabe con quién jugaba la víctima, aunque esa kill no se haya descargado aquí.
    const mates = fresh.filter((e) => e.VictimMate);
    if (mates.length) {
      setPartners((prev) => {
        const next = new Map(prev);
        for (const e of mates) {
          const time = new Date(e.VictimMate.seenAt).getTime();
          if (!(next.get(e.Victim.Id)?.time > time)) next.set(e.Victim.Id, { mate: e.VictimMate, time });
        }
        return next;
      });
    }

    // Muertes con fama 0 (zonas no letales) o contra grupos grandes (ZvZ) no interesan.
    const fell = fresh
      .filter((e) => (e.groupMemberCount ?? 1) <= MAX_KILLER_GROUP && fameOk(e))
      .map((e) => ({ event: e, time: eventTime(e) }));
    if (fell.length) {
      setDeaths((prev) => {
        const min = Date.now() - FALLEN_WINDOW - windowMs(opts.current.filters.maxAge);
        return [...prev, ...fell].filter((d) => d.time > min).sort((a, b) => b.time - a.time).slice(0, MAX_DEATHS);
      });
    }

    const newest = Math.max(...fresh.map(eventTime));
    setStats((s) => ({ ...s, events: s.events + fresh.length, newest: Math.max(s.newest ?? 0, newest) }));

    const { filters: f, autoSave: save, names: n, server: srv, myId: me } = opts.current;
    const passes = (s) => {
      const known = latest.current.duos.get(s.key)?.sightings ?? [];
      const clean = new Map([...known, ...sightings.filter((x) => x.key === s.key)].filter((x) => validSighting(x, f)).map((x) => [x.event.EventId, x]));
      if (f.onlyConfirmed && clean.size < CLEAN_KILLS) return false;
      return !(f.hideOpen && assessDuo(s.members, [...clean.values()], latest.current.crowd).openWorld);
    };
    const toSave = save
      ? sightings.filter((s) => s.tags.length && !s.members.some((m) => m.Id === me) && validSighting(s, f) && matchesFilters(s, f, n) && passes(s)).sort((a, b) => a.time - b.time)
      : [];
    if (toSave.length) {
      try {
        await saveScouted(srv, toSave);
        setSavedCount((c) => c + toSave.length);
      } catch (e) {
        setStats((s) => ({ ...s, error: `No se pudieron guardar en pre-rastreados: ${errorText(e)}` }));
      }
    }
  }, [addCrowd]);

  const poll = useCallback(
    // initial: lo que llegue no cuenta como nuevo. catchUp: ya hay una copia reciente, solo falta lo último.
    async (initial, catchUp = false) => {
      if (busy.current && !initial) return;
      const id = run.current;
      const srv = opts.current.server;
      const current = () => run.current === id;
      busy.current = true;
      try {
        // Primero el recolector: se pide todo si falta historial o si el filtro de IP bajó; si no, solo lo nuevo.
        const { maxAge, minIp } = opts.current.filters;
        const from = Date.now() - feedMs(maxAge);
        const ip = Math.min(Number(minIp) || 0, HELLGATE_IP);
        const prev = loaded.current;
        const full = !prev || from < prev.from - 60e3 || ip < prev.minIp || prev.at < from; // lo último: hubo una pausa larga y quedaría un hueco
        const feed = await fetchRadarFeed(srv, { from, minIp: ip, after: full ? 0 : prev.seq }).catch(() => null);
        if (!current()) return;
        if (feed) {
          // Antes de mostrarlos: si están en mundo abierto no deben ni sonar. Se pide también de los que ya están en la lista.
          const known = [...latest.current.duos.values()].sort((a, b) => b.time - a.time).flatMap((d) => d.sightings[0].members);
          const news = feed.events.flatMap((e) => [...(e.groupMemberCount === 2 ? e.GroupMembers : []), e.Victim, e.VictimMate]);
          const ids = [...new Set([...news, ...known].filter(Boolean).map((p) => p.Id))];
          const fights = await fetchRadarCrowd(srv, ids).catch(() => new Map());
          if (!current()) return;
          addCrowd(fights);
          loaded.current = { ...(full ? { from, minIp: ip } : prev), seq: feed.seq, at: Date.now() };
          await ingest(feed.events, full || initial);
          if (current())
            setStats((s) => ({
              ...s,
              source: 'collector',
              lastPoll: feed.readAt,
              newest: Math.max(s.newest ?? 0, feed.newest ?? 0) || null,
              error: s.error.startsWith('No se pudieron') ? s.error : '',
            }));
          return;
        }
        loaded.current = null; // cuando vuelva el recolector se pide todo otra vez
        if (initial && !catchUp) {
          // Cada página se pinta en cuanto llega, empezando por la más reciente.
          let failed = null;
          let ok = 0;
          await Promise.all(
            Array.from({ length: BACKFILL_PAGES }, async (_, i) => {
              try {
                const page = await fetchFeed(srv, i * 51);
                if (!current()) return;
                ok++;
                await ingest(page ?? [], true);
              } catch (e) {
                failed = e;
              }
            }),
          );
          if (!ok && failed) throw failed;
        } else {
          let events = (await fetchFeed(srv, 0)) ?? [];
          // Si entre una consulta y otra hubo más de 51 kills, se piden las páginas siguientes.
          for (let p = 1; p <= CATCHUP_PAGES && events.length && !events.some((e) => seen.current.has(e.EventId)); p++) {
            const more = (await fetchFeed(srv, p * 51)) ?? [];
            if (!more.length) break;
            events = events.concat(more);
          }
          if (!current()) return;
          await ingest(events, initial);
        }
        if (current())
          setStats((s) => ({ ...s, source: 'direct', lastPoll: Date.now(), error: s.error.startsWith('No se pudieron') ? s.error : '' }));
      } catch (e) {
        if (current()) setStats((s) => ({ ...s, error: e.message }));
      } finally {
        if (current()) {
          busy.current = false;
          setFirstLoad(false);
        }
        setNow(Date.now());
      }
    },
    [ingest, addCrowd],
  );

  // Al empezar y al cambiar de servidor se parte de la copia local, si hay, y luego se pide lo que falta.
  useEffect(() => {
    if (!started) return;
    run.current++;
    setFirstLoad(true);
    seen.current = new Set();
    live.current = new Map();
    shown.current = new Map();
    battles.current = newBattles();
    setDuos(new Map());
    setDeaths([]);
    setPartners(new Map());
    latest.current = { duos: new Map(), crowd: new Map() };
    setCrowd(new Map());
    loaded.current = null;
    setStats(EMPTY_STATS);
    savedAt.current = Date.now();
    const id = run.current;
    loadRadarCache(server).then((c) => {
      if (run.current !== id) return;
      if (c) {
        seen.current = c.seen;
        loaded.current = c.loaded;
        setDuos(c.duos);
        setDeaths(c.deaths);
        setPartners(c.partners);
        latest.current = { duos: c.duos, crowd: c.crowd };
        setCrowd(c.crowd);
        setStats({ ...c.stats, error: '' });
        setNow(Date.now());
      }
      poll(true, !!c && Date.now() - c.stats.lastPoll < CATCHUP_MS);
    });
    return () => {
      run.current++;
    };
  }, [started, server, poll]);

  // Copia local: la primera en cuanto termina la carga, luego como mucho una por minuto y al salir de la pestaña.
  const snapshot = useRef(null);
  snapshot.current = stats.lastPoll && { duos, deaths, partners, crowd, stats };
  const saveCache = useCallback(() => {
    if (!snapshot.current) return;
    savedAt.current = Date.now();
    saveRadarCache(opts.current.server, { ...snapshot.current, seen: seen.current, loaded: loaded.current });
  }, []);
  const hadPoll = useRef(false);
  useEffect(() => {
    const first = !!stats.lastPoll && !hadPoll.current;
    hadPoll.current = !!stats.lastPoll;
    if (first || Date.now() - savedAt.current > CACHE_MS) saveCache();
  }, [stats, saveCache]);
  useEffect(() => {
    const onHide = () => document.hidden && saveCache();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [saveCache]);

  // Sigue aunque la pestaña quede tapada por el juego: si no, los avisos con sonido no servirían.
  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => (paused ? setNow(Date.now()) : poll(false)), POLL_MS);
    return () => clearInterval(id);
  }, [started, paused, poll]);

  // Al pedir más historial o bajar el IP mínimo hay que traer lo que falta, sin esperar al siguiente turno.
  useEffect(() => {
    const l = loaded.current;
    if (!started || !l) return;
    if (Date.now() - feedMs(filters.maxAge) >= l.from - 60e3 && Math.min(Number(filters.minIp) || 0, HELLGATE_IP) >= l.minIp) return;
    let alive = true;
    let id = null;
    const go = async () => {
      // Si hay otra consulta en curso se espera a que acabe: esa todavía no trae lo que falta.
      if (busy.current) return void (id = setTimeout(go, 300));
      await poll(false);
      if (alive) setWidening(false);
    };
    setWidening(true);
    id = setTimeout(go, 600);
    return () => {
      alive = false;
      clearTimeout(id);
      setWidening(false);
    };
  }, [started, filters.maxAge, filters.minIp, poll]);

  const isFresh = useCallback((eventId) => now - (live.current.get(eventId) ?? 0) < NEW_MS, [now]);

  // Última muerte de cada jugador, para marcar en la lista a los dúos que ya cayeron.
  const lastDeath = useMemo(() => {
    const m = new Map();
    for (const d of deaths) if (!m.has(d.event.Victim.Id)) m.set(d.event.Victim.Id, d);
    return m;
  }, [deaths]);

  const everyDuo = useMemo(
    () => [...duos.values()].map((d) => viewDuo(d, { hideLowFame: filters.hideLowFame, hideCapped: filters.hideCapped, minIp: filters.minIp }, crowd, lastDeath)).filter(Boolean),
    [duos, filters.hideLowFame, filters.hideCapped, filters.minIp, crowd, lastDeath],
  );
  const allViews = useMemo(() => {
    const min = filters.maxAge ? now - filters.maxAge * 60e3 : 0;
    return everyDuo.filter((d) => d.time >= min);
  }, [everyDuo, filters.maxAge, now]);
  const views = useMemo(
    () => allViews.filter((d) => !(filters.hideOpen && d.openWorld) && !d.exit?.capped && !(filters.onlyConfirmed && !d.confirmed)),
    [allViews, filters.hideOpen, filters.onlyConfirmed],
  );
  const openCount = useMemo(() => allViews.filter((d) => d.openWorld && matchesFilters(d, filters, names)).length, [allViews, filters, names]);

  // Todos los que pasan los filtros, sin contar la pestaña: los avisos no dependen de cuál esté abierta.
  const everyTab = useMemo(
    () =>
      views
        .filter((d) => matchesFilters(d, { ...filters, preset: 'all' }, names))
        .sort((a, b) => b.time - a.time)
        .map((d) => {
          const deaths = d.members.map((m) => lastDeath.get(m.Id)).filter((x) => x && x.time > d.time);
          // Nuevo = todas sus kills llegaron en vivo, ninguna estaba ya en la carga inicial.
          const arrivals = d.eventIds.map((id) => live.current.get(id));
          const mine = !!myId && d.members.some((m) => m.Id === myId); // tu propio dúo no es novedad
          const isNew = !mine && !deaths.length && arrivals.every(Boolean) && (filters.soundKind === 'all' || d.tags.includes(filters.soundKind));
          // Con "Solo confirmados" es novedad cuando llega la kill que lo confirma.
          const at = isNew && [...arrivals].sort((a, b) => a - b)[filters.onlyConfirmed ? CLEAN_KILLS - 1 : 0];
          // La muerte que llega en vivo se alcanza a ver antes de quitarlo; las que ya estaban al cargar, no.
          const diedAt = Math.max(0, ...deaths.map((x) => live.current.get(x.event.EventId) ?? 0));
          const leavesAt = filters.hideDead && deaths.length ? diedAt + DEAD_MS : null;
          return { ...d, deaths, mine, newAt: at || null, leavesAt };
        })
        .filter((d) => d.leavesAt == null || d.leavesAt > now)
        // Los que se están yendo van arriba, para que se vea quién murió.
        .sort((a, b) => (b.leavesAt ?? 0) - (a.leavesAt ?? 0)),
    [views, filters, names, lastDeath, myId, now],
  );
  const list = useMemo(() => everyTab.filter((d) => matchesFilters(d, filters, names)), [everyTab, filters, names]);
  // Cada pestaña cuenta lo que mostraría con el resto de filtros aplicados.
  const counts = useMemo(() => {
    const n = (preset) => everyTab.filter((d) => matchesFilters(d, { ...filters, preset }, names)).length;
    return { all: n('all'), healer: n('healer'), oneshot: n('oneshot') };
  }, [everyTab, filters, names]);

  // Los que estaban en el radar y se fueron a otro contenido. Usan los mismos filtros que los caídos.
  const gone = useMemo(
    () =>
      everyDuo
        .filter((d) => d.exit && (d.exit.capped || filters.hideOpen) && now - d.exit.time < windowMs(filters.maxAge) && !d.members.some((m) => m.Id === myId))
        .map((d) => {
          const deaths = d.members.map((m) => lastDeath.get(m.Id)).filter((x) => x && x.time >= d.exit.time);
          return { ...d, deaths, reason: exitReason(d.exit, deaths), gear: bestGear(d.members), tracked: d.members.some((m) => tracked.has(`${server}/${m.Id}`)) };
        })
        .filter((d) => matchesFallen(d, filters))
        .sort((a, b) => b.exit.time - a.exit.time),
    [everyDuo, filters, lastDeath, myId, now, server, tracked],
  );

  const allFallen = useMemo(
    () => buildFallen(deaths, partners, (id) => tracked.has(`${server}/${id}`)),
    [deaths, partners, tracked, server],
  );
  const fallen = useMemo(
    () => allFallen.filter((g) => {
      if (!filters.hideOpen || g.tracked || g.members.length < 2) return true;
      if ([...g.fallen.values()].some((d) => isCleanDeath(d, crowd))) return true;
      const key = pairKey(g.members[0].Id, g.members[1].Id);
      if (gone.some((d) => d.key === key)) return true;
      const seenClean = duos.get(key)?.sightings ?? [];
      return !assessDuo(g.members, seenClean.filter((s) => validSighting(s, filters)), crowd).openWorld;
    }).filter((g) => now - g.time < windowMs(filters.maxAge) && matchesFallen(g, filters)),
    [allFallen, filters, duos, crowd, gone, now],
  );

  // Avisos con sonido, una vez por evento y solo de lo que llega en vivo.
  useEffect(() => {
    // Lo que aparece por cambiar un filtro, pero llegó hace rato, no suena.
    const ring = (kind, on, items) => {
      const news = items.filter(([id]) => !beeped.current.has(`${kind}${id}`));
      news.forEach(([id]) => beeped.current.add(`${kind}${id}`));
      if (on && news.some(([, at]) => Date.now() - at < NEW_MS)) beep(kind);
    };
    // Una vez por dúo, no por cada kill que hace.
    ring('duo', filters.soundDuo, everyTab.filter((d) => d.newAt).map((d) => [d.key, d.newAt]));
    const deathIds = fallen.flatMap((g) => [...g.fallen.values()].map((d) => d.event.EventId));
    ring('death', filters.soundDeath, deathIds.filter((id) => live.current.has(id)).map((id) => [id, live.current.get(id)]));
  }, [everyTab, fallen, filters.soundDuo, filters.soundDeath]);

  // Brilla NEW_MS desde que se ve en pantalla. Si llegó con otra pestaña u otra sección abierta, espera a que vuelvas.
  const isNewDuo = useCallback(
    (duo) => {
      if (!duo.newAt) return false;
      const at = shown.current.get(duo.key);
      return at != null ? now - at < NEW_MS : now - duo.newAt < PENDING_MS;
    },
    [now],
  );
  const markShown = useCallback((duos) => {
    const news = duos.filter((d) => d.newAt && !shown.current.has(d.key));
    if (!news.length) return;
    news.forEach((d) => shown.current.set(d.key, Date.now()));
    setNow(Date.now());
    setTimeout(() => setNow(Date.now()), NEW_MS + 100);
  }, []);
  // Al abrir su perfil deja de brillar.
  const dismissNew = useCallback((duo) => {
    if (!duo.newAt) return;
    shown.current.set(duo.key, 0);
    setNow(Date.now());
  }, []);
  // Nuevos que esperan en cada pestaña.
  const waiting = { healer: 0, oneshot: 0, all: 0 };
  for (const d of everyTab) {
    if (!isNewDuo(d) || shown.current.has(d.key)) continue;
    for (const tag of d.tags.length ? d.tags : ['all']) if (tag in waiting) waiting[tag]++;
  }

  const isTracked = useCallback((srv, id) => tracked.has(`${srv}/${id}`), [tracked]);
  const trackPlayers = useCallback(
    async (srv, members) => {
      try {
        for (const m of members) if (!tracked.has(`${srv}/${m.Id}`)) await addTracked(srv, m);
        toast.success(`Rastreando a ${members.map((m) => m.Name).join(' y ')}`);
      } catch (e) {
        toast.error(errorText(e));
      } finally {
        window.dispatchEvent(new Event('tracked-changed'));
      }
    },
    [tracked],
  );
  const saveDuo = useCallback(
    async (duo) => {
      try {
        await saveScouted(server, [duo]);
        toast.success('Guardado en pre-rastreados');
      } catch (e) {
        toast.error(errorText(e));
      }
    },
    [server],
  );

  const value = {
    start, server, setServer, filters, patchFilters, autoSave, setAutoSave, paused, setPaused, names, stats, loading: firstLoad || widening, savedCount, now, myId,
    list, counts, openCount, fallen, gone, isFresh, isNewDuo, markShown, dismissNew, waiting, isTracked, trackPlayers, saveDuo,
  };
  return <RadarContext.Provider value={value}>{children}</RadarContext.Provider>;
}
