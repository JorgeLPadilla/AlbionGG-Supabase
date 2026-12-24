import { useState } from 'react';
import { PlayerLink } from './QuickProfile';
import { ArrowRight, Maximize2, Users } from 'lucide-react';
import { areaLabel, formatDateTime, formatFame, formatNumber, timeAgo } from '@/lib/killboard';
import { cn } from '@/lib/utils';
import { CaptionedSlot, EQUIP_ORDER } from './EventItem';
import { EventRecap, KIND_STYLE } from './EventRecap';
import { SilverValue } from './SilverValue';
import { equipmentItems } from '@/lib/prices';

function PlayerSide({ player, server, align = 'left', highlight }) {
  const guild = [player.AllianceTag && `[${player.AllianceTag}]`, player.GuildName].filter(Boolean).join(' ');
  return (
    <div className={cn('min-w-0 space-y-1.5', align === 'right' && 'text-right')}>
      <div className="min-w-0">
        <PlayerLink
          server={server}
          player={player}
          onClick={(e) => e.stopPropagation()}
          className={cn('block font-semibold truncate hover:text-primary hover:underline', highlight && 'text-primary')}
        >
          {player.Name}
        </PlayerLink>
        {guild && <p className="text-xs text-muted-foreground truncate">{guild}</p>}
        <p className="text-xs text-muted-foreground">IP {formatNumber(player.AverageItemPower)}</p>
      </div>
      <div className={cn('grid w-fit grid-cols-2 gap-1 sm:grid-cols-5', align === 'right' && 'ml-auto')}>
        {EQUIP_ORDER.map((slot) => (
          <CaptionedSlot key={slot} equipment={player.Equipment} slot={slot} size={48} />
        ))}
      </div>
    </div>
  );
}

// Una kill, asistencia o muerte. `focusId` es el jugador del que se está viendo el killboard.
// Al hacer clic se abre el recap grande.
export function EventCard({ event, server, focusId, rivalId, now }) {
  const [open, setOpen] = useState(false);
  const kind = event.kind ?? (event.Killer.Id === focusId ? 'kill' : 'death');
  const style = KIND_STYLE[kind];
  const focusPart = kind === 'assist' ? event.Participants?.find((p) => p.Id === focusId) : null;
  // En una muerte, quién dio el golpe final no siempre es el rival buscado: se marca en el centro.
  const label = kind === 'death' && rivalId && event.Killer.Id !== rivalId ? 'Muerte · asistió' : style.label;
  const area = areaLabel(event.KillArea);

  return (
    <div className={cn('group rounded-xl border bg-card transition-all hover:-translate-y-0.5 hover:shadow-lg', style.card)}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Ver recap completo"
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
            {label}
          </span>
          {/* Del asesino a la víctima, con el color de lo que fue para el jugador que se está viendo. */}
          <span className={cn('flex w-16 items-center sm:w-28', style.arrow)} title={`${event.Killer.Name} mató a ${event.Victim.Name}`}>
            <span className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-transparent to-current" />
            <ArrowRight className="-ml-2 h-6 w-6 shrink-0" strokeWidth={2.5} />
          </span>
          <span className="text-sm font-bold text-primary" title="Fama">{formatFame(event.TotalVictimKillFame)}</span>
          <SilverValue server={server} items={equipmentItems(event.Victim.Equipment)} label="equipo" className="text-[11px]" />
          {event.Victim.Inventory?.some((it) => it?.Type) && (
            <SilverValue
              server={server}
              items={[...equipmentItems(event.Victim.Equipment), ...event.Victim.Inventory.filter((it) => it?.Type)]}
              label="total"
              className="text-[11px]"
            />
          )}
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
            {event.numberOfParticipants ?? event.Participants?.length ?? 0}
            {area && <span className="hidden sm:inline">· {area}</span>}
          </span>
          <Maximize2 className="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-primary" />
        </div>

        <PlayerSide player={event.Victim} server={server} align="right" highlight={event.Victim.Id === focusId} />
      </button>

      <EventRecap
        event={event}
        server={server}
        focusId={focusId}
        kind={kind}
        now={now}
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}
