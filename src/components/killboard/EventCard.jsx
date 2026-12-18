import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Handshake, Skull, Swords, Users } from 'lucide-react';
import { itemsByIds } from '@/lib/catalog';
import { areaLabel, formatDateTime, formatFame, formatNumber, playerPath, timeAgo } from '@/lib/killboard';
import { cn } from '@/lib/utils';
import { EQUIP_ORDER, EquipmentRow, EventItem } from './EventItem';

const KIND_STYLE = {
  kill: { label: 'Kill', Icon: Swords, card: 'border-emerald-500/25 hover:border-emerald-500/50', pill: 'bg-emerald-500/15 text-emerald-400' },
  assist: { label: 'Asistencia', Icon: Handshake, card: 'border-sky-500/25 hover:border-sky-500/50', pill: 'bg-sky-500/15 text-sky-400' },
  death: { label: 'Muerte', Icon: Skull, card: 'border-red-500/25 hover:border-red-500/50', pill: 'bg-red-500/15 text-red-400' },
};

function PlayerSide({ player, server, align = 'left', highlight }) {
  const guild = [player.AllianceTag && `[${player.AllianceTag}]`, player.GuildName].filter(Boolean).join(' ');
  return (
    <div className={cn('flex items-center gap-2.5 min-w-0', align === 'right' && 'flex-row-reverse text-right')}>
      <EventItem item={player.Equipment?.MainHand} size={48} />
      <div className="min-w-0">
        <Link
          to={playerPath(server, player.Id)}
          onClick={(e) => e.stopPropagation()}
          className={cn('block font-semibold truncate hover:text-primary hover:underline', highlight && 'text-primary')}
        >
          {player.Name}
        </Link>
        {guild && <p className="text-xs text-muted-foreground truncate">{guild}</p>}
        <p className="text-xs text-muted-foreground">IP {formatNumber(player.AverageItemPower)}</p>
      </div>
    </div>
  );
}

function namesFor(event) {
  const ids = new Set();
  for (const p of [event.Killer, event.Victim]) {
    for (const slot of EQUIP_ORDER) {
      const t = p.Equipment?.[slot]?.Type;
      if (t) ids.add(t.split('@')[0]);
    }
  }
  for (const it of event.Victim.Inventory ?? []) if (it?.Type) ids.add(it.Type.split('@')[0]);
  return [...ids];
}

// Una kill o muerte. `focusId` es el jugador del que se está viendo el killboard.
export function EventCard({ event, server, focusId, now }) {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState(null);
  const kind = event.kind ?? (event.Killer.Id === focusId ? 'kill' : 'death');
  const style = KIND_STYLE[kind];
  const focusPart = kind === 'assist' ? event.Participants?.find((p) => p.Id === focusId) : null;

  useEffect(() => {
    if (!open || names) return;
    itemsByIds(namesFor(event)).then(setNames).catch(() => setNames({}));
  }, [open, names, event]);

  const participants = [...(event.Participants ?? [])].sort((a, b) => (b.DamageDone ?? 0) - (a.DamageDone ?? 0));
  const totalDamage = participants.reduce((s, p) => s + (p.DamageDone ?? 0), 0) || 1;
  const inventory = (event.Victim.Inventory ?? []).filter(Boolean);
  const area = areaLabel(event.KillArea);

  return (
    <div
      className={cn(
        'rounded-xl border bg-card transition-colors',
        style.card,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full text-left grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 p-3"
      >
        <PlayerSide player={event.Killer} server={server} highlight={event.Killer.Id === focusId} />

        <div className="flex flex-col items-center gap-0.5 px-1 text-center">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide',
              style.pill,
            )}
          >
            <style.Icon className="h-3 w-3" />
            {style.label}
          </span>
          <span className="text-sm font-bold text-primary">{formatFame(event.TotalVictimKillFame)}</span>
          {focusPart && (
            <span className="text-[11px] text-sky-400 whitespace-nowrap">
              {focusPart.SupportHealingDone > focusPart.DamageDone
                ? `${formatNumber(focusPart.SupportHealingDone)} cura`
                : `${formatNumber(focusPart.DamageDone)} daño`}
            </span>
          )}
          <span className="text-[11px] text-muted-foreground whitespace-nowrap" title={formatDateTime(event.TimeStamp)}>
            {timeAgo(event.TimeStamp, now)}
          </span>
          <span className="text-[11px] text-muted-foreground whitespace-nowrap inline-flex items-center gap-1">
            <Users className="h-3 w-3" />
            {event.numberOfParticipants ?? participants.length}
            {area && <span className="hidden sm:inline">· {area}</span>}
          </span>
          <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </div>

        <PlayerSide player={event.Victim} server={server} align="right" highlight={event.Victim.Id === focusId} />
      </button>

      {open && (
        <div className="border-t border-border/60 p-3 space-y-4 text-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase text-emerald-400">Asesino · {event.Killer.Name}</p>
              <EquipmentRow equipment={event.Killer.Equipment} names={names} />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase text-red-400">Víctima · {event.Victim.Name}</p>
              <EquipmentRow equipment={event.Victim.Equipment} names={names} />
            </div>
          </div>

          {participants.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Participantes</p>
              <div className="space-y-1">
                {participants.map((p) => (
                  <div key={p.Id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <EventItem item={p.Equipment?.MainHand} size={28} names={names} />
                      <Link
                        to={playerPath(server, p.Id)}
                        className={cn('truncate hover:text-primary hover:underline', p.Id === focusId && 'text-primary font-semibold')}
                      >
                        {p.Name}
                      </Link>
                      {p.GuildName && <span className="text-muted-foreground truncate hidden sm:inline">{p.GuildName}</span>}
                    </div>
                    <div className="w-28 sm:w-40 h-1.5 rounded-full bg-background overflow-hidden">
                      <div className="h-full bg-red-500/70" style={{ width: `${((p.DamageDone ?? 0) / totalDamage) * 100}%` }} />
                    </div>
                    <span className="w-24 text-right text-muted-foreground">
                      {formatNumber(p.DamageDone)} daño
                      {p.SupportHealingDone > 0 && <span className="block text-emerald-400">{formatNumber(p.SupportHealingDone)} cura</span>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {inventory.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Inventario de la víctima</p>
              <div className="flex flex-wrap gap-1">
                {inventory.map((it, i) => (
                  <EventItem key={i} item={it} size={36} names={names} />
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground">{formatDateTime(event.TimeStamp)}</p>
        </div>
      )}
    </div>
  );
}
