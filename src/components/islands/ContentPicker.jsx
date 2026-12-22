import { useMemo, useState } from 'react';
import { Droplets, Search, Timer } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { itemImage, norm } from '@/lib/albion';
import { fmtDuration, optionsFor } from '@/lib/islands';
import { cn } from '@/lib/utils';

// Lista de semillas o animales que caben en un tipo de parcela.
export function ContentPicker({ parcelType, value, onChange }) {
  const [q, setQ] = useState('');
  const options = useMemo(() => optionsFor(parcelType), [parcelType]);
  const shown = options.filter((o) => !q || norm(`${o.name} ${o.sub}`).includes(norm(q)));

  return (
    <div className="space-y-2">
      {options.length > 8 && (
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className="pl-8 h-8 text-sm" />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[50vh] overflow-y-auto pr-1">
        {shown.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => onChange(o)}
            className={cn(
              'flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors',
              value?.key === o.key ? 'border-primary bg-primary/10' : 'border-border/50 hover:border-primary/40 hover:bg-white/5',
            )}
          >
            <img src={itemImage(o.image, 0, 64)} alt="" className="h-9 w-9 shrink-0 object-contain" loading="lazy" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium leading-tight truncate">{o.name}</p>
              <p className="text-[11px] text-muted-foreground truncate">{o.sub}</p>
              <p className="text-[10px] text-muted-foreground/80 flex items-center gap-2 mt-0.5">
                <span>T{o.tier}</span>
                <span className="inline-flex items-center gap-0.5"><Timer className="h-2.5 w-2.5" />{fmtDuration(o.mins)}</span>
                {o.focus?.bonusPct > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-sky-400/80">
                    <Droplets className="h-2.5 w-2.5" />+{o.focus.bonusPct}%{o.focus.maxCycles > 1 ? ` ×${o.focus.maxCycles}` : ''}
                  </span>
                )}
              </p>
            </div>
          </button>
        ))}
        {!shown.length && <p className="text-sm text-muted-foreground col-span-full py-4 text-center">Nada coincide.</p>}
      </div>
    </div>
  );
}
