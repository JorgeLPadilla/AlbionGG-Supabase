import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Map as MapIcon, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { norm } from '@/lib/albion';
import { cn } from '@/lib/utils';
import MAPS from '@/data/avalonMaps.json';

// Íconos del AlbionGG original (public/icons/avalon).
const ICONS = {
  GREEN: { file: 'V', label: 'Cofre verde' },
  BLUE: { file: 'T', label: 'Cofre azul' },
  GOLD: { file: 'Z', label: 'Cofre dorado' },
  HIDE: { file: 'P', label: 'Piel' },
  ORE: { file: 'K', label: 'Mineral' },
  ROCK: { file: 'S', label: 'Piedra' },
  LOGS: { file: 'W', label: 'Madera' },
  COTTON: { file: 'M', label: 'Fibra' },
  DUNGEON: { file: 'D', label: 'Mazmorra' },
};
const CHESTS = ['GREEN', 'BLUE', 'GOLD'];
const RESOURCES = ['HIDE', 'ORE', 'ROCK', 'LOGS', 'COTTON', 'DUNGEON'];
const FILTER_KEYS = [...CHESTS, ...RESOURCES];
const TIERS = [4, 6, 8];
const PAGE_SIZE = 12;

const TIER_COLOR = {
  4: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  6: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  8: 'bg-white/10 text-white border-white/30',
};

const imgSrc = (m) => (m.img ? `/img_avalonmap/${encodeURIComponent(m.img)}` : null);
// Para buscar ignorando guiones, espacios y acentos: "cieitos avioaum" encuentra "Cieitos-Avioaum".
const searchKey = (s) => norm(s).replace(/[^a-z0-9]/g, '');
const INDEX = MAPS.map((m) => ({ ...m, key: searchKey(m.name) }));

function Icon({ k, count, size }) {
  const ic = ICONS[k];
  return (
    <div className="relative shrink-0" title={count > 1 ? `${ic.label} ×${count}` : ic.label}>
      <img src={`/icons/avalon/${ic.file}.png`} alt={ic.label} style={{ width: size, height: size }} className="object-contain" />
      {count > 1 && (
        <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 flex items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground leading-none">
          {count}
        </span>
      )}
    </div>
  );
}

function IconRow({ icons, size = 28 }) {
  const chests = CHESTS.filter((k) => icons[k]);
  const res = RESOURCES.filter((k) => icons[k]);
  if (!chests.length && !res.length) return <p className="text-xs text-muted-foreground">Sin datos de recursos</p>;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chests.map((k) => <Icon key={k} k={k} count={icons[k]} size={size} />)}
      {chests.length > 0 && res.length > 0 && <div className="w-px h-5 bg-border/60 mx-1" />}
      {res.map((k) => <Icon key={k} k={k} count={icons[k]} size={size} />)}
    </div>
  );
}

function TierBadge({ tier, className }) {
  return (
    <span className={cn('font-bold rounded border backdrop-blur-sm', TIER_COLOR[tier] ?? 'bg-muted border-border', className)}>
      T{tier}
    </span>
  );
}

function NoImage({ big }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2 text-muted-foreground/40', big ? 'py-28' : 'absolute inset-0')}>
      <MapIcon className={big ? 'h-16 w-16' : 'h-8 w-8'} />
      <span className="text-xs font-medium">Sin imagen</span>
    </div>
  );
}

function MapCard({ map, onOpen }) {
  const [broken, setBroken] = useState(false);
  const src = imgSrc(map);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group text-left rounded-xl border border-border bg-card/60 overflow-hidden hover:border-primary/50 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/10 transition-all"
    >
      <div className="relative aspect-video bg-muted/30 overflow-hidden">
        {src && !broken ? (
          <img
            src={src}
            alt={map.name}
            loading="lazy"
            onError={() => setBroken(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <NoImage />
        )}
        <TierBadge tier={map.tier} className="absolute top-2 left-2 text-[11px] px-1.5 py-0.5" />
      </div>
      <div className="px-3 py-3 space-y-2.5">
        <p className="text-sm font-semibold leading-tight truncate group-hover:text-primary transition-colors" title={map.name}>
          {map.name}
        </p>
        <IconRow icons={map.icons} size={28} />
      </div>
    </button>
  );
}

function Pagination({ page, total, onChange }) {
  if (total <= 1) return null;
  const btn = 'h-8 min-w-8 px-2 rounded-md text-sm font-medium transition-colors';
  return (
    <div className="flex items-center justify-center gap-1 pt-2 flex-wrap">
      <button type="button" onClick={() => onChange(page - 1)} disabled={page === 0} className={cn(btn, 'border border-border text-muted-foreground hover:text-foreground disabled:opacity-30')}>
        ← Anterior
      </button>
      {Array.from({ length: total }, (_, i) => {
        const show = i === 0 || i === total - 1 || Math.abs(i - page) <= 1;
        if (!show) return i === 1 || i === total - 2 ? <span key={i} className="px-1 text-muted-foreground/50">…</span> : null;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onChange(i)}
            className={cn(btn, i === page ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-white/5')}
          >
            {i + 1}
          </button>
        );
      })}
      <button type="button" onClick={() => onChange(page + 1)} disabled={page === total - 1} className={cn(btn, 'border border-border text-muted-foreground hover:text-foreground disabled:opacity-30')}>
        Siguiente →
      </button>
    </div>
  );
}

export default function AvalonMapsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [tier, setTier] = useState(Number(params.get('t')) || null);
  const [res, setRes] = useState(() => new Set((params.get('r') || '').split(',').filter((k) => ICONS[k])));
  const [page, setPage] = useState(0);
  const [openName, setOpenName] = useState(params.get('mapa'));
  const [broken, setBroken] = useState(false);

  // Guarda los filtros y el mapa abierto en la URL, para poder compartir el enlace.
  useEffect(() => {
    const p = {};
    if (search.trim()) p.q = search.trim();
    if (tier) p.t = String(tier);
    if (res.size) p.r = [...res].join(',');
    if (openName) p.mapa = openName;
    setParams(p, { replace: true });
  }, [search, tier, res, openName, setParams]);

  const filtered = useMemo(() => {
    const q = searchKey(search);
    return INDEX.filter((m) => {
      if (tier && m.tier !== tier) return false;
      if (q && !m.key.includes(q)) return false;
      for (const k of res) if (!m.icons[k]) return false;
      return true;
    });
  }, [search, tier, res]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const safePage = Math.min(page, Math.max(0, totalPages - 1));
  const shown = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const hasFilters = !!search || !!tier || res.size > 0;

  const openIdx = openName ? filtered.findIndex((m) => m.name === openName) : -1;
  const selected = openIdx >= 0 ? filtered[openIdx] : openName ? INDEX.find((m) => m.name === openName) : null;

  const go = useCallback(
    (delta) => {
      if (openIdx < 0 || !filtered.length) return;
      const next = (openIdx + delta + filtered.length) % filtered.length;
      setBroken(false);
      setOpenName(filtered[next].name);
    },
    [openIdx, filtered]
  );

  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, go]);

  const reset = () => setPage(0);
  const toggleRes = (k) => {
    setRes((prev) => {
      const n = new Set(prev);
      n.has(k) ? n.delete(k) : n.add(k);
      return n;
    });
    reset();
  };
  const clearAll = () => {
    setSearch('');
    setTier(null);
    setRes(new Set());
    reset();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Caminos de Ávalon</h1>
        <p className="text-sm text-muted-foreground">
          {MAPS.length} mapas con sus cofres, recursos y mazmorras. Busca el nombre que te salió en el portal.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            autoFocus
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              reset();
            }}
            placeholder="Buscar mapa… (ej. cieitos avioaum)"
            className="pl-9 pr-8"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                reset();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              title="Borrar búsqueda"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground font-medium">Tier</span>
          {TIERS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTier(tier === t ? null : t);
                reset();
              }}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-semibold border transition-colors',
                tier === t ? TIER_COLOR[t] : 'border-border text-muted-foreground hover:text-foreground hover:border-primary/40'
              )}
            >
              T{t}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-muted-foreground font-medium mr-1">Debe tener</span>
          {FILTER_KEYS.map((k) => {
            const active = res.has(k);
            return (
              <button
                key={k}
                type="button"
                onClick={() => toggleRes(k)}
                title={ICONS[k].label}
                className={cn(
                  'h-9 w-9 rounded-lg border flex items-center justify-center transition-colors',
                  active ? 'bg-primary/15 border-primary/60 ring-1 ring-primary/40' : 'border-border hover:border-primary/40 hover:bg-white/5'
                )}
              >
                <img src={`/icons/avalon/${ICONS[k].file}.png`} alt={ICONS[k].label} className="h-6 w-6 object-contain" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3 -mt-1">
        <p className="text-xs text-muted-foreground">
          {filtered.length} resultado{filtered.length !== 1 ? 's' : ''}
        </p>
        {hasFilters && (
          <button type="button" onClick={clearAll} className="text-xs text-primary hover:underline">
            Limpiar filtros
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
          <MapIcon className="h-10 w-10 opacity-20" />
          <p className="text-sm">Sin resultados</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
            {shown.map((m) => (
              <MapCard
                key={`${m.name}-${m.tier}`}
                map={m}
                onOpen={() => {
                  setBroken(false);
                  setOpenName(m.name);
                }}
              />
            ))}
          </div>
          <Pagination
            page={safePage}
            total={totalPages}
            onChange={(p) => {
              setPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </>
      )}

      <Dialog open={!!selected} onOpenChange={(v) => !v && setOpenName(null)}>
        <DialogContent className="max-w-4xl p-0 overflow-hidden">
          {selected && (
            <>
              <div className="relative bg-black/40">
                {imgSrc(selected) && !broken ? (
                  <img
                    key={selected.img}
                    src={imgSrc(selected)}
                    alt={selected.name}
                    onError={() => setBroken(true)}
                    className="w-full max-h-[70vh] object-contain"
                  />
                ) : (
                  <NoImage big />
                )}
                <TierBadge tier={selected.tier} className="absolute top-3 left-3 text-xs px-2 py-1" />
                {openIdx >= 0 && filtered.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => go(-1)}
                      title="Mapa anterior (←)"
                      className="absolute left-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/60 border border-white/10 flex items-center justify-center hover:bg-black/80 hover:border-primary/60 transition-colors"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => go(1)}
                      title="Mapa siguiente (→)"
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/60 border border-white/10 flex items-center justify-center hover:bg-black/80 hover:border-primary/60 transition-colors"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>
              <div className="px-5 py-4 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <DialogTitle className="text-lg font-bold">{selected.name}</DialogTitle>
                  {openIdx >= 0 && (
                    <span className="text-xs text-muted-foreground shrink-0">
                      {openIdx + 1} / {filtered.length}
                    </span>
                  )}
                </div>
                <IconRow icons={selected.icons} size={44} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
