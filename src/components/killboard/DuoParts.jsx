import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const PRESETS = [
  { id: 'all', label: 'Todos los dúos' },
  { id: 'healer', label: 'DPS + healer' },
  { id: 'oneshot', label: 'Combo oneshot' },
];

const TAG = {
  healer: { label: 'DPS + healer', cls: 'border-emerald-500/40 text-emerald-400' },
  oneshot: { label: 'Oneshot', cls: 'border-orange-500/40 text-orange-400' },
};

export function TagBadges({ tags }) {
  return (tags ?? []).map((t) =>
    TAG[t] ? (
      <Badge key={t} variant="outline" className={cn('text-[10px] px-1.5', TAG[t].cls)}>
        {TAG[t].label}
      </Badge>
    ) : null,
  );
}

// Botones de pestaña como los del killboard.
// `news`: cuántos nuevos sin ver hay en cada opción.
export function Segmented({ options, value, onChange, counts, news }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg border border-border p-1 bg-card">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            'px-3 py-1 rounded-md text-sm transition-colors',
            value === o.id ? 'bg-primary/15 text-primary font-semibold' : 'text-muted-foreground hover:text-foreground hover:bg-accent',
          )}
        >
          {o.label}
          {counts?.[o.id] != null && ` (${counts[o.id]})`}
          {news?.[o.id] > 0 && value !== o.id && (
            <span className="ml-1.5 animate-pulse rounded bg-emerald-400 px-1.5 text-[11px] font-bold text-black">
              {news[o.id]} {news[o.id] === 1 ? 'nuevo' : 'nuevos'}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
