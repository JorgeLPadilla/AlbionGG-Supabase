import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, Loader2, Skull, Swords } from 'lucide-react';
import { fetchPlayerEvents, formatFame, formatNumber, playerPath, timeAgo } from '@/lib/killboard';
import { cn } from '@/lib/utils';
import { CaptionedSlot } from './EventItem';

const BRIEF = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes'];

function Set5({ equipment }) {
  return (
    <span className="flex gap-px">
      {BRIEF.map((slot) => (
        <CaptionedSlot key={slot} equipment={equipment} slot={slot} size={44} />
      ))}
    </span>
  );
}

// Últimas kills y muertes de un jugador, en breve: con qué iba él y a quién mató o quién lo mató.
// onPlayer: tocar al rival. onEvent: tocar la pelea.
export function PlayerBrief({ server, player, onPlayer, onEvent }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');
  const [only, setOnly] = useState('all');
  const now = Date.now();

  useEffect(() => {
    let alive = true;
    fetchPlayerEvents(server, player.Id)
      .then((list) => alive && setEvents(list))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [server, player.Id]);

  const count = (kind) => events?.filter((e) => e.kind === kind).length ?? 0;
  const list = events?.filter((e) => only === 'all' || e.kind === only) ?? [];
  const tabs = [
    ['all', 'Todo', events?.length ?? 0],
    ['kill', 'Kills', count('kill')],
    ['death', 'Muertes', count('death')],
  ];

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {tabs.map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={only === id}
              onClick={() => setOnly(id)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-semibold transition-colors',
                only === id ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              {label}
              {events && ` (${n})`}
            </button>
          ))}
        </div>
        <Link
          to={playerPath(server, player.Id)}
          target="_blank"
          className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
        >
          Killboard completo <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      {error && <p className="py-6 text-center text-sm text-destructive">{error}</p>}
      {!events && !error && (
        <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando sus peleas…
        </p>
      )}
      {events && !list.length && <p className="py-6 text-center text-sm text-muted-foreground">La API no devuelve peleas recientes.</p>}

      <div className="space-y-1.5">
        {list.map((e) => {
          const kill = e.kind === 'kill';
          const [me, rival] = kill ? [e.Killer, e.Victim] : [e.Victim, e.Killer];
          const n = e.numberOfParticipants ?? e.Participants?.length ?? 1;
          return (
            <div
              key={`${e.kind}-${e.EventId}`}
              role="button"
              tabIndex={0}
              title="Ver el recap de esta pelea"
              onClick={() => onEvent(e)}
              onKeyDown={(k) => k.key === 'Enter' && k.target === k.currentTarget && onEvent(e)}
              className={cn(
                'cursor-pointer rounded-md border border-l-2 border-border/60 bg-background/40 px-2.5 py-1.5 transition-colors hover:bg-accent',
                kill ? 'border-l-emerald-500/70' : 'border-l-red-500/70',
              )}
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted-foreground">
                <span className={cn('inline-flex items-center gap-1 font-semibold', kill ? 'text-emerald-400' : 'text-red-400')}>
                  {kill ? <Swords className="h-3.5 w-3.5 self-center" /> : <Skull className="h-3.5 w-3.5 self-center" />}
                  {kill ? 'Mató a' : 'Lo mató'}
                </span>
                <button
                  type="button"
                  title={`Ver las últimas peleas de ${rival.Name}`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onPlayer(rival);
                  }}
                  className="text-sm font-bold text-foreground hover:text-primary hover:underline"
                >
                  {rival.Name}
                </button>
                <span>IP {formatNumber(rival.AverageItemPower)}</span>
                <span className="ml-auto">
                  {timeAgo(e.TimeStamp, now)} · {n} {n === 1 ? 'participante' : 'participantes'} ·{' '}
                  <b className="text-primary">{formatFame(e.TotalVictimKillFame)}</b>
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span title={`Con lo que iba ${me.Name}`}><Set5 equipment={me.Equipment} /></span>
                <ArrowRight className={cn('h-4 w-4 shrink-0', kill ? 'text-emerald-400' : 'rotate-180 text-red-400')} />
                <span title={`Con lo que iba ${rival.Name}`}><Set5 equipment={rival.Equipment} /></span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
