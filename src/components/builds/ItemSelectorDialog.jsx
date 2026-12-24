import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ItemIcon } from './ItemIcon';
import { SLOTS_WITH_CATEGORY, SLOT_LABEL, norm, prettyCategory } from '@/lib/albion';
import { itemsForSlot } from '@/lib/catalog';
import { errorText } from '@/lib/supabase';

export const selectCls =
  'h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground shadow-sm transition-colors hover:border-primary/50 hover:bg-accent/40 focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50';

const MAX_RESULTS = 240;

// Ventana para elegir el ítem de una ranura. Muestra un ítem por tipo, siempre en T8.
export function ItemSelectorDialog({ open, onOpenChange, slot, selectedBaseId, exclude, title, onSelect }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  useEffect(() => {
    if (!open || !slot) return;
    let cancelled = false;
    setItems(null);
    setError('');
    setSearch('');
    setCategory('');
    itemsForSlot(slot)
      .then((list) => !cancelled && setItems(list))
      .catch((e) => !cancelled && setError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [open, slot]);

  const categories = useMemo(
    () =>
      [...new Set((items ?? []).map((i) => i.category))].sort((a, b) =>
        prettyCategory(a).localeCompare(prettyCategory(b), 'es'),
      ),
    [items],
  );

  const filtered = useMemo(() => {
    if (!items) return [];
    const q = norm(search.trim());
    return items
      .filter(
        (i) =>
          !exclude?.includes(i.base_id) &&
          (!category || i.category === category) &&
          (!q ||
            norm(i.name_es).includes(q) ||
            norm(i.name_en).includes(q) ||
            norm(prettyCategory(i.category)).includes(q) ||
            norm(i.base_id).includes(q)),
      )
      .sort((a, b) => {
        const c = prettyCategory(a.category).localeCompare(prettyCategory(b.category), 'es');
        return c !== 0 ? c : (a.name_es ?? '').localeCompare(b.name_es ?? '', 'es');
      });
  }, [items, search, category, exclude]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl h-[80vh] overflow-hidden flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>{title ?? `Seleccionar ${SLOT_LABEL[slot] ?? 'ítem'}`}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-2 flex-wrap shrink-0">
          <div className="relative w-full sm:flex-1 sm:min-w-40">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              autoFocus
              className="pl-8"
              placeholder="Buscar por nombre..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {SLOTS_WITH_CATEGORY.has(slot) && categories.length > 1 && (
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${selectCls} w-full sm:w-48`}>
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c} value={c}>{prettyCategory(c)}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!items && !error && (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {items && filtered.length === 0 && (
            <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">Sin resultados</div>
          )}
          {filtered.length > 0 && (
            <div className="grid gap-2 pb-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))' }}>
              {filtered.slice(0, MAX_RESULTS).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.name_en ?? ''}
                  onClick={() => {
                    onSelect(item);
                    onOpenChange(false);
                  }}
                  className={`flex flex-col items-center gap-1 p-1.5 rounded border transition-all text-left ${
                    selectedBaseId === item.base_id
                      ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                      : 'border-border hover:border-primary/40 hover:bg-muted/60'
                  }`}
                >
                  <ItemIcon itemId={item.id} slot={slot} size={64} showTier={false} />
                  <span className="text-[10px] text-muted-foreground leading-tight line-clamp-2 w-full text-center break-words">
                    {item.name_es}
                  </span>
                  {item.two_handed && <span className="text-[9px] text-primary/80 leading-none">2 manos</span>}
                </button>
              ))}
            </div>
          )}
          {filtered.length > MAX_RESULTS && (
            <p className="text-xs text-muted-foreground text-center pb-2">
              Mostrando {MAX_RESULTS} de {filtered.length}. Afina la búsqueda para ver el resto.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
