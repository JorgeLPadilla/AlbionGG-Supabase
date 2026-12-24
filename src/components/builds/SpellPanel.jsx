import { ItemIcon } from './ItemIcon';
import { SPELL_COLORS } from './spellStyles';
import { SLOTS, SLOT_SPELL_KEYS, SPELL_KEY_ORDER, SPELL_KEY_SHORT, spellImage } from '@/lib/albion';

function SpellButton({ spell, spellKey, selected, onClick }) {
  const colors = SPELL_COLORS[spellKey] ?? SPELL_COLORS.P;
  return (
    <div className="relative group/spell">
      <button
        type="button"
        onClick={onClick}
        className={`relative h-14 w-14 sm:h-11 sm:w-11 rounded-full border-2 transition-all duration-100 bg-black/50 flex items-center justify-center overflow-hidden ${
          selected ? `${colors.sel} ring-2 scale-110 opacity-100` : `${colors.idle} opacity-45 hover:opacity-95 hover:scale-105`
        }`}
      >
        <span className={`text-[9px] sm:text-[8px] font-bold ${colors.text}`}>{SPELL_KEY_SHORT[spellKey] ?? spellKey}</span>
        <img
          src={spellImage(spell.id, 64)}
          alt={spell.name_es ?? spell.id}
          loading="lazy"
          className="absolute inset-0 w-full h-full object-contain"
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
      </button>
      <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 whitespace-nowrap rounded bg-card border border-border px-1.5 py-0.5 text-[10px] text-foreground opacity-0 group-hover/spell:opacity-100 transition-opacity z-50">
        {spell.name_es ?? spell.id}
      </span>
    </div>
  );
}

// Selección de hechizos por pieza, con círculos de color por tecla.
// spells: { slot: { key: spellId } } · spellOptions: { base_id: { key: [spell] } }
export function SpellPanel({ equipment, spells, swaps = {}, spellOptions, onToggle, onToggleSwap }) {
  // Cada pieza con hechizos y, debajo, sus swaps.
  const pieces = SLOTS.filter((s) => SLOT_SPELL_KEYS[s.id] && equipment[s.id]?.item).flatMap(({ id: slot, label }) => [
    {
      key: slot,
      slot,
      label,
      item: equipment[slot].item,
      chosen: spells[slot] ?? {},
      toggle: (k, id) => onToggle(slot, k, id),
    },
    ...(swaps[slot] ?? []).map((s, i) => ({
      key: `${slot}-${s.item.id}`,
      slot,
      label: `${label} · swap ${i + 1}`,
      item: s.item,
      chosen: s.spells,
      toggle: (k, id) => onToggleSwap(slot, i, k, id),
    })),
  ]);

  if (pieces.length === 0) {
    return <p className="text-sm text-muted-foreground italic">Equipa un arma o armadura para elegir sus hechizos.</p>;
  }

  return (
    <div className="space-y-1">
      {pieces.map(({ key, slot, label, item, chosen, toggle }) => {
        const options = spellOptions[item.base_id];
        const keys = SPELL_KEY_ORDER.filter((k) => SLOT_SPELL_KEYS[slot].includes(k) && options?.[k]?.length);
        const selectedCount = Object.keys(chosen).length;

        return (
          <div key={key} className="rounded border border-border/70 overflow-hidden">
            <div className="flex items-center gap-2.5 px-3 py-2 bg-muted/20 flex-wrap">
              <ItemIcon itemId={item.id} slot={slot} size={32} showTier={false} />
              <div className="shrink-0 min-w-0" style={{ width: '9rem' }}>
                <p className="text-xs font-semibold text-foreground leading-tight">{label}</p>
                <p className="text-[10px] text-muted-foreground truncate">{item.name_es}</p>
              </div>
              {selectedCount > 0 && (
                <span className="shrink-0 text-[10px] font-semibold text-muted-foreground/60">
                  {selectedCount} seleccionado{selectedCount !== 1 ? 's' : ''}
                </span>
              )}
              <div className="flex gap-1.5 flex-1 flex-wrap min-w-0">
                {SPELL_KEY_ORDER.filter((k) => chosen[k]).map((k) => {
                  const spell = options?.[k]?.find((s) => s.id === chosen[k]);
                  const colors = SPELL_COLORS[k] ?? SPELL_COLORS.P;
                  return (
                    <div key={k} className="relative group/sel shrink-0">
                      <div className={`h-9 w-9 rounded-full border-2 bg-black/50 flex items-center justify-center overflow-hidden ${colors.sel}`}>
                        <img src={spellImage(chosen[k], 64)} alt="" className="w-full h-full object-contain p-0.5" />
                      </div>
                      <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 whitespace-nowrap rounded bg-card border border-border px-1.5 py-0.5 text-[10px] text-foreground opacity-0 group-hover/sel:opacity-100 transition-opacity z-50">
                        {spell?.name_es ?? chosen[k]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {!options && <p className="px-3 py-3 border-t border-border/50 text-xs text-muted-foreground">Cargando hechizos…</p>}
            {options && keys.length === 0 && (
              <p className="px-3 py-3 border-t border-border/50 text-xs text-muted-foreground">Este ítem no tiene hechizos para elegir.</p>
            )}
            {keys.length > 0 && (
              <div className="px-3 py-3 border-t border-border/50 space-y-2.5">
                {keys.map((k) => (
                  <div key={k} className="flex items-center gap-2.5">
                    <span className={`text-[10px] sm:text-[9px] font-bold w-7 sm:w-6 shrink-0 text-right ${(SPELL_COLORS[k] ?? SPELL_COLORS.P).text}`}>
                      {SPELL_KEY_SHORT[k] ?? k}
                    </span>
                    <div className="flex flex-wrap gap-2 sm:gap-1.5">
                      {options[k].map((spell) => (
                        <SpellButton
                          key={spell.id}
                          spell={spell}
                          spellKey={k}
                          selected={chosen[k] === spell.id}
                          onClick={() => toggle(k, spell.id)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
