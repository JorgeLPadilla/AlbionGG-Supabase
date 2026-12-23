import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Eye, Handshake, Loader2, Plus, RefreshCw, Skull, StickyNote, Swords, Trash2, UsersRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { PlayerSearch } from '@/components/killboard/PlayerSearch';
import { useQuickProfile } from '@/components/killboard/QuickProfile';
import { GearSlot } from '@/components/killboard/EventItem';
import { errorText } from '@/lib/supabase';
import {
  SERVER_SHORT,
  activityStatus,
  addTracked,
  assistsIn,
  eventTime,
  clearAlbionCache,
  fetchGuildEvents,
  fetchPlayerEvents,
  mergeEvents,
  fetchTracked,
  lastServer,
  mapLimit,
  removeTracked,
  timeAgo,
  updateTracked,
} from '@/lib/killboard';
import { cn } from '@/lib/utils';

const REFRESH_MS = 2 * 60 * 1000;
const AUTO_KEY = 'albion-tracked-auto';
const GEAR = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Mount'];

// Lo último que se cargó: al volver a la pestaña se ve al instante en vez de empezar de cero.
let cached = { list: null, activity: {}, lastRefresh: null };

// Datos del jugador dentro de un evento (asesino, víctima o participante).
const selfIn = (e, playerId) =>
  e.Killer.Id === playerId ? e.Killer : e.Victim.Id === playerId ? e.Victim : e.Participants?.find((p) => p.Id === playerId);

// Resumen de la actividad de un jugador a partir de sus últimas kills, asistencias y muertes.
function summarize(events, playerId) {
  if (!events?.length) return { last: null };
  const latest = events[0];
  const self = selfIn(latest, playerId) ?? latest.Killer;
  return {
    last: eventTime(latest),
    lastKill: events.find((e) => e.kind === 'kill') ?? null,
    lastAssist: events.find((e) => e.kind === 'assist') ?? null,
    lastDeath: events.find((e) => e.kind === 'death') ?? null,
    gear: self.Equipment,
    ip: self.AverageItemPower,
    guild: self.GuildName,
    partners: partnerScores(events, playerId),
  };
}

// Con quién mata el jugador: +2 por compañero de grupo de 2, +1 por participante en peleas chicas.
function partnerScores(events, playerId) {
  const score = {};
  const add = (id, n) => id !== playerId && (score[id] = (score[id] ?? 0) + n);
  for (const e of events) {
    if (e.kind === 'death') continue;
    if (e.groupMemberCount === 2 && e.GroupMembers?.some((m) => m.Id === playerId)) {
      e.GroupMembers.forEach((m) => add(m.Id, 2));
    } else if ((e.Participants?.length ?? 0) <= 3) {
      (e.Participants ?? []).forEach((p) => add(p.Id, 1));
    }
  }
  return score;
}

// Junta en dúos a los rastreados que matan juntos (cada jugador en un solo dúo).
// Basta una kill como grupo de 2, o dos peleas chicas juntos: una kill suelta sin el otro no los separa.
function pairTracked(list, activity) {
  const byPlayer = new Map(list.map((t) => [`${t.server}/${t.player_id}`, t]));
  const total = new Map();
  for (const a of list) {
    for (const [pid, sc] of Object.entries(activity[a.id]?.partners ?? {})) {
      const b = byPlayer.get(`${a.server}/${pid}`);
      if (!b || b.id === a.id) continue;
      const key = [a.id, b.id].sort().join('|');
      const cur = total.get(key) ?? { a, b, score: 0 };
      cur.score += sc;
      total.set(key, cur);
    }
  }
  const used = new Set();
  const pairs = [];
  for (const p of [...total.values()].sort((x, y) => y.score - x.score)) {
    if (p.score < 2 || used.has(p.a.id) || used.has(p.b.id)) continue;
    used.add(p.a.id);
    used.add(p.b.id);
    pairs.push(p);
  }
  return { pairs, used };
}

export default function TrackedPlayersPage() {
  const quick = useQuickProfile();
  const [list, setList] = useState(cached.list);
  const [activity, setActivity] = useState(cached.activity);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(cached.lastRefresh);
  const [now, setNow] = useState(Date.now());
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) !== '0');
  const [server, setServer] = useState(lastServer);
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState(null);
  const listRef = useRef(null);
  listRef.current = list;
  cached = { list, activity, lastRefresh };

  const refresh = useCallback(async (only) => {
    const targets = only ?? listRef.current ?? [];
    if (!targets.length) return;
    setRefreshing(true);
    const results = await mapLimit(targets, 4, (t) => fetchPlayerEvents(t.server, t.player_id));

    // Asistencias: una consulta por gremio (no por jugador), con el gremio de su evento más reciente.
    const guildOf = targets.map((t, i) => {
      const ev = results[i].ok ? results[i].value[0] : null;
      const gid = ev && selfIn(ev, t.player_id)?.GuildId;
      return gid ? `${t.server}|${gid}` : null;
    });
    const guildKeys = [...new Set(guildOf.filter(Boolean))];
    const guildResults = await mapLimit(guildKeys, 4, (k) => {
      const [srv, gid] = k.split('|');
      return fetchGuildEvents(srv, gid);
    });
    const guildEvents = Object.fromEntries(guildKeys.map((k, i) => [k, guildResults[i].ok ? guildResults[i].value : []]));

    setActivity((prev) => {
      const next = { ...prev };
      targets.forEach((t, i) => {
        const r = results[i];
        const assists = guildOf[i] ? assistsIn(guildEvents[guildOf[i]], t.player_id) : [];
        next[t.id] = r.ok ? summarize(mergeEvents(r.value, assists), t.player_id) : { ...prev[t.id], error: r.error.message };
      });
      return next;
    });
    setLastRefresh(Date.now());
    setNow(Date.now());
    setRefreshing(false);
  }, []);

  useEffect(() => {
    const load = () => fetchTracked()
      .then((data) => {
        setList(data);
        // Con datos de hace menos de un minuto solo se piden los que falten.
        const fresh = Date.now() - (cached.lastRefresh ?? 0) < 60_000;
        refresh(fresh ? data.filter((t) => !cached.activity[t.id]) : data);
      })
      .catch((e) => setError(errorText(e)));
    load();
    // Al rastrear a alguien desde el panel lateral, entra en la lista sin recargar.
    window.addEventListener('tracked-changed', load);
    return () => window.removeEventListener('tracked-changed', load);
  }, [refresh]);

  useEffect(() => {
    localStorage.setItem(AUTO_KEY, auto ? '1' : '0');
    if (!auto) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [auto, refresh]);

  // Reloj para que "hace X min" avance sin pedir datos.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  async function add(player) {
    try {
      const row = await addTracked(server, player);
      setList((l) => [...(l ?? []), row]);
      toast.success(`Rastreando a ${player.Name}`);
      refresh([row]);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function remove() {
    try {
      await removeTracked(toRemove.id);
      setList((l) => l.filter((t) => t.id !== toRemove.id));
      setToRemove(null);
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  async function saveNote(t, note) {
    const value = note.trim() || null;
    if (value === (t.note ?? null)) return;
    try {
      await updateTracked(t.id, { note: value });
      setList((l) => l.map((x) => (x.id === t.id ? { ...x, note: value } : x)));
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  const trackedKeys = new Set((list ?? []).map((t) => `${t.server}/${t.player_id}`));
  const sorted = [...(list ?? [])].sort((a, b) => (activity[b.id]?.last ?? 0) - (activity[a.id]?.last ?? 0));
  const activeCount = sorted.filter((t) => activityStatus(activity[t.id]?.last, now).id === 'hot').length;
  const { pairs, used } = pairTracked(list ?? [], activity);
  const lastOf = (t) => activity[t.id]?.last ?? 0;
  const entries = [
    ...pairs.map((p) => ({ key: `duo-${p.a.id}-${p.b.id}`, members: [p.a, p.b].sort((x, y) => lastOf(y) - lastOf(x)) })),
    ...sorted.filter((t) => !used.has(t.id)).map((t) => ({ key: t.id, members: [t] })),
  ].sort((x, y) => Math.max(...y.members.map(lastOf)) - Math.max(...x.members.map(lastOf)));
  const renderRow = (t) => (
    <TrackedRow
      key={t.id}
      t={t}
      info={activity[t.id]}
      now={now}
      onOpen={() =>
        quick.open(t.server, [
          {
            Id: t.player_id,
            Name: t.name,
            GuildName: activity[t.id]?.guild || t.guild_name,
            Equipment: activity[t.id]?.gear,
            AverageItemPower: activity[t.id]?.ip,
          },
        ])
      }
      onRemove={() => setToRemove(t)}
      onSaveNote={(note) => saveNote(t, note)}
    />
  );

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-[1800px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Eye className="h-6 w-6 text-primary" />
            Jugadores rastreados
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Su última kill o muerte te dice si están jugando y con qué equipo
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setAdding((a) => !a)} variant={adding ? 'outline' : 'default'}>
            <Plus className="h-4 w-4" />
            Agregar jugador
          </Button>
        </div>
      </div>

      {adding && (
        <div className="rounded-xl border border-border bg-card p-4">
          <PlayerSearch
            server={server}
            onServerChange={setServer}
            autoFocus
            onSelect={(p) => !trackedKeys.has(`${server}/${p.Id}`) && add(p)}
            renderAction={(p) =>
              trackedKeys.has(`${server}/${p.Id}`) ? (
                <Badge variant="outline">Rastreado</Badge>
              ) : (
                <Button size="sm" variant="outline" onClick={() => add(p)}>
                  <Plus className="h-3.5 w-3.5" />
                  Rastrear
                </Button>
              )
            }
          />
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {list === null && !error && (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {list?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Todavía no rastreas a nadie. Usa <b>Agregar jugador</b> o el botón <b>Rastrear</b> en el killboard de un jugador.
        </p>
      )}

      {list?.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              <span className="text-emerald-400 font-semibold">{activeCount} activos</span> de {list.length}
              {lastRefresh && <> · actualizado {timeAgo(lastRefresh, now)}</>}
            </p>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-muted-foreground">
                <Checkbox checked={auto} onCheckedChange={(v) => setAuto(!!v)} />
                Actualizar cada 2 min
              </label>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  clearAlbionCache();
                  refresh();
                }}
                disabled={refreshing}
              >
                <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
                Actualizar
              </Button>
            </div>
          </div>

          <div className="grid items-start gap-2 xl:grid-cols-2">
            {entries.map((en) =>
              en.members.length === 1 ? (
                renderRow(en.members[0])
              ) : (
                <div key={en.key} className="rounded-2xl border border-primary/30 bg-primary/5 p-2 space-y-1.5">
                  <p className="px-1 text-xs font-semibold text-primary flex items-center gap-1.5">
                    <UsersRound className="h-3.5 w-3.5" />
                    Dúo · {en.members.map((m) => m.name).join(' + ')}
                  </p>
                  {en.members.map(renderRow)}
                </div>
              ),
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={(o) => !o && setToRemove(null)}
        title="Dejar de rastrear"
        description={toRemove ? `¿Quitar a ${toRemove.name} de tu lista?` : ''}
        confirmLabel="Quitar"
        onConfirm={remove}
      />
    </div>
  );
}

const LINE = {
  kill: { Icon: Swords, color: 'text-emerald-400', text: 'Mató a ' },
  assist: { Icon: Handshake, color: 'text-sky-400', text: 'Ayudó a matar a ' },
  death: { Icon: Skull, color: 'text-red-400', text: 'Murió contra ' },
};

function EventLine({ event, kind, now }) {
  if (!event) return null;
  const other = kind === 'death' ? event.Killer : event.Victim;
  const { Icon, color, text } = LINE[kind];
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
      <Icon className={cn('h-3 w-3 shrink-0', color)} />
      <span className="truncate">
        {text}
        <span className="text-foreground">{other.Name}</span> {timeAgo(event.TimeStamp, now)}
      </span>
    </p>
  );
}

function TrackedRow({ t, info, now, onOpen, onRemove, onSaveNote }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(t.note ?? '');
  const status = activityStatus(info?.last, now);
  const loading = info === undefined;

  return (
    <div
      className="role-row group rounded-xl border border-border bg-card p-3 grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] items-center transition-all hover:-translate-y-px hover:shadow-lg"
      style={{ '--role': status.color }}
    >
      <button type="button" onClick={onOpen} className="text-left min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={cn('h-2.5 w-2.5 rounded-full shrink-0', status.id === 'hot' && 'animate-pulse')}
            style={{ background: status.color }}
          />
          <span className="font-semibold truncate transition-colors group-hover:text-primary">{t.name}</span>
          <Badge variant="outline" className="text-[10px] px-1.5">{SERVER_SHORT[t.server]}</Badge>
        </div>
        <p className="text-xs text-muted-foreground truncate pl-4.5">{info?.guild || t.guild_name || 'Sin gremio'}</p>
        <p className="text-xs pl-4.5" style={{ color: status.color }}>
          {loading ? 'Cargando…' : info?.error ? 'Error al consultar' : info?.last ? `${status.label} · ${timeAgo(info.last, now)}` : status.label}
        </p>
      </button>

      <div className="min-w-0 space-y-1.5">
        {info?.gear && (
          <div className="flex flex-wrap items-center gap-1">
            {GEAR.map((slot) => (
              <GearSlot key={slot} equipment={info.gear} slot={slot} size={52} />
            ))}
            {info.ip > 0 && <span className="text-sm font-medium text-muted-foreground ml-1.5">IP {Math.round(info.ip)}</span>}
          </div>
        )}
        <EventLine event={info?.lastKill} kind="kill" now={now} />
        <EventLine event={info?.lastAssist} kind="assist" now={now} />
        <EventLine event={info?.lastDeath} kind="death" now={now} />
        {editing ? (
          <Input
            autoFocus
            value={note}
            maxLength={200}
            placeholder="Nota (build que usa, con quién juega…)"
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              setEditing(false);
              onSaveNote(note);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setNote(t.note ?? '');
                setEditing(false);
              }
            }}
            className="h-8 text-xs"
          />
        ) : (
          t.note && (
            <p className="text-xs text-amber-300/90 flex items-center gap-1.5">
              <StickyNote className="h-3 w-3 shrink-0" />
              <span className="truncate">{t.note}</span>
            </p>
          )
        )}
      </div>

      <div className="flex gap-1 justify-end">
        <Button variant="ghost" size="icon" title="Nota" onClick={() => setEditing(true)}>
          <StickyNote className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" title="Dejar de rastrear" onClick={onRemove}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>
    </div>
  );
}
