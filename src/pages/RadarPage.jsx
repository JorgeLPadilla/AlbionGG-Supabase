import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Bookmark, Check, Maximize2, Pause, Play, Plus, Radar, Swords } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { GearSlot } from '@/components/killboard/EventItem';
import { EventRecap } from '@/components/killboard/EventRecap';
import { PRESETS, Segmented, TagBadges } from '@/components/killboard/DuoParts';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/supabase';
import {
  SERVERS,
  addTracked,
  fetchFeed,
  fetchTracked,
  formatFame,
  formatNumber,
  lastServer,
  playerPath,
  rememberServer,
  timeAgo,
} from '@/lib/killboard';
import { duoFromEvent, fetchWeaponNames, matchesFilters, saveScouted, weaponBase, weaponOf } from '@/lib/radar';
import { cn } from '@/lib/utils';

const POLL_MS = 30 * 1000;
const BACKFILL_PAGES = 10; // ~500 kills, unos 8 minutos de América
const CATCHUP_PAGES = 4;
const MAX_DUOS = 300;
const GEAR = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape'];
const FILTER_KEY = 'albion-radar-filters-v2';
const DEFAULT_MIN_IP = 1300; // en Hellgate 2v2 el IP sale rebajado: así se quedan fuera
const AUTOSAVE_KEY = 'albion-radar-autosave';

const DEFAULT_FILTERS = { preset: 'all', weapon1: '', weapon2: '', minIp: DEFAULT_MIN_IP, hideLowFame: true };
const MAX_SIGHTINGS = 20;

// Vista del dúo según el filtro de fama: su última kill válida y cuántas lleva.
function viewDuo(d, hideLowFame) {
  const ok = hideLowFame ? d.sightings.filter((s) => s.fameOk) : d.sightings;
  if (!ok.length) return null;
  return { ...ok[0], kills: ok.length, hidden: d.sightings.length - ok.length };
}
const loadFilters = () => {
  try {
    return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem(FILTER_KEY) ?? '{}') };
  } catch {
    return DEFAULT_FILTERS;
  }
};

export default function RadarPage() {
  const { user } = useAuth();
  const [server, setServer] = useState(lastServer);
  const [filters, setFilters] = useState(loadFilters);
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem(AUTOSAVE_KEY) !== '0');
  const [paused, setPaused] = useState(false);
  const [duos, setDuos] = useState(() => new Map());
  const [stats, setStats] = useState({ events: 0, lastPoll: null, error: '' });
  const [names, setNames] = useState({});
  const [tracked, setTracked] = useState(() => new Set());
  const [savedCount, setSavedCount] = useState(0);
  const [now, setNow] = useState(Date.now());

  const seen = useRef(new Set());
  const busy = useRef(false);
  const opts = useRef({});
  opts.current = { filters, autoSave: autoSave && !!user, names, server };

  useEffect(() => {
    fetchWeaponNames().then(setNames).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchTracked()
      .then((rows) => setTracked(new Set(rows.map((t) => `${t.server}/${t.player_id}`))))
      .catch(() => {});
  }, [user]);

  useEffect(() => localStorage.setItem(FILTER_KEY, JSON.stringify(filters)), [filters]);
  useEffect(() => localStorage.setItem(AUTOSAVE_KEY, autoSave ? '1' : '0'), [autoSave]);

  // Mete las kills nuevas: junta las de cada dúo y guarda en pre-rastreados las que pasan los filtros.
  const ingest = useCallback(async (events) => {
    const fresh = events.filter((e) => e && !seen.current.has(e.EventId));
    fresh.forEach((e) => seen.current.add(e.EventId));
    if (seen.current.size > 20000) seen.current = new Set([...seen.current].slice(-5000));
    const sightings = fresh.map(duoFromEvent).filter(Boolean).sort((a, b) => a.time - b.time);

    if (sightings.length) {
      setDuos((prev) => {
        const next = new Map(prev);
        for (const s of sightings) {
          const old = next.get(s.key);
          const list = [s, ...(old?.sightings ?? [])].sort((a, b) => b.time - a.time).slice(0, MAX_SIGHTINGS);
          next.set(s.key, { key: s.key, time: list[0].time, sightings: list });
        }
        if (next.size > MAX_DUOS) {
          const keep = [...next.values()].sort((a, b) => b.time - a.time).slice(0, MAX_DUOS);
          return new Map(keep.map((d) => [d.key, d]));
        }
        return next;
      });
    }

    const { filters: f, autoSave: save, names: n, server: srv } = opts.current;
    const toSave = save
      ? sightings.filter((s) => s.tags.length && (s.fameOk || !f.hideLowFame) && matchesFilters(s, f, n))
      : [];
    if (toSave.length) {
      try {
        await saveScouted(srv, toSave);
        setSavedCount((c) => c + toSave.length);
      } catch (e) {
        setStats((s) => ({ ...s, error: `No se pudieron guardar en pre-rastreados: ${errorText(e)}` }));
      }
    }
    return fresh.length;
  }, []);

  const poll = useCallback(
    async (initial) => {
      if (busy.current) return;
      busy.current = true;
      const srv = opts.current.server;
      try {
        let events;
        if (initial) {
          const pages = await Promise.all(
            Array.from({ length: BACKFILL_PAGES }, (_, i) => fetchFeed(srv, i * 51).catch(() => [])),
          );
          events = pages.flat();
        } else {
          events = (await fetchFeed(srv, 0)) ?? [];
          // Si entre una consulta y otra hubo más de 51 kills, se piden las páginas siguientes.
          for (let p = 1; p <= CATCHUP_PAGES && events.length && !events.some((e) => seen.current.has(e.EventId)); p++) {
            const more = (await fetchFeed(srv, p * 51)) ?? [];
            if (!more.length) break;
            events = events.concat(more);
            if (more.some((e) => seen.current.has(e.EventId))) break;
          }
        }
        if (opts.current.server !== srv) return; // cambió de servidor mientras tanto
        const n = await ingest(events);
        setStats((s) => ({ events: s.events + n, lastPoll: Date.now(), error: s.error.startsWith('No se pudieron') ? s.error : '' }));
      } catch (e) {
        setStats((s) => ({ ...s, error: e.message }));
      } finally {
        busy.current = false;
        setNow(Date.now());
      }
    },
    [ingest],
  );

  // Al cambiar de servidor se empieza de cero.
  useEffect(() => {
    seen.current = new Set();
    setDuos(new Map());
    setStats({ events: 0, lastPoll: null, error: '' });
    poll(true);
  }, [server, poll]);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') poll(false);
      else setNow(Date.now());
    }, POLL_MS);
    return () => clearInterval(id);
  }, [paused, poll]);

  const views = useMemo(
    () => [...duos.values()].map((d) => viewDuo(d, filters.hideLowFame)).filter(Boolean),
    [duos, filters.hideLowFame],
  );
  const list = useMemo(
    () => views.filter((d) => matchesFilters(d, filters, names)).sort((a, b) => b.time - a.time),
    [views, filters, names],
  );
  // Cada pestaña cuenta lo que mostraría con el resto de filtros (armas, IP y fama) aplicados.
  const counts = useMemo(() => {
    const all = views;
    const n = (preset) => all.filter((d) => matchesFilters(d, { ...filters, preset }, names)).length;
    return { all: n('all'), healer: n('healer'), oneshot: n('oneshot') };
  }, [views, filters, names]);
  const weaponOptions = useMemo(() => [...new Set(Object.values(names))].sort((a, b) => a.localeCompare(b, 'es')), [names]);

  async function trackDuo(duo) {
    const missing = duo.members.filter((m) => !tracked.has(`${server}/${m.Id}`));
    try {
      for (const m of missing) await addTracked(server, m);
      setTracked((t) => new Set([...t, ...duo.members.map((m) => `${server}/${m.Id}`)]));
      toast.success(`Rastreando a ${duo.members.map((m) => m.Name).join(' y ')}`);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function saveDuo(duo) {
    try {
      await saveScouted(server, [duo]);
      toast.success('Guardado en pre-rastreados');
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div className="p-4 sm:p-8 space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/killboard" className="text-xs text-muted-foreground hover:text-primary inline-flex items-center gap-1 mb-1">
            <ArrowLeft className="h-3 w-3" />
            Killboard
          </Link>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Radar className="h-6 w-6 text-primary" />
            Radar de dúos
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">Kills de grupos de 2 jugadores en todo el servidor, en vivo</p>
        </div>
        {user && (
          <Button asChild variant="outline">
            <Link to="/killboard/prerastreados">
              <Bookmark className="h-4 w-4" />
              Pre-rastreados
            </Link>
          </Button>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={selectCls}
            value={server}
            onChange={(e) => {
              setServer(e.target.value);
              rememberServer(e.target.value);
            }}
          >
            {SERVERS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <Segmented options={PRESETS} value={filters.preset} onChange={(preset) => set({ preset })} counts={counts} />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_8rem]">
          <Input list="radar-weapons" placeholder="Arma 1 (p. ej. Claymore)" value={filters.weapon1} onChange={(e) => set({ weapon1: e.target.value })} />
          <Input list="radar-weapons" placeholder="Arma 2 (p. ej. Bastón sagrado)" value={filters.weapon2} onChange={(e) => set({ weapon2: e.target.value })} />
          <Input type="number" min={0} step={50} placeholder="IP mínimo" title="IP mínimo de los dos (1300 por defecto, para dejar fuera Hellgate 2v2)" value={filters.minIp} onChange={(e) => set({ minIp: e.target.value ? Number(e.target.value) : '' })} />
          <datalist id="radar-weapons">
            {weaponOptions.map((w) => (
              <option key={w} value={w} />
            ))}
          </datalist>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={filters.hideLowFame} onCheckedChange={(v) => set({ hideLowFame: !!v })} />
          Ocultar kills sin fama o con fama muy baja para el equipo de la víctima (zonas no letales y naranjas)
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground flex items-center gap-2">
            <span className={cn('h-2 w-2 rounded-full', paused ? 'bg-muted-foreground' : 'bg-emerald-400 animate-pulse')} />
            {paused ? 'En pausa' : 'Escuchando'} · {formatNumber(stats.events)} kills revisadas
            {stats.lastPoll && <> · actualizado {timeAgo(stats.lastPoll, now)}</>}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {user ? (
              <label className="flex items-center gap-2 text-muted-foreground">
                <Checkbox checked={autoSave} onCheckedChange={(v) => setAutoSave(!!v)} />
                Guardar en pre-rastreados los healer y oneshot que pasen los filtros
                {savedCount > 0 && <span className="text-primary">({savedCount})</span>}
              </label>
            ) : (
              <span className="text-xs text-muted-foreground">Inicia sesión para guardarlos en pre-rastreados</span>
            )}
            <Button variant="outline" size="sm" onClick={() => setPaused((p) => !p)}>
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? 'Reanudar' : 'Pausar'}
            </Button>
          </div>
        </div>
        {stats.error && <p className="text-sm text-destructive">{stats.error}</p>}
      </div>

      <p className="text-xs text-muted-foreground">
        Solo salen kills donde participó únicamente el dúo y los dos tienen el IP mínimo (1300 por defecto, para dejar fuera
        Hellgate 2v2). La API solo guarda los últimos minutos de kills: el radar junta lo que ve mientras esta página está
        abierta (al entrar trae unos 8 minutos atrás).
      </p>

      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">
          {stats.lastPoll ? 'Ningún dúo con estos filtros todavía. El radar sigue escuchando…' : 'Cargando kills recientes…'}
        </p>
      ) : (
        <div className="space-y-2">
          {list.map((d) => (
            <RadarDuo
              key={d.key}
              duo={d}
              server={server}
              now={now}
              names={names}
              user={user}
              isTracked={d.members.every((m) => tracked.has(`${server}/${m.Id}`))}
              onTrack={() => trackDuo(d)}
              onSave={() => saveDuo(d)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RadarDuo({ duo, server, now, names, user, isTracked, onTrack, onSave }) {
  const [open, setOpen] = useState(false);
  const e = duo.event;
  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-2.5 transition-all hover:border-primary/40 hover:shadow-lg">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <TagBadges tags={duo.tags} />
        <span className="text-muted-foreground">
          <Swords className="inline h-3 w-3 mr-1 text-emerald-400" />
          {duo.kills} {duo.kills === 1 ? 'kill vista' : 'kills vistas'} · última {timeAgo(duo.time, now)} · fama{' '}
          <span className={duo.fameOk ? 'text-primary' : 'text-red-400'}>{formatFame(e.TotalVictimKillFame)}</span>
        </span>
        <span className="text-muted-foreground truncate">
          · mató a <span className="text-foreground">{e.Victim.Name}</span> (IP {formatNumber(e.Victim.AverageItemPower)})
        </span>
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)} title="Ver la última kill">
            <Maximize2 className="h-3.5 w-3.5" />
            Kill
          </Button>
          {user && (
            <Button variant="ghost" size="sm" onClick={onSave} title="Guardar en pre-rastreados">
              <Bookmark className="h-3.5 w-3.5" />
              Guardar
            </Button>
          )}
          {user &&
            (isTracked ? (
              <Badge variant="outline" className="gap-1">
                <Check className="h-3 w-3" />
                Rastreados
              </Badge>
            ) : (
              <Button variant="outline" size="sm" onClick={onTrack}>
                <Plus className="h-3.5 w-3.5" />
                Rastrear dúo
              </Button>
            ))}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {duo.members.map((m) => (
          <DuoMember key={m.Id} m={m} server={server} names={names} killer={m.Id === e.Killer.Id} />
        ))}
      </div>
      <EventRecap event={e} server={server} focusId={e.Killer.Id} kind="kill" now={now} open={open} onOpenChange={setOpen} />
    </div>
  );
}

function DuoMember({ m, server, names, killer }) {
  const weapon = names[weaponBase(weaponOf(m))];
  return (
    <div className="rounded-lg border border-border/60 bg-background/40 p-2.5 space-y-2 min-w-0">
      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <Link to={playerPath(server, m.Id)} className="font-semibold hover:text-primary hover:underline truncate block">
            {m.Name}
          </Link>
          <p className="text-xs text-muted-foreground truncate">
            {m.GuildName || 'Sin gremio'}
            {weapon && <> · {weapon}</>}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-semibold">IP {formatNumber(m.AverageItemPower)}</p>
          {killer && <p className="text-[10px] uppercase tracking-wide text-emerald-400">golpe final</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {GEAR.map((slot) => (
          <GearSlot key={slot} equipment={m.Equipment} slot={slot} size={44} />
        ))}
      </div>
    </div>
  );
}
