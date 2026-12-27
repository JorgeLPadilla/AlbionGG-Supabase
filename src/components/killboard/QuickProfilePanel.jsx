import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ExternalLink, Eye, Handshake, Loader2, Skull, Swords, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';
import {
  activityStatus,
  eventTime,
  fetchPlayer,
  fetchPlayerEvents,
  formatDateTime,
  formatFame,
  formatNumber,
  mergeEvents,
  playerPath,
  timeAgo,
} from '@/lib/killboard';
import { cn } from '@/lib/utils';
import { CaptionedSlot, EQUIP_ORDER, GearSlot } from './EventItem';
import { EventRecap } from './EventRecap';
import { useTrackedSet } from './RadarProvider';

const GEAR = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Mount', 'Food', 'Potion'];
const MAX_EVENTS = 20;
const JUST_DIED = 30 * 60e3; // una muerte así de reciente se resalta
const TABS = [['all', 'Todo'], ['kill', 'Kills'], ['death', 'Muertes']];

// Perfil rápido de un jugador o de un dúo. No tapa ni bloquea la página: se puede ir tocando otros dúos.
// Lo que ya se sabe (equipo e IP) sale al instante; lo demás llega de la API.
export function QuickProfilePanel({ server, members, onClose }) {
  const { user } = useAuth();
  const { isTracked, trackPlayers } = useTrackedSet();
  const [data, setData] = useState({}); // id -> { player, events, error }
  const [recap, setRecap] = useState(null);
  const [busy, setBusy] = useState(false);
  const [only, setOnly] = useState('all'); // se conserva al tocar otro dúo
  const now = Date.now();
  const ids = members.map((m) => m.Id).join(',');

  useEffect(() => {
    let alive = true;
    setData({});
    setRecap(null);
    for (const id of ids.split(',')) {
      const put = (patch) => alive && setData((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
      fetchPlayerEvents(server, id).then((events) => put({ events })).catch((e) => put({ events: [], error: e.message }));
      fetchPlayer(server, id).then((player) => put({ player })).catch(() => put({ player: null }));
    }
    return () => {
      alive = false;
    };
  }, [server, ids]);

  useEffect(() => {
    // Con un recap abierto, Esc cierra solo el recap.
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('[role=dialog]') && onClose();
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const loading = members.some((m) => !data[m.Id]?.events);
  const errors = [...new Set(members.map((m) => data[m.Id]?.error).filter(Boolean))];
  // Las kills que comparten salen una sola vez.
  const seen = new Set();
  const all = mergeEvents(...members.map((m) => data[m.Id]?.events ?? []))
    .filter((e) => !seen.has(e.EventId) && seen.add(e.EventId));
  const ofKind = (kind) => all.filter((e) => kind === 'all' || e.kind === kind);
  const events = ofKind(only).slice(0, MAX_EVENTS);
  const allTracked = members.every((m) => isTracked(server, m.Id));

  async function track() {
    setBusy(true);
    await trackPlayers(server, members);
    setBusy(false);
  }

  return (
    <aside
      aria-label="Perfil rápido"
      className="fixed right-0 top-14 bottom-0 z-40 flex w-full sm:w-[420px] flex-col border-l border-primary/30 bg-card shadow-2xl"
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-sm font-bold">{members.map((m) => m.Name).join(' + ')}</p>
        {user && (
          <Button size="sm" variant={allTracked ? 'ghost' : 'default'} disabled={allTracked || busy} onClick={track}>
            {allTracked ? <Check className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {allTracked ? 'Rastreado' : members.length > 1 ? 'Rastrear dúo' : 'Rastrear'}
          </Button>
        )}
        <Button size="icon" variant="ghost" onClick={onClose} title="Cerrar (Esc)">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {members.map((m) => (
          <Member key={m.Id} m={m} server={server} info={data[m.Id]} now={now} onDeath={setRecap} />
        ))}

        <div>
          <h3 className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Últimas peleas
            {loading && <Loader2 className="h-3 w-3 animate-spin" />}
          </h3>
          {all.length > 0 && (
            <div className="mb-2 flex gap-1">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={only === id}
                  onClick={() => setOnly(id)}
                  className={cn(
                    'flex-1 rounded-md border px-2 py-1 text-xs font-semibold transition-colors',
                    only === id ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  {label} ({ofKind(id).length})
                </button>
              ))}
            </div>
          )}
          {errors.map((e) => (
            <p key={e} className="text-xs text-destructive">{e}</p>
          ))}
          {!loading && !errors.length && !events.length && (
            <p className="text-xs text-muted-foreground">
              {!all.length ? 'La API no devuelve peleas recientes.' : only === 'death' ? 'La API no devuelve muertes recientes.' : 'La API no devuelve kills recientes.'}
            </p>
          )}
          <div className="space-y-1.5">
            {events.map((e) => (
              <Fight key={e.EventId} e={e} members={members} now={now} onOpen={() => setRecap(e)} />
            ))}
          </div>
        </div>
      </div>

      {recap && (
        <EventRecap
          key={recap.EventId}
          event={recap}
          server={server}
          kind={recap.kind}
          focusId={members.find((m) => m.Id === recap.Killer.Id || m.Id === recap.Victim.Id)?.Id}
          now={now}
          open
          onOpenChange={(o) => !o && setRecap(null)}
        />
      )}
    </aside>
  );
}

function Member({ m, server, info, now, onDeath }) {
  const p = info?.player;
  const latest = info?.events?.[0];
  const self = latest && [latest.Killer, latest.Victim].find((x) => x.Id === m.Id);
  const gear = m.Equipment ?? self?.Equipment;
  const ip = m.AverageItemPower || self?.AverageItemPower;
  const death = info?.events?.find((e) => e.Victim.Id === m.Id); // vienen de la más reciente a la más vieja
  const justDied = death && now - eventTime(death) < JUST_DIED;
  const status = latest && activityStatus(eventTime(latest), now);
  const pve = p?.LifetimeStatistics?.PvE;
  const share = (v) => `${Math.round(((v ?? 0) / pve.Total) * 100)}%`;

  return (
    <section className="rounded-lg border border-border bg-background/40 p-2.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold">
            {status && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: status.color }} title={status.label} />}
            <span className="truncate">{m.Name}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {p?.GuildName || m.GuildName || 'Sin gremio'}
            {latest && <> · {timeAgo(latest.TimeStamp, now)}</>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {ip > 0 && <span className="text-sm font-bold">IP {formatNumber(ip)}</span>}
          <Link
            to={playerPath(server, m.Id)}
            target="_blank"
            title="Killboard completo en otra pestaña"
            className="text-muted-foreground hover:text-primary"
          >
            <ExternalLink className="h-4 w-4" />
          </Link>
        </div>
      </div>
      {death && (
        <button
          type="button"
          onClick={() => onDeath(death)}
          title={`${formatDateTime(death.TimeStamp)} · Ver el recap de su muerte`}
          className={cn(
            'flex w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs transition-colors hover:border-red-400',
            justDied ? 'border-red-500/60 bg-red-500/15 text-red-200' : 'border-border text-muted-foreground',
          )}
        >
          <Skull className="h-3.5 w-3.5 shrink-0 text-red-400" />
          <span className="shrink-0">
            Última muerte: <b className={justDied ? 'text-red-300' : 'text-foreground'}>{timeAgo(death.TimeStamp, now)}</b>
          </span>
          <span className="truncate">· lo mató {death.Killer.Name}</span>
        </button>
      )}
      {info?.events && !info.error && !death && (
        <p className="text-xs text-muted-foreground">Sin muertes recientes en la API.</p>
      )}
      {gear && (
        <div className="flex gap-0.5">
          {GEAR.map((slot) => (
            <GearSlot key={slot} equipment={gear} slot={slot} size={38} fluid />
          ))}
        </div>
      )}
      {p && (
        <p className="text-xs text-muted-foreground">
          PvP <b className="text-emerald-400">{formatFame(p.KillFame)}</b> · Ratio{' '}
          <b className="text-foreground">{(p.FameRatio ?? 0).toFixed(2)}</b>
          {pve?.Total > 0 && (
            <span title="De qué contenido viene su fama PvE: una pista de lo que suele jugar">
              {' '}· PvE: Mists <b className="text-sky-400">{share(pve.Mists)}</b> · Hellgate{' '}
              <b className="text-orange-400">{share(pve.Hellgate)}</b>
            </span>
          )}
        </p>
      )}
    </section>
  );
}

const KIND = {
  kill: { Icon: Swords, color: 'text-emerald-400', border: 'border-l-emerald-500/60', label: 'Kill' },
  assist: { Icon: Handshake, color: 'text-sky-400', border: 'border-l-sky-500/60', label: 'Asistencia' },
  death: { Icon: Skull, color: 'text-red-400', border: 'border-l-red-500/60', label: 'Muerte' },
};

// Una pelea con el set completo de los dos: arriba quien mató, abajo la víctima.
function Fight({ e, members, now, onOpen }) {
  const { Icon, color, border, label } = KIND[e.kind];
  const n = e.numberOfParticipants ?? e.Participants?.length ?? 1;
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Ver recap completo"
      className={cn('block w-full space-y-1 rounded-md border border-l-2 border-border/60 bg-background/40 px-2 py-1.5 text-left text-xs hover:bg-accent', border)}
    >
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Icon className={cn('h-3.5 w-3.5 shrink-0', color)} />
        <b className={color}>{label}</b>
        <span title={formatDateTime(e.TimeStamp)}><b className="text-foreground">{timeAgo(e.TimeStamp, now)}</b> · {n} {n === 1 ? 'participante' : 'participantes'}</span>
        <span className="ml-auto font-semibold text-primary">{formatFame(e.TotalVictimKillFame)}</span>
      </span>
      {[e.Killer, e.Victim].map((p, i) => (
        <span key={p.Id} className="block">
          <span className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground">{i ? 'Murió' : 'Mató'}</span>
            <b className={cn('truncate text-sm', members.some((m) => m.Id === p.Id) && 'text-primary')}>{p.Name}</b>
            <span className="shrink-0 text-muted-foreground">IP {formatNumber(p.AverageItemPower)}</span>
          </span>
          <span className="flex gap-px">
            {EQUIP_ORDER.map((slot) => (
              <CaptionedSlot key={slot} equipment={p.Equipment} slot={slot} size={35} fluid />
            ))}
          </span>
        </span>
      ))}
    </button>
  );
}
