import { useCallback, useRef, useState } from 'react';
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
        className={cn('rounded-full border-2 bg-black/60 flex items-center justify-center overflow-hidden shrink-0 cursor-default', colors.border)}
        style={{ width: size, height: size }}
      >
        <ItemTooltip text={name} anchor={anchor} />
        <img src={spellImage(spellId, 64)} alt={name ?? ''} className="w-full h-full object-contain p-1" />
      </div>
      <span className="text-[9px] font-semibold text-muted-foreground/70 leading-none">{label}</span>
    </div>
  );
}

// Vista de una build: inventario a la izquierda y hechizos elegidos a la derecha.
// equipment: { slot: { item, enchantment } } · spells: { slot: { key: spellId } }
export function BuildPreview({ equipment = {}, spells = {}, spellOptions = {}, compact = false, className }) {
  const twoHanded = Boolean(equipment.mainhand?.item?.two_handed);
  const iconSize = compact ? 48 : 72;
  const pieceIconSize = compact ? 30 : 44;
  const spellSize = compact ? 36 : 52;

  const groups = SLOTS.filter((s) => SLOT_SPELL_KEYS[s.id] && spells[s.id] && Object.keys(spells[s.id]).length && equipment[s.id]?.item).map(
    (s) => {
      const item = equipment[s.id].item;
      const names = spellOptions[item.base_id] ?? {};
      return {
        slot: s.id,
        item,
        spells: SPELL_KEY_ORDER.filter((k) => spells[s.id][k]).map((k) => ({
          key: k,
          id: spells[s.id][k],
          name: names[k]?.find((sp) => sp.id === spells[s.id][k])?.name_es ?? spells[s.id][k],
        })),
      };
    },
  );
  const hasSpells = groups.length > 0;

  return (
    <div className={cn(hasSpells ? 'flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-8' : '', className)}>
      <div
        className="grid gap-3 shrink-0 mx-auto sm:mx-0"
        style={{ gridTemplateColumns: 'repeat(3, auto)', gridTemplateRows: 'repeat(4, auto)' }}
      >
        {GRID_SLOTS.map(({ key, col, row }) => {
          const locked = key === 'offhand' && twoHanded;
          const entry = locked ? equipment.mainhand : equipment[key];
          const item = entry?.item ?? null;
          return (
            <div key={key} className="flex flex-col items-center gap-1 min-w-0" style={{ gridColumn: col, gridRow: row }}>
              <ItemIcon
                itemId={item?.id}
                tier={locked ? null : item?.tier}
                slot={key}
                enchantment={locked ? 0 : (entry?.enchantment ?? 0)}
                size={iconSize}
                tooltip={item?.name_es ?? SLOT_LABEL[key]}
                className={locked ? 'opacity-25' : ''}
              />
            </div>
          );
        })}
      </div>

      {hasSpells && (
        <div className="flex-1 min-w-0 space-y-3 sm:space-y-4 sm:border-l sm:border-border/40 sm:pl-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hechizos</p>
          {groups.map((g) => (
            <div key={g.slot} className="flex items-center gap-3">
              <div className="shrink-0 opacity-70">
                <ItemIcon itemId={g.item.id} slot={g.slot} size={pieceIconSize} showTier={false} tooltip={g.item.name_es} />
              </div>
              <div className="flex flex-wrap gap-2">
                {g.spells.map((sp) => (
                  <SpellCircle key={sp.key} spellId={sp.id} name={sp.name} spellKey={sp.key} size={spellSize} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
