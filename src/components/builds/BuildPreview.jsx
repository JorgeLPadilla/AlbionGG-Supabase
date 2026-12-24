import { useCallback, useRef, useState } from 'react';
import { ChevronDown, Repeat2 } from 'lucide-react';
import { ItemIcon, ItemTooltip } from './ItemIcon';
import { SPELL_COLORS } from './spellStyles';
import { SLOTS, SLOT_LABEL, SLOT_SPELL_KEYS, SPELL_KEY_ORDER, SPELL_KEY_SHORT, spellImage } from '@/lib/albion';
import { cn } from '@/lib/utils';

// Cuadrícula del inventario del juego (3 columnas × 4 filas).
const GRID_SLOTS = [
  { key: 'bag', col: 1, row: 1 },
  { key: 'head', col: 2, row: 1 },
  { key: 'cape', col: 3, row: 1 },
  { key: 'mainhand', col: 1, row: 2 },
  { key: 'armor', col: 2, row: 2 },
  { key: 'offhand', col: 3, row: 2 },
  { key: 'potion', col: 1, row: 3 },
  { key: 'shoes', col: 2, row: 3 },
  { key: 'food', col: 3, row: 3 },
  { key: 'mount', col: 2, row: 4 },
];

function SpellCircle({ spellId, name, spellKey, size }) {
  const [anchor, setAnchor] = useState(null);
  const ref = useRef(null);
  const colors = SPELL_COLORS[spellKey] ?? SPELL_COLORS.P;
  const label = SPELL_KEY_SHORT[spellKey] ? `${SPELL_KEY_SHORT[spellKey]}.` : spellKey;

  const onEnter = useCallback(() => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setAnchor({ cx: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  }, []);

  return (
    <div className="flex flex-col items-center gap-0.5">
      <div
        ref={ref}
        onMouseEnter={onEnter}
        onMouseLeave={() => setAnchor(null)}
        className={cn(
          'rounded-full border-2 bg-black/60 flex items-center justify-center overflow-hidden shrink-0 cursor-default',
          colors.border,
        )}
        style={{ width: size, height: size }}
      >
        <ItemTooltip text={name} anchor={anchor} />
        <img src={spellImage(spellId, 64)} alt={name ?? ''} className="w-full h-full object-contain p-1" />
      </div>
      <span className="text-[9px] font-semibold text-muted-foreground/70 leading-none">{label}</span>
    </div>
  );
}

// Hechizos elegidos de una pieza, en el orden de las teclas. chosen: { key: spellId }
function Spells({ item, chosen = {}, spellOptions, size }) {
  const names = spellOptions[item.base_id] ?? {};
  const keys = SPELL_KEY_ORDER.filter((k) => chosen[k]);
  if (keys.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {keys.map((k) => (
        <SpellCircle
          key={k}
          spellId={chosen[k]}
          name={names[k]?.find((sp) => sp.id === chosen[k])?.name_es ?? chosen[k]}
          spellKey={k}
          size={size}
        />
      ))}
    </div>
  );
}

const swapCount = (n) => `${n} ${n === 1 ? 'swap' : 'swaps'}`;

// Vista de una build: inventario a la izquierda y, a la derecha, los hechizos de cada pieza
// con sus swaps en un desplegable.
// equipment: { slot: { item, enchantment } } · spells: { slot: { key: spellId } }
// swaps: { slot: [{ item, enchantment, note, spells }] }
export function BuildPreview({ equipment = {}, spells = {}, swaps = {}, spellOptions = {}, compact = false, className }) {
  const [open, setOpen] = useState({}); // ranuras con sus swaps desplegados
  const toggle = (slot) => setOpen((o) => ({ ...o, [slot]: !o[slot] }));

  const twoHanded = Boolean(equipment.mainhand?.item?.two_handed);
  const iconSize = compact ? 48 : 72;
  const pieceIconSize = compact ? 30 : 44;
  const spellSize = compact ? 36 : 52;

  const swapsOf = (slot) => (slot === 'offhand' && twoHanded ? [] : (swaps[slot] ?? []));
  const rows = SLOTS.filter((s) => equipment[s.id]?.item)
    .map((s) => ({
      slot: s.id,
      label: s.label,
      item: equipment[s.id].item,
      chosen: SLOT_SPELL_KEYS[s.id] ? (spells[s.id] ?? {}) : {},
      swaps: swapsOf(s.id),
    }))
    .filter((r) => Object.keys(r.chosen).length > 0 || r.swaps.length > 0);
  const hasSwaps = rows.some((r) => r.swaps.length > 0);

  return (
    <div className={cn(rows.length > 0 && 'flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-8', className)}>
      <div
        className="grid gap-3 shrink-0 mx-auto sm:mx-0"
        style={{ gridTemplateColumns: 'repeat(3, auto)', gridTemplateRows: 'repeat(4, auto)' }}
      >
        {GRID_SLOTS.map(({ key, col, row }) => {
          const locked = key === 'offhand' && twoHanded;
          const entry = locked ? equipment.mainhand : equipment[key];
          const item = entry?.item ?? null;
          const count = item ? swapsOf(key).length : 0;
          return (
            <div key={key} className="relative flex flex-col items-center gap-1 min-w-0" style={{ gridColumn: col, gridRow: row }}>
              <ItemIcon
                itemId={item?.id}
                tier={locked ? null : item?.tier}
                slot={key}
                enchantment={locked ? 0 : (entry?.enchantment ?? 0)}
                size={iconSize}
                tooltip={item?.name_es ?? SLOT_LABEL[key]}
                className={locked ? 'opacity-25' : ''}
              />
              {count > 0 && (
                <button
                  type="button"
                  title={`${open[key] ? 'Ocultar' : 'Ver'} ${swapCount(count)}`}
                  onClick={() => toggle(key)}
                  className="absolute -top-1.5 -right-1.5 z-10 inline-flex cursor-pointer items-center gap-0.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground transition-transform hover:scale-110"
                >
                  <Repeat2 className="h-2.5 w-2.5" />
                  {count}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {rows.length > 0 && (
        <div className="flex-1 min-w-0 space-y-3 sm:space-y-4 sm:border-l sm:border-border/40 sm:pl-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {hasSwaps ? 'Hechizos y swaps' : 'Hechizos'}
          </p>
          {rows.map((r) => (
            <div key={r.slot} className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="shrink-0 opacity-70">
                  <ItemIcon itemId={r.item.id} slot={r.slot} size={pieceIconSize} showTier={false} tooltip={r.item.name_es} />
                </div>
                {Object.keys(r.chosen).length > 0 ? (
                  <Spells item={r.item} chosen={r.chosen} spellOptions={spellOptions} size={spellSize} />
                ) : (
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                )}
                {r.swaps.length > 0 && (
                  <button
                    type="button"
                    aria-expanded={!!open[r.slot]}
                    onClick={() => toggle(r.slot)}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 py-1 pl-1.5 pr-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                  >
                    {r.swaps.map((s) => (
                      <ItemIcon key={s.item.id} itemId={s.item.id} slot={r.slot} size={26} showTier={false} />
                    ))}
                    {r.swaps.length === 1 ? 'Swap' : 'Swaps'}
                    <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open[r.slot] && 'rotate-180')} />
                  </button>
                )}
              </div>

              {open[r.slot] && r.swaps.length > 0 && (
                <div className="divide-y divide-border/40 rounded-lg border-l-2 border-primary bg-primary/5 px-3">
                  {r.swaps.map((s) => (
                    <div key={s.item.id} className="space-y-2 py-2.5">
                      <div className="flex items-center gap-3">
                        <ItemIcon
                          itemId={s.item.id}
                          tier={s.item.tier}
                          slot={r.slot}
                          enchantment={s.enchantment}
                          size={pieceIconSize}
                          tooltip={s.item.name_es}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-tight">{s.item.name_es ?? s.item.id}</p>
                          {s.note && <p className="mt-0.5 text-sm leading-snug text-primary break-words">{s.note}</p>}
                        </div>
                      </div>
                      <Spells item={s.item} chosen={s.spells} spellOptions={spellOptions} size={spellSize} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
