import { Skull, Swords } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { COMBATS, combatOf, fixedCombat } from '@/lib/albion';
import { selectCls } from './ItemSelectorDialog';
import { cn } from '@/lib/utils';

const STYLE = {
  pvp: { icon: Swords, text: 'text-red-400', on: 'border-red-400/60 bg-red-400/10 text-red-400' },
  pve: { icon: Skull, text: 'text-emerald-400', on: 'border-emerald-400/60 bg-emerald-400/10 text-emerald-400' },
};

// Botones PvP / PvE. Si el contenido solo puede ser uno (ZvZ, Arena, PvE…), queda fijo.
export function CombatField({ meta, onChange }) {
  const fixed = fixedCombat(meta.content_type);
  const value = combatOf(meta);
  return (
    <div className="flex gap-2" role="group" aria-label="PvP o PvE">
      {COMBATS.map((c) => {
        const { icon: Icon, on } = STYLE[c.id];
        const active = value === c.id;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={active}
            disabled={!!fixed && !active}
            title={fixed ? 'Lo define el tipo de contenido' : c.hint}
            onClick={() => !fixed && onChange({ combat: c.id })}
            className={cn(
              'flex-1 h-9 rounded-md border text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors',
              active ? on : 'border-border text-muted-foreground',
              fixed ? 'cursor-default' : 'cursor-pointer hover:border-primary/40',
              fixed && !active && 'opacity-40',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

// Etiqueta para tarjetas y detalle. No sale en el contenido "PvE", que ya lo dice.
export function CombatBadge({ of }) {
  const value = combatOf(of);
  if (!value || of.content_type === 'pve') return null;
  const { icon: Icon, text } = STYLE[value];
  return (
    <Badge variant="outline" className={cn('text-xs gap-1', text)}>
      <Icon className="h-3 w-3" />
      {COMBATS.find((c) => c.id === value).label}
    </Badge>
  );
}

export function CombatFilter({ value, onChange }) {
  return (
    <select aria-label="PvP o PvE" value={value} onChange={(e) => onChange(e.target.value)} className={`${selectCls} h-8`}>
      <option value="">PvP y PvE</option>
      {COMBATS.map((c) => (
        <option key={c.id} value={c.id}>{c.label}</option>
      ))}
    </select>
  );
}
