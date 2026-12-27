import { useRef, useState } from 'react';
import { ItemTooltip, tooltipAnchor } from '@/components/builds/ItemIcon';
import { eventItemImage, itemTierLabel } from '@/lib/killboard';
import { itemName, useItemNames } from '@/lib/itemNames';
import { cn } from '@/lib/utils';

const QUALITY = { 1: 'Normal', 2: 'Bueno', 3: 'Notable', 4: 'Sobresaliente', 5: 'Obra maestra' };

// Ítem tal como salió en el evento (tier, encantamiento y calidad reales).
// `names` es un mapa opcional { T6_2H_SPEAR: { name_es } } del catálogo.
// `fluid`: dentro de una fila flex, se encoge para que quepan todos; `size` es entonces el máximo.
export function EventItem({ item, size = 44, names, className, ghost = false, showTier = size >= 36, fluid = false }) {
  const box = fluid ? { flex: '1 1 0', minWidth: 0, maxWidth: size, aspectRatio: '1' } : { width: size, height: size };
  const ref = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const [broken, setBroken] = useState(false);
  useItemNames(!!anchor);

  if (!item?.Type) {
    return (
      <div
        style={box}
        className={cn('rounded-md border border-border/40 bg-background/40', className)}
      />
    );
  }

  const tier = itemTierLabel(item.Type);
  const baseId = item.Type.split('@')[0];
  const name = names?.[baseId]?.name_es || names?.[baseId]?.name_en || itemName(baseId) || 'Ítem sin nombre';
  const tip = ghost
    ? `${name} · arma a dos manos, sin segunda mano`
    : [name, tier, QUALITY[item.Quality]].filter(Boolean).join(' · ') + (item.Count > 1 ? ` ×${item.Count}` : '');

  const show = () => {
    if (ref.current) setAnchor(tooltipAnchor(ref.current));
  };

  return (
    <div
      ref={ref}
      onMouseEnter={show}
      onMouseLeave={() => setAnchor(null)}
      style={box}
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
      <ItemTooltip text={tip} anchor={anchor} onClose={() => setAnchor(null)} />
    </div>
  );
}

export const EQUIP_ORDER = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Bag', 'Mount', 'Food', 'Potion'];

const isTwoHanded = (item) => /^T\d_2H_/.test(item?.Type ?? '');

// Ranura del equipo lista para pintar. Si el arma es a dos manos y no hay segunda mano,
// se repite el arma atenuada para que se vea que esa ranura está bloqueada.
export function GearSlot({ equipment, slot, size, names, showTier, fluid, className }) {
  const item = equipment?.[slot];
  if (slot === 'OffHand' && !item?.Type && isTwoHanded(equipment?.MainHand)) {
    return <EventItem item={equipment.MainHand} size={size} names={names} fluid={fluid} className={className} ghost />;
  }
  return <EventItem item={item} size={size} names={names} showTier={showTier} fluid={fluid} className={className} />;
}

// Ranura con el tier debajo en vez de encima, para íconos chicos donde la etiqueta taparía la imagen.
export function CaptionedSlot({ equipment, slot, size, fluid }) {
  const tier = itemTierLabel(equipment?.[slot]?.Type);
  return (
    <span className="flex shrink-0 flex-col items-center" style={fluid ? { flex: '1 1 0', minWidth: 0, maxWidth: size } : undefined}>
      <span className="flex w-full justify-center">
        <GearSlot equipment={equipment} slot={slot} size={size} showTier={false} fluid={fluid} />
      </span>
      <span className="h-3 text-[11px] font-bold leading-3 text-foreground/90">{tier?.slice(1)}</span>
    </span>
  );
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
