import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ItemIcon } from './ItemIcon';
import { ItemSelectorDialog } from './ItemSelectorDialog';
import { SLOTS } from '@/lib/albion';

const encCls =
  'h-7 w-14 rounded border border-border bg-background text-xs text-foreground px-1 focus:outline-none focus:ring-1 focus:ring-ring';

// equipment: { slot: { item, enchantment } }. Sin selector de tier: el ítem ya viene en T8.
export function EquipmentBuilder({ equipment, onSelect, onEnchant, onClear }) {
  const [selectorSlot, setSelectorSlot] = useState(null);
  const twoHanded = Boolean(equipment.mainhand?.item?.two_handed);

  return (
    <>
      <div className="space-y-2">
        {SLOTS.map(({ id: slot, label }) => {
          const entry = equipment[slot];
          const item = entry?.item;
          const locked = slot === 'offhand' && twoHanded;
          const maxEnch = item?.max_enchantment ?? 0;

          return (
            <div key={slot} className="rounded-md border border-border bg-card/50 overflow-hidden">
              <div className="flex items-center gap-2 p-2.5 flex-wrap">
                <ItemIcon
                  itemId={locked ? equipment.mainhand?.item?.id : item?.id}
                  tier={item?.tier}
                  slot={slot}
                  enchantment={locked ? 0 : (entry?.enchantment ?? 0)}
                  size={44}
                  locked={locked}
                  onClick={!locked ? () => setSelectorSlot(slot) : undefined}
                  className={!locked && !item ? 'opacity-50' : ''}
                />

                <div className="flex-1 min-w-0" style={{ minWidth: '80px' }}>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {label}
                    {locked && <span className="ml-1 font-normal normal-case tracking-normal">(dos manos)</span>}
                  </p>
                  {!locked && (
                    <p className="text-sm mt-0.5 truncate">
                      {item ? (
                        <span className="text-foreground">{item.name_es ?? item.id}</span>
                      ) : (
                        <span className="text-muted-foreground/60 italic">Sin selección</span>
                      )}
                    </p>
                  )}
                </div>

                {!locked && (
                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    {item && maxEnch > 0 && (
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-[9px] text-muted-foreground">Enc.</span>
                        <select
                          value={entry.enchantment}
                          onChange={(e) => onEnchant(slot, Number(e.target.value))}
                          className={encCls}
                        >
                          {Array.from({ length: maxEnch + 1 }, (_, n) => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setSelectorSlot(slot)}>
                      {item ? 'Cambiar' : 'Seleccionar'}
                    </Button>
                    {item && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Quitar"
                        className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => onClear(slot)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ItemSelectorDialog
        open={!!selectorSlot}
        onOpenChange={(v) => !v && setSelectorSlot(null)}
        slot={selectorSlot}
        selectedBaseId={equipment[selectorSlot]?.item?.base_id}
        onSelect={(item) => onSelect(selectorSlot, item)}
      />
    </>
  );
}
