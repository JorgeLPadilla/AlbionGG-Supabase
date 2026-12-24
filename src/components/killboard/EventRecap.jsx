import { useEffect, useState } from 'react';
import { PlayerLink } from './QuickProfile';
import { Coins, Handshake, Skull, Swords, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { itemsByIds } from '@/lib/catalog';
import { areaLabel, formatDateTime, formatNumber, timeAgo } from '@/lib/killboard';
import { fetchRadarInventory } from '@/lib/radarFeed';
import { cn } from '@/lib/utils';
import { EQUIP_ORDER, GearSlot, EventItem } from './EventItem';
import { SilverValue } from './SilverValue';
import { equipmentItems } from '@/lib/prices';

export const KIND_STYLE = {
  kill: { label: 'Kill', Icon: Swords, card: 'border-emerald-500/25 hover:border-emerald-500/50', pill: 'bg-emerald-500/15 text-emerald-400' },
  assist: { label: 'Asistencia', Icon: Handshake, card: 'border-sky-500/25 hover:border-sky-500/50', pill: 'bg-sky-500/15 text-sky-400' },
  death: { label: 'Muerte', Icon: Skull, card: 'border-red-500/25 hover:border-red-500/50', pill: 'bg-red-500/15 text-red-400' },
};

// Acomodo del equipo como en el personaje del juego.
const DOLL = [
  ['Bag', 'Head', 'Cape'],
  ['MainHand', 'Armor', 'OffHand'],
  ['Potion', 'Shoes', 'Food'],
  [null, 'Mount', null],
];

function itemIds(event) {
  const ids = new Set();
  const add = (t) => t && ids.add(t.split('@')[0]);
  for (const p of [event.Killer, event.Victim, ...(event.Participants ?? [])]) {
    for (const slot of EQUIP_ORDER) add(p.Equipment?.[slot]?.Type);
  }
  for (const it of event.Victim.Inventory ?? []) add(it?.Type);
  return [...ids];
}

function guildLine(p) {
  return [p.AllianceTag && `[${p.AllianceTag}]`, p.GuildName].filter(Boolean).join(' ');
}

const pctText = (pct) => `${pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%`;

// `part` es la entrada del asesino en la lista de participantes, con su daño y curación.
function PaperDoll({ player, server, names, focusId, onNavigate, part, totalDamage }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="text-center min-w-0 max-w-full">
        <PlayerLink
          server={server}
          player={player}
          onClick={onNavigate}
          className={cn(
            'block text-lg font-bold truncate hover:text-primary hover:underline',
            player.Id === focusId && 'text-primary',
          )}
        >
          {player.Name}
        </PlayerLink>
        {guildLine(player) && <p className="text-xs text-muted-foreground truncate">{guildLine(player)}</p>}
        <p className="text-xs text-muted-foreground">IP {formatNumber(player.AverageItemPower)}</p>
        <SilverValue server={server} items={equipmentItems(player.Equipment)} label="Equipo" className="text-xs justify-center" />
        {part && (
          <p className="text-xs mt-0.5">
            <span className="text-red-400">
              {formatNumber(part.DamageDone)} daño <span className="font-semibold">({pctText(((part.DamageDone ?? 0) / totalDamage) * 100)})</span>
            </span>
            {part.SupportHealingDone > 0 && <span className="ml-2 text-emerald-400">{formatNumber(part.SupportHealingDone)} cura</span>}
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {DOLL.flat().map((slot, i) =>
          slot ? (
            <GearSlot key={slot} equipment={player.Equipment} slot={slot} size={64} names={names} />
          ) : (
            <div key={`empty-${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

function ParticipantRow({ p, server, names, totalDamage, focusId, onNavigate }) {
  const pct = ((p.DamageDone ?? 0) / totalDamage) * 100;
  return (
    <div className="rounded-lg border border-border/50 bg-background/30 p-2.5 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <PlayerLink
            server={server}
            player={p}
            onClick={onNavigate}
            className={cn('font-semibold hover:text-primary hover:underline', p.Id === focusId && 'text-primary')}
          >
            {p.Name}
          </PlayerLink>
          <span className="ml-1.5 text-xs text-muted-foreground">IP {formatNumber(p.AverageItemPower)}</span>
          <SilverValue server={server} items={equipmentItems(p.Equipment)} className="ml-2 text-xs" />
          {guildLine(p) && <p className="text-xs text-muted-foreground truncate">{guildLine(p)}</p>}
        </div>
        <div className="text-right text-xs">
          <span className="text-red-400">
            {formatNumber(p.DamageDone)} daño
            <span className="ml-1 font-semibold">({pctText(pct)})</span>
          </span>
          {p.SupportHealingDone > 0 && (
            <span className="ml-2 text-emerald-400">{formatNumber(p.SupportHealingDone)} cura</span>
          )}
        </div>
      </div>
      <div className="h-1 rounded-full bg-background overflow-hidden">
        <div className="h-full bg-red-500/70" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-1">
        {EQUIP_ORDER.map((slot) => (
          <GearSlot key={slot} equipment={p.Equipment} slot={slot} size={40} names={names} />
        ))}
      </div>
    </div>
  );
}

// Recap grande de una kill: equipo completo de asesino y víctima, inventario y participantes.
export function EventRecap({ event, server, focusId, kind, now, open, onOpenChange }) {
  const [names, setNames] = useState(null);
  const [bag, setBag] = useState(null);
  const style = KIND_STYLE[kind];

  // Las kills del recolector vienen sin inventario: se pide al abrir el recap.
  useEffect(() => {
    if (!open || bag || !event.hasInventory) return;
    let alive = true;
    fetchRadarInventory(server, event.EventId).then((items) => alive && setBag(items)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, bag, event, server]);

  useEffect(() => {
    if (!open || names) return;
    itemsByIds(itemIds(event)).then(setNames).catch(() => setNames({}));
  }, [open, names, event]);

  const participants = [...(event.Participants ?? [])].sort((a, b) => (b.DamageDone ?? 0) - (a.DamageDone ?? 0));
  const totalDamage = participants.reduce((s, p) => s + (p.DamageDone ?? 0), 0) || 1;
  // El asesino ya sale arriba con su equipo completo: en la lista solo van los demás.
  const killerPart = participants.find((p) => p.Id === event.Killer.Id);
  const others = participants.filter((p) => p.Id !== event.Killer.Id);
  const inventory = (event.Victim.Inventory ?? bag ?? []).filter(Boolean);
  const count = event.numberOfParticipants || participants.length || 1;
  const fame = event.TotalVictimKillFame ?? 0;
  const area = areaLabel(event.KillArea);
  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogTitle className="flex flex-wrap items-center gap-2 pr-8 text-base">
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold uppercase', style.pill)}>
            <style.Icon className="h-3.5 w-3.5" />
            {style.label}
          </span>
          <span className="font-semibold">
            {event.Killer.Name} <span className="text-muted-foreground font-normal">mató a</span> {event.Victim.Name}
          </span>
        </DialogTitle>

        <div className="mt-5 grid items-center gap-6 md:grid-cols-[1fr_auto_1fr]">
          <PaperDoll player={event.Killer} server={server} names={names} focusId={focusId} onNavigate={close} part={killerPart} totalDamage={totalDamage} />

          <div className="flex flex-col items-center gap-3 text-center order-first md:order-none">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Fama</p>
              <p className="text-2xl font-bold text-primary">{formatNumber(fame)}</p>
              {count > 1 && (
                <p className="text-xs text-muted-foreground">
                  {count} × {formatNumber(Math.round(fame / count))}
                </p>
              )}
            </div>
            <div>
              {/* El número grande es el mismo de la tarjeta: solo el equipo puesto. */}
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Equipo de la víctima</p>
              <SilverValue server={server} items={equipmentItems(event.Victim.Equipment)} full className="text-xl font-bold" />
              {inventory.length > 0 && (
                <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  <p>
                    + inventario <SilverValue server={server} items={inventory} />
                  </p>
                  <p>
                    = total <SilverValue server={server} items={[...equipmentItems(event.Victim.Equipment), ...inventory]} />
                  </p>
                </div>
              )}
            </div>
            <div className="text-xs text-muted-foreground space-y-0.5">
              <p className="font-mono text-sm text-foreground/80">{formatDateTime(event.TimeStamp)}</p>
              <p>{timeAgo(event.TimeStamp, now)}</p>
              <p className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" /> {count} {count === 1 ? 'participante' : 'participantes'}
              </p>
              {area && <p>{area}</p>}
            </div>
          </div>

          <PaperDoll player={event.Victim} server={server} names={names} focusId={focusId} onNavigate={close} />
        </div>

        {inventory.length > 0 && (
          <section className="mt-6 space-y-2">
            <h3 className="flex items-center gap-3 text-sm font-semibold">
              <span className="h-px flex-1 bg-border" />
              <span className="inline-flex items-center gap-1.5">
                <Coins className="h-4 w-4 text-primary" /> Inventario de {event.Victim.Name}
                <SilverValue server={server} items={inventory} className="ml-1 text-xs font-normal" />
              </span>
              <span className="h-px flex-1 bg-border" />
            </h3>
            <div className="flex flex-wrap justify-center gap-1.5">
              {inventory.map((it, i) => (
                <EventItem key={i} item={it} size={56} names={names} />
              ))}
            </div>
          </section>
        )}

        {others.length > 0 && (
          <section className="mt-6 space-y-2">
            <h3 className="text-sm font-semibold">Participantes</h3>
            <div className="grid gap-2 lg:grid-cols-2">
              {others.map((p) => (
                <ParticipantRow
                  key={p.Id}
                  p={p}
                  server={server}
                  names={names}
                  totalDamage={totalDamage}
                  focusId={focusId}
                  onNavigate={close}
                />
              ))}
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
