import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Bookmark, Check, ChevronDown, Loader2, Plus, Radar, Search, Swords, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EventItem } from '@/components/killboard/EventItem';
import { EventCard } from '@/components/killboard/EventCard';
import { PRESETS, Segmented, TagBadges } from '@/components/killboard/DuoParts';
import { errorText } from '@/lib/supabase';
import {
  SERVER_SHORT,
  addTracked,
  fetchPlayerEvents,
  fetchTracked,
  formatNumber,
  mergeEvents,
  playerPath,
  timeAgo,
} from '@/lib/killboard';
import { SCOUT_DAYS, fetchScouted, fetchWeaponNames, groupScouted, removeScouted, weaponBase } from '@/lib/radar';
import { cn } from '@/lib/utils';

const fold = (s) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function ScoutedPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [preset, setPreset] = useState('all');
  const [query, setQuery] = useState('');
  const [names, setNames] = useState({});
  const [tracked, setTracked] = useState(() => new Set());
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    fetchScouted().then(setRows).catch((e) => setError(errorText(e)));
    fetchWeaponNames().then(setNames).catch(() => {});
    fetchTracked()
      .then((t) => setTracked(new Set(t.map((x) => `${x.server}/${x.player_id}`))))
      .catch(() => {});
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const groups = useMemo(() => groupScouted(rows ?? []), [rows]);
  const counts = useMemo(
    () => ({
      all: groups.length,
      healer: groups.filter((g) => g.members[0].tags.includes('healer')).length,
      oneshot: groups.filter((g) => g.members[0].tags.includes('oneshot')).length,
    }),
    [groups],
  );
  const shown = groups.filter((g) => {
    if (preset !== 'all' && !g.members[0].tags.includes(preset)) return false;
    const q = fold(query).trim();
    if (!q) return true;
    return g.members.some((m) =>
      [m.name, m.partner_name, m.guild_name, names[weaponBase(m.weapon)], names[weaponBase(m.partner_weapon)]].some((v) => fold(v).includes(q)),
    );
  });

  async function discard(group) {
    try {
      await removeScouted(group.members.map((m) => m.id));
      setRows((r) => r.filter((x) => !group.members.some((m) => m.id === x.id)));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function track(group) {
    // Si el compañero no quedó guardado, se rastrea igual con los datos de la fila.
    const people = group.members.flatMap((m, i) =>
      i === 0 && group.members.length === 1 && m.partner_id
        ? [m, { server: m.server, player_id: m.partner_id, name: m.partner_name }]
        : [m],
    );
    const missing = people.filter((p) => !tracked.has(`${p.server}/${p.player_id}`));
    try {
      for (const p of missing) await addTracked(p.server, { Id: p.player_id, Name: p.name, GuildName: p.guild_name });
      setTracked((t) => new Set([...t, ...people.map((p) => `${p.server}/${p.player_id}`)]));
      toast.success(`Rastreando a ${people.map((p) => p.name).join(' y ')}`);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <div className="p-4 sm:p-8 space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/killboard/rastreados" className="text-xs text-muted-foreground hover:text-primary inline-flex items-center gap-1 mb-1">
            <ArrowLeft className="h-3 w-3" />
            Jugadores rastreados
          </Link>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Bookmark className="h-6 w-6 text-primary" />
            Pre-rastreados
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Dúos que el radar vio matando. Revisa sus kills y decide si los rastreas; se borran solos a los {SCOUT_DAYS} días sin verlos.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/killboard/radar">
            <Radar className="h-4 w-4" />
            Radar de dúos
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented options={PRESETS} value={preset} onChange={setPreset} counts={counts} />
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Buscar nombre, gremio o arma" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {rows === null && !error && (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {rows?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Todavía no hay nadie. Abre el <Link to="/killboard/radar" className="text-primary hover:underline">radar de dúos</Link> y
          los dúos healer y oneshot que pasen tus filtros se guardan aquí solos.
        </p>
      )}

      <div className="space-y-2">
        {shown.map((g) => (
          <ScoutedDuo
            key={g.key}
            group={g}
            names={names}
            now={now}
            isTracked={g.members.every((m) => tracked.has(`${m.server}/${m.player_id}`))}
            onTrack={() => track(g)}
            onDiscard={() => discard(g)}
          />
        ))}
      </div>
    </div>
  );
}

function ScoutedDuo({ group, names, now, isTracked, onTrack, onDiscard }) {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState(null);
  const [loadError, setLoadError] = useState('');
  const first = group.members[0];
  const server = first.server;
  const kills = Math.max(...group.members.map((m) => m.kills));
  const last = Math.max(...group.members.map((m) => new Date(m.last_seen_at).getTime()));
  const ids = group.members.length === 2 ? group.members.map((m) => m.player_id) : [first.player_id, first.partner_id].filter(Boolean);

  async function toggle() {
    setOpen((o) => !o);
    if (events) return;
    try {
      const lists = await Promise.all(ids.map((id) => fetchPlayerEvents(server, id)));
      setEvents(mergeEvents(...lists).slice(0, 12));
    } catch (e) {
      setLoadError(e.message);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-3 space-y-2.5 transition-all hover:border-primary/40">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <TagBadges tags={first.tags} />
        <Badge variant="outline" className="text-[10px] px-1.5">{SERVER_SHORT[server]}</Badge>
        <span className="text-muted-foreground">
          <Swords className="inline h-3 w-3 mr-1 text-emerald-400" />
          {kills} {kills === 1 ? 'kill vista' : 'kills vistas'} · visto {timeAgo(last, now)}
        </span>
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="sm" onClick={toggle}>
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
            Últimas kills
          </Button>
          {isTracked ? (
            <Badge variant="outline" className="gap-1">
              <Check className="h-3 w-3" />
              Rastreados
            </Badge>
          ) : (
            <Button variant="outline" size="sm" onClick={onTrack}>
              <Plus className="h-3.5 w-3.5" />
              Rastrear {group.members.length === 2 || first.partner_id ? 'dúo' : ''}
            </Button>
          )}
          <Button variant="ghost" size="icon" title="Descartar" onClick={onDiscard}>
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {group.members.map((m) => (
          <ScoutedMember key={m.id} m={m} names={names} />
        ))}
        {group.members.length === 1 && first.partner_id && (
          <ScoutedMember
            m={{ server, player_id: first.partner_id, name: first.partner_name, weapon: first.partner_weapon }}
            names={names}
            dim
          />
        )}
      </div>

      {open && (
        <div className="space-y-2 pt-1">
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          {!events && !loadError && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {events?.length === 0 && <p className="text-sm text-muted-foreground">La API no devuelve kills recientes.</p>}
          {events?.map((e) => (
            <EventCard key={e.EventId} event={e} server={server} focusId={ids.find((id) => id === e.Killer.Id || id === e.Victim.Id) ?? ids[0]} now={now} />
          ))}
        </div>
      )}
    </div>
  );
}

function ScoutedMember({ m, names, dim }) {
  return (
    <div className={cn('flex items-center gap-2.5 rounded-lg border border-border/60 bg-background/40 p-2 min-w-0', dim && 'opacity-70')}>
      <EventItem item={m.weapon ? { Type: m.weapon, Quality: 1 } : null} size={48} />
      <div className="min-w-0 flex-1">
        <Link to={playerPath(m.server, m.player_id)} className="font-semibold hover:text-primary hover:underline truncate block">
          {m.name}
        </Link>
        <p className="text-xs text-muted-foreground truncate">
          {m.guild_name || (dim ? 'Compañero (no guardado)' : 'Sin gremio')}
          {names[weaponBase(m.weapon)] && <> · {names[weaponBase(m.weapon)]}</>}
        </p>
      </div>
      {m.ip > 0 && <span className="text-sm font-semibold shrink-0">IP {formatNumber(m.ip)}</span>}
    </div>
  );
}
