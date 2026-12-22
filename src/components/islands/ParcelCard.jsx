import { useState } from 'react';
import { Droplets, Home, PawPrint, Plus, Sprout, Timer, Trash2, Wheat } from 'lucide-react';
import { itemImage } from '@/lib/albion';
import { contentInfo, focusState, isReady, timeLeftLabel } from '@/lib/islands';
import { cn } from '@/lib/utils';

export const PARCEL_CONFIG = {
  FARM:    { label: 'Granja',    icon: Wheat,    bg: 'bg-amber-500/10',   border: 'border-amber-500/25',   text: 'text-amber-400',   activeBorder: 'border-amber-500/50' },
  GARDEN:  { label: 'Jardín',    icon: Sprout,   bg: 'bg-emerald-500/10', border: 'border-emerald-500/25', text: 'text-emerald-400', activeBorder: 'border-emerald-500/50' },
  PASTURE: { label: 'Pasto',     icon: PawPrint, bg: 'bg-sky-500/10',     border: 'border-sky-500/25',     text: 'text-sky-400',     activeBorder: 'border-sky-500/50' },
  CAGE:    { label: 'Criadero',  icon: PawPrint, bg: 'bg-violet-500/10',  border: 'border-violet-500/25',  text: 'text-violet-400',  activeBorder: 'border-violet-500/50' },
  HOUSE:   { label: 'Casa',      icon: Home,     bg: 'bg-zinc-500/10',    border: 'border-zinc-500/25',    text: 'text-zinc-400',    activeBorder: 'border-zinc-500/40' },
};

export const PARCEL_DESC = {
  FARM: 'Semillas de agricultor (zanahoria, trigo, calabaza…)',
  GARDEN: 'Semillas de herborista (agárico, cardo, milenrama…)',
  PASTURE: 'Animales de granja: pollos, cabras, vacas, bueyes, caballos…',
  CAGE: 'Monturas: lobos, osos, jabalíes, salamandras…',
  HOUSE: 'Solo ocupa el espacio, no produce nada',
};

const deleteBtn = 'absolute top-1 right-1 z-30 p-0.5 rounded text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 transition-all';

export function ParcelCard({ position, parcel, now, onAdd, onDelete, onPlant, onHarvest, onFocus, onClear }) {
  const [hovered, setHovered] = useState(false);

  if (!parcel) {
    return (
      <button
        type="button"
        onClick={onAdd}
        className="aspect-square rounded-xl border-2 border-dashed border-border/25 hover:border-primary/40 hover:bg-primary/5 transition-all flex flex-col items-center justify-center gap-1 text-border/50 hover:text-primary/50 group"
      >
        <Plus className="h-4 w-4 sm:h-5 sm:w-5 transition-transform group-hover:scale-110" />
        <span className="text-[9px] text-muted-foreground/40">{position}</span>
      </button>
    );
  }

  const cfg = PARCEL_CONFIG[parcel.parcel_type] ?? PARCEL_CONFIG.HOUSE;
  const TypeIcon = cfg.icon;

  if (parcel.parcel_type === 'HOUSE') {
    return (
      <div className={cn('aspect-square rounded-xl border flex flex-col items-center justify-center gap-1.5 relative group', cfg.bg, cfg.border)}>
        <TypeIcon className={cn('h-5 w-5 sm:h-6 sm:w-6 opacity-70', cfg.text)} />
        <span className={cn('text-[9px] sm:text-[10px] font-medium uppercase tracking-wide opacity-60', cfg.text)}>Casa</span>
        <button type="button" onClick={onDelete} title="Quitar parcela" className={cn(deleteBtn, 'opacity-0 group-hover:opacity-100')}>
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const info = contentInfo(parcel);
  if (!info) {
    const isPlant = parcel.parcel_type === 'FARM' || parcel.parcel_type === 'GARDEN';
    return (
      <div className={cn('aspect-square rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 relative group transition-colors', cfg.bg, cfg.border)}>
        <TypeIcon className={cn('h-5 w-5 opacity-50', cfg.text)} />
        <span className={cn('text-[9px] font-semibold uppercase tracking-wide opacity-50', cfg.text)}>{cfg.label}</span>
        <button
          type="button"
          onClick={onPlant}
          className={cn('text-[10px] font-bold px-2.5 py-1 rounded-lg border border-current/30 transition-all hover:scale-105 hover:bg-current/10 hover:border-current/50', cfg.text)}
        >
          {isPlant ? 'Plantar' : 'Colocar'}
        </button>
        <button type="button" onClick={onDelete} title="Quitar parcela" className={cn(deleteBtn, 'opacity-0 group-hover:opacity-100')}>
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const ready = isReady(parcel, now);
  const focus = focusState(parcel, now);
  const watered = !ready && focus.watered;
  const actionLabel = info.kind === 'crop' ? 'Cosechar' : parcel.phase === 'breeding' ? 'Recoger' : 'Recolectar';

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        'aspect-square rounded-xl border relative overflow-hidden transition-all duration-200',
        ready
          ? 'border-green-500/50 bg-green-500/10 shadow-sm shadow-green-500/15'
          : watered
            ? 'border-sky-400/60 bg-sky-500/10 shadow-sm shadow-sky-500/20'
            : cn(cfg.bg, cfg.activeBorder),
      )}
    >
      <button
        type="button"
        onClick={onClear}
        title="Vaciar parcela"
        className={cn(deleteBtn, hovered ? 'opacity-100' : 'opacity-0')}
      >
        <Trash2 className="h-3 w-3" />
      </button>

      <div className="absolute top-1 left-1.5 z-10 flex items-center gap-0.5">
        <TypeIcon className={cn('h-3 w-3 shrink-0', ready ? 'text-green-400' : cfg.text)} />
        {ready ? (
          <span className="text-[9px] font-bold text-green-400 uppercase tracking-wide">¡Lista!</span>
        ) : watered ? (
          <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-sky-300 bg-sky-500/20 border border-sky-400/40 rounded px-1 py-0.5 leading-none">
            <Droplets className="h-2.5 w-2.5" />
            {focus.max > 1 ? `${focus.count}/${focus.max}` : 'Regado'}
          </span>
        ) : focus.available ? (
          <Droplets className="h-3 w-3 text-sky-400" />
        ) : null}
        {info.badge && !ready && (
          <span className="text-[8px] font-semibold uppercase tracking-wide text-white/60 bg-black/40 rounded px-1 py-0.5 leading-none truncate max-w-[60px]">
            {info.badge}
          </span>
        )}
      </div>

      <div className="absolute inset-0 flex items-center justify-center p-2 pt-5 pb-8">
        <img src={itemImage(info.image, 0, 128)} alt={info.name} className="max-w-full max-h-full object-contain" loading="lazy" />
      </div>

      <div className="absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5">
        <p className="text-[10px] sm:text-[11px] font-semibold text-white leading-tight truncate" title={info.name}>{info.name}</p>
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-medium text-white/50">T{info.tier}</span>
          {!ready && (
            <div className="flex items-center gap-0.5 text-white/60 ml-auto" title={new Date(parcel.ready_at).toLocaleString()}>
              <Timer className="h-2.5 w-2.5" />
              <span className="text-[9px] tabular-nums">{timeLeftLabel(parcel.ready_at, now)}</span>
            </div>
          )}
        </div>
      </div>

      {hovered && (ready || focus.available) && (
        <div className="absolute inset-0 z-20 bg-black/55 flex items-center justify-center">
          {ready ? (
            <button
              type="button"
              onClick={onHarvest}
              className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-green-500/25 border border-green-400/60 text-green-300 hover:bg-green-500/40 active:scale-95 transition-all"
            >
              {actionLabel}
            </button>
          ) : (
            <button
              type="button"
              onClick={onFocus}
              title={`Cuesta ${focus.cost} de foco (sin especialización)`}
              className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-lg bg-sky-500/25 border border-sky-400/60 text-sky-300 hover:bg-sky-500/40 active:scale-95 transition-all"
            >
              <Droplets className="h-3.5 w-3.5" />
              {info.kind === 'crop' ? 'Regar' : 'Alimentar'}
              {focus.bonusPct > 0 && <span className="text-sky-200/80">+{focus.bonusPct}%</span>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
