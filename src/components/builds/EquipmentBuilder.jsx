import { useMemo, useState } from 'react';
import { Plus, Repeat2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ItemIcon } from './ItemIcon';
import { ItemSelectorDialog } from './ItemSelectorDialog';
import { MAX_SWAPS, SLOTS, SLOT_LABEL, SWAP_SLOTS } from '@/lib/albion';

const encCls =
  'h-7 w-14 rounded border border-border bg-background text-xs text-foreground px-1 focus:outline-none focus:ring-1 focus:ring-ring';

function EnchantSelect({ value, max, onChange }) {
  return (
    <select aria-label="Encantamiento" value={value} onChange={(e) => onChange(Number(e.target.value))} className={encCls}>
      {Array.from({ length: max + 1 }, (_, n) => (
        <option key={n} value={n}>{n}</option>
      ))}
    </select>
  );
}

// equipment: { slot: { item, enchantment } } · swaps: { slot: [{ item, enchantment, note }] }. Sin selector de tier: el ítem ya viene en T8.
export function EquipmentBuilder({ equipment, swaps, onSelect, onEnchant, onClear, onSwapSelect, onSwapChange, onSwapRemove }) {
  // Qué se está eligiendo: { slot, swap } con swap = null (principal) o la posición del swap.
  // Se conserva al cerrar para que la ventana no cambie de contenido mientras se va.
  const [picker, setPicker] = useState({ slot: null, swap: null });
  const [picking, setPicking] = useState(false);
  const setSelectorSlot = (slot, swap = null) => {
    setPicker({ slot, swap });
    setPicking(true);
  };
  // Las piezas ya usadas en la ranura no se ofrecen otra vez.
  const exclude = useMemo(() => {
    const used = (swaps[picker.slot] ?? []).filter((_, i) => i !== picker.swap).map((s) => s.item.base_id);
    if (picker.swap !== null) used.push(equipment[picker.slot]?.item?.base_id);
    return used;
  }, [picker, swaps, equipment]);
  const current = picker.swap === null ? equipment[picker.slot] : swaps[picker.slot]?.[picker.swap];
  const twoHanded = Boolean(equipment.mainhand?.item?.two_handed);

  return (
    <>
      <div className="space-y-2">
        {SLOTS.map(({ id: slot, label }) => {
          const entry = equipment[slot];
          const item = entry?.item;
          const locked = slot === 'offhand' && twoHanded;
          const maxEnch = item?.max_enchantment ?? 0;
          const slotSwaps = locked ? [] : (swaps[slot] ?? []);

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
                        <EnchantSelect value={entry.enchantment} max={maxEnch} onChange={(v) => onEnchant(slot, v)} />
                      </div>
                    )}
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setSelectorSlot(slot)}>
                      {item ? 'Cambiar' : 'Seleccionar'}
                    </Button>
                    {item && SWAP_SLOTS.has(slot) && slotSwaps.length < MAX_SWAPS && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs gap-1"
                        title={`Agregar una alternativa (hasta ${MAX_SWAPS})`}
                        onClick={() => setSelectorSlot(slot, slotSwaps.length)}
                      >
                        <Plus className="h-3 w-3" />
                        Swap
                      </Button>
                    )}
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

              {slotSwaps.map((swap, i) => (
                <div key={swap.item.id} className="swap-row flex items-center gap-2 flex-wrap border-t border-border/60 bg-muted/10 py-2 pr-2.5 pl-6">
                  <Repeat2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <ItemIcon
                    itemId={swap.item.id}
                    tier={swap.item.tier}
                    slot={slot}
                    enchantment={swap.enchantment}
                    size={36}
                    onClick={() => setSelectorSlot(slot, i)}
                  />
                  <div className="flex-1 min-w-[180px] space-y-1">
                    <p className="text-xs font-medium truncate">{swap.item.name_es ?? swap.item.id}</p>
                    <Input
                      aria-label="Motivo del swap"
                      placeholder="¿Cuándo usarlo? Ej. contra mucho control"
                      maxLength={200}
                      className="h-7 text-xs"
                      value={swap.note}
                      onChange={(e) => onSwapChange(slot, i, { note: e.target.value })}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    {swap.item.max_enchantment > 0 && (
                      <EnchantSelect
                        value={swap.enchantment}
                        max={swap.item.max_enchantment}
                        onChange={(enchantment) => onSwapChange(slot, i, { enchantment })}
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Quitar swap"
                      className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => onSwapRemove(slot, i)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <ItemSelectorDialog
        open={picking}
        onOpenChange={setPicking}
        slot={picker.slot}
        title={picker.swap === null ? undefined : `Swap de ${SLOT_LABEL[picker.slot]}`}
        selectedBaseId={current?.item?.base_id}
        exclude={exclude}
        onSelect={(item) => (picker.swap === null ? onSelect(picker.slot, item) : onSwapSelect(picker.slot, picker.swap, item))}
      />
    </>
  );
}
