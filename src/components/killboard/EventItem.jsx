import { useRef, useState } from 'react';
import { ItemTooltip } from '@/components/builds/ItemIcon';
import { eventItemImage, itemTierLabel } from '@/lib/killboard';
import { cn } from '@/lib/utils';

const QUALITY = { 1: 'Normal', 2: 'Bueno', 3: 'Notable', 4: 'Sobresaliente', 5: 'Obra maestra' };

// Ítem tal como salió en el evento (tier, encantamiento y calidad reales).
// `names` es un mapa opcional { T6_2H_SPEAR: { name_es } } del catálogo.
export function EventItem({ item, size = 44, names, className, ghost = false, showTier = size >= 36 }) {
  const ref = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const [broken, setBroken] = useState(false);

  if (!item?.Type) {
    return (
      <div
        style={{ width: size, height: size }}
        className={cn('rounded-md border border-border/40 bg-background/40', className)}
      />
    );
  }

  const tier = itemTierLabel(item.Type);
  const baseId = item.Type.split('@')[0];
  const name = names?.[baseId]?.name_es || names?.[baseId]?.name_en;
  const tip = ghost
    ? `${name ?? baseId} · arma a dos manos, sin segunda mano`
    : [name ?? baseId, tier, QUALITY[item.Quality]].filter(Boolean).join(' · ') + (item.Count > 1 ? ` ×${item.Count}` : '');

  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setAnchor({ cx: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  };

  return (
    <div
      ref={ref}
      onMouseEnter={show}
      onMouseLeave={() => setAnchor(null)}
      style={{ width: size, height: size }}
      className={cn('relative shrink-0', className)}
    >
      <img
        src={eventItemImage(item, size > 56 ? 128 : 80)}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn('h-full w-full object-contain', ghost && 'opacity-30', broken && 'invisible')}
        draggable={false}
      />
      {broken && (
        <div className="absolute inset-1 flex items-center justify-center rounded-md border border-border/60 bg-background/60 text-[9px] text-muted-foreground">
          ?
        </div>
      )}
      {showTier && !ghost && tier && (
        <span
          className={cn(
            'absolute top-0.5 left-0.5 rounded bg-black/70 px-1 font-bold leading-tight text-white',
            size > 50 ? 'text-[11px]' : 'text-[9px]',
          )}
        >
          {tier.slice(1)}
        </span>
      )}
      {!ghost && item.Count > 1 && (
        <span className={cn("absolute bottom-0 right-0.5 font-bold text-white drop-shadow", size > 50 ? "text-xs" : "text-[10px]")}>{item.Count}</span>
      )}
      <ItemTooltip text={tip} anchor={anchor} />
    </div>
  );
}

export const EQUIP_ORDER = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Bag', 'Mount', 'Food', 'Potion'];

const isTwoHanded = (item) => /^T\d_2H_/.test(item?.Type ?? '');

// Ranura del equipo lista para pintar. Si el arma es a dos manos y no hay segunda mano,
// se repite el arma atenuada para que se vea que esa ranura está bloqueada.
export function GearSlot({ equipment, slot, size, names }) {
  const item = equipment?.[slot];
  if (slot === 'OffHand' && !item?.Type && isTwoHanded(equipment?.MainHand)) {
    return <EventItem item={equipment.MainHand} size={size} names={names} ghost />;
  }
  return <EventItem item={item} size={size} names={names} />;
}

export function EquipmentRow({ equipment, names, size = 40 }) {
  return (
    <div className="flex flex-wrap gap-1">
      {EQUIP_ORDER.map((slot) => (
        <GearSlot key={slot} equipment={equipment} slot={slot} size={size} names={names} />
      ))}
    </div>
  );
}
