import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Bell, BellOff, CheckCircle2, ChevronDown, Droplets, Loader2, MoreVertical, Pencil, Plus, Search, Timer, Trash2, TreePalm,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { notifyIslandsChanged } from '@/components/islands/IslandAlerts';
import { itemImage, norm } from '@/lib/albion';
import {
  ISLAND_ICONS, alertsEnabled, createIsland, deleteIsland, fetchIslands, islandStats, setAlertsEnabled,
  summarize, timeLeftLabel, updateIsland,
} from '@/lib/islands';
import { errorText } from '@/lib/supabase';
import { cn } from '@/lib/utils';

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function IconPicker({ value, onChange }) {
  return (
    <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto pr-1">
      <button
        type="button"
        onClick={() => onChange('')}
        className={cn('aspect-square rounded-md border flex items-center justify-center text-muted-foreground', !value ? 'border-primary bg-primary/10' : 'border-border/40 hover:border-primary/40')}
        title="Sin ícono"
      >
        <TreePalm className="h-4 w-4" />
      </button>
      {ISLAND_ICONS.map((i) => (
        <button
          key={i.id}
          type="button"
          onClick={() => onChange(i.id)}
          title={i.name}
          className={cn('aspect-square rounded-md border p-0.5', value === i.id ? 'border-primary bg-primary/10' : 'border-border/40 hover:border-primary/40')}
        >
          <img src={itemImage(i.id, 0, 64)} alt={i.name} className="w-full h-full object-contain" loading="lazy" />
        </button>
      ))}
    </div>
  );
}

function GlobalSummary({ islands, now }) {
  const [open, setOpen] = useState(true);
  const groups = useMemo(() => summarize(islands.flatMap((i) => i.parcels ?? []), now), [islands, now]);
  if (!groups.length) return null;
  const total = groups.reduce((s, g) => s + g.count, 0);
  const ready = groups.reduce((s, g) => s + g.ready, 0);

  return (
    <div className="rounded-xl border border-border/50 bg-card/60">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-4 py-2.5 text-left">
        <span className="text-sm font-semibold">Resumen de todas las islas</span>
        <span className="text-xs text-muted-foreground">{total} parcelas</span>
        {ready > 0 && <span className="text-xs text-green-400 font-semibold">{ready} listas</span>}
        <ChevronDown className={cn('h-4 w-4 ml-auto text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {groups.map((g) => {
            const all = g.ready === g.count;
            return (
              <div
                key={g.key}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg border px-2 py-1',
                  all ? 'border-green-500/40 bg-green-500/10' : g.ready ? 'border-green-500/25 bg-green-500/5' : 'border-border/40 bg-white/[0.02]',
                )}
                title={g.nextAt ? `La próxima en ${timeLeftLabel(new Date(g.nextAt).toISOString(), now)}` : 'Todo listo'}
              >
                <img src={itemImage(g.image, 0, 64)} alt="" className="h-6 w-6 object-contain" loading="lazy" />
                <span className="text-xs font-medium">{g.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">×{g.count}</span>
                {g.ready > 0 && <span className="text-[10px] tabular-nums text-green-400">({g.ready}✓)</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function IslandCard({ island, now, onOpen, onEdit, onDelete }) {
  const [menu, setMenu] = useState(false);
  const parcels = island.parcels ?? [];
  const stats = islandStats(parcels, now);
  const groups = summarize(parcels, now);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      className={cn(
        'group relative rounded-xl border bg-card/70 p-3 transition-all hover:-translate-y-0.5 hover:shadow-lg cursor-pointer',
        menu && 'z-30', // que el menú tape también las tarjetas de abajo
        stats.ready > 0 ? 'border-green-500/50 hover:border-green-400/70' : 'border-border/50 hover:border-primary/40',
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="h-11 w-11 shrink-0 rounded-lg border border-border/40 bg-black/20 flex items-center justify-center">
          {island.image_item
            ? <img src={itemImage(island.image_item, 0, 64)} alt="" className="h-9 w-9 object-contain" />
            : <TreePalm className="h-5 w-5 text-muted-foreground" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">{island.name}</h3>
          <p className="text-[11px] text-muted-foreground">{parcels.length}/16 parcelas</p>
        </div>
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => setMenu(!menu)} className="p-1 rounded hover:bg-white/10 text-muted-foreground">
            <MoreVertical className="h-4 w-4" />
          </button>
          {menu && (
            <div className="absolute right-0 top-7 z-20 w-36 rounded-lg border border-border bg-card shadow-xl py-1" onMouseLeave={() => setMenu(false)}>
              <button type="button" onClick={() => { setMenu(false); onEdit(); }} className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-white/5">
                <Pencil className="h-3.5 w-3.5" /> Editar
              </button>
              <button type="button" onClick={() => { setMenu(false); onDelete(); }} className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10">
                <Trash2 className="h-3.5 w-3.5" /> Eliminar
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-2.5 space-y-1 min-h-[2.5rem]">
        {groups.slice(0, 4).map((g) => (
          <div key={g.key} className={cn('flex items-center gap-1.5 rounded-md px-1.5 py-0.5', g.ready ? 'bg-green-500/10' : '')}>
            <img src={itemImage(g.image, 0, 64)} alt="" className="h-5 w-5 object-contain" loading="lazy" />
            <span className="text-xs truncate flex-1">{g.name} <span className="text-muted-foreground">×{g.count}</span></span>
            {g.ready === g.count ? (
              <span className="text-[10px] font-bold text-green-400">LISTA</span>
            ) : (
              <span className="text-[10px] text-muted-foreground tabular-nums inline-flex items-center gap-0.5">
                {g.ready > 0 && <span className="text-green-400 mr-1">{g.ready}✓</span>}
                <Timer className="h-2.5 w-2.5" />{timeLeftLabel(new Date(g.nextAt).toISOString(), now)}
              </span>
            )}
          </div>
        ))}
        {groups.length > 4 && <p className="text-[10px] text-muted-foreground pl-1.5">+{groups.length - 4} más</p>}
        {!groups.length && <p className="text-xs text-muted-foreground/70 pl-1.5">{parcels.length ? 'Parcelas vacías' : 'Sin parcelas'}</p>}
      </div>

      <div className="mt-2 flex items-center gap-2 text-[11px]">
        {stats.ready > 0 && (
          <span className="inline-flex items-center gap-1 text-green-400 font-semibold"><CheckCircle2 className="h-3 w-3" />{stats.ready} listas</span>
        )}
        {stats.focusable > 0 && (
          <span className="inline-flex items-center gap-1 text-sky-400 font-semibold" title="Parcelas sin regar">
            <Droplets className="h-3 w-3" />{stats.focusable}
          </span>
        )}
        {stats.nextAt && stats.ready === 0 && (
          <span className="ml-auto text-muted-foreground inline-flex items-center gap-1">
            <Timer className="h-3 w-3" />{timeLeftLabel(new Date(stats.nextAt).toISOString(), now)}
          </span>
        )}
      </div>
    </div>
  );
}

export default function IslandsPage() {
  const navigate = useNavigate();
  const now = useNow();
  const [islands, setIslands] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [product, setProduct] = useState('');
  const [water, setWater] = useState('');
  const [byTime, setByTime] = useState(false);
  const [form, setForm] = useState(null); // { id?, name, image_item }
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [alerts, setAlerts] = useState(alertsEnabled());

  const load = () => fetchIslands().then(setIslands).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  const products = useMemo(() => summarize((islands ?? []).flatMap((i) => i.parcels ?? []), now), [islands, now]);

  const shown = useMemo(() => {
    let list = (islands ?? []).map((i) => ({ ...i, stats: islandStats(i.parcels ?? [], now), groups: summarize(i.parcels ?? [], now) }));
    if (search) list = list.filter((i) => norm(i.name).includes(norm(search)));
    if (product) list = list.filter((i) => i.groups.some((g) => g.key === product));
    if (water === 'pending') list = list.filter((i) => i.stats.focusable > 0);
    if (water === 'done') list = list.filter((i) => i.stats.focusable === 0 && i.stats.growing > 0);
    list.sort((a, b) => {
      if ((b.stats.ready > 0) !== (a.stats.ready > 0)) return (b.stats.ready > 0) - (a.stats.ready > 0);
      if (byTime) return (a.stats.nextAt ?? Infinity) - (b.stats.nextAt ?? Infinity);
      return 0;
    });
    return list;
  }, [islands, now, search, product, water, byTime]);

  async function save() {
    const name = form.name.trim();
    if (!name) return toast.error('Ponle un nombre a la isla');
    setSaving(true);
    try {
      if (form.id) {
        await updateIsland(form.id, { name, image_item: form.image_item });
        toast.success('Isla actualizada');
      } else {
        const id = await createIsland({ name, image_item: form.image_item });
        toast.success('¡Isla creada!');
        navigate(`/islas/${id}`);
        return;
      }
      setForm(null);
      load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggleAlerts() {
    try {
      const on = await setAlertsEnabled(!alerts);
      setAlerts(on);
      notifyIslandsChanged();
      toast.success(on ? 'Te avisaremos cuando algo esté listo (con la app abierta)' : 'Avisos desactivados');
    } catch (e) {
      toast.error(errorText(e));
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Mis Islas</h1>
          <p className="text-sm text-muted-foreground">Cultivos, animales y sus timers. Hasta 20 islas de 16 parcelas.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={toggleAlerts} title="Notificación del navegador cuando una parcela quede lista">
            {alerts ? <Bell className="h-4 w-4 text-primary" /> : <BellOff className="h-4 w-4" />}
            {alerts ? 'Avisos activados' : 'Avisarme'}
          </Button>
          <Button size="sm" onClick={() => setForm({ name: '', image_item: '' })} disabled={(islands?.length ?? 0) >= 20}>
            <Plus className="h-4 w-4" /> Nueva isla
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {islands === null && !error && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {islands && islands.length > 0 && (
        <>
          <GlobalSummary islands={islands} now={now} />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar isla…" className="pl-8 h-8 w-44 text-sm" />
            </div>
            <select value={product} onChange={(e) => setProduct(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="">Todos los productos</option>
              {products.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
            <select value={water} onChange={(e) => setWater(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="">Regadas y sin regar</option>
              <option value="pending">Con parcelas sin regar</option>
              <option value="done">Todo regado</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={byTime} onChange={(e) => setByTime(e.target.checked)} />
              Ordenar por lo próximo en terminar
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((i) => (
              <IslandCard
                key={i.id}
                island={i}
                now={now}
                onOpen={() => navigate(`/islas/${i.id}`)}
                onEdit={() => setForm({ id: i.id, name: i.name, image_item: i.image_item ?? '' })}
                onDelete={() => setToDelete(i)}
              />
            ))}
          </div>
          {!shown.length && <p className="text-sm text-muted-foreground text-center py-8">Ninguna isla coincide con los filtros.</p>}
        </>
      )}

      {islands && islands.length === 0 && (
        <div className="rounded-xl border border-dashed border-border/50 py-14 text-center space-y-3">
          <TreePalm className="h-8 w-8 mx-auto text-muted-foreground" />
          <p className="text-muted-foreground">Todavía no tienes islas.</p>
          <Button size="sm" onClick={() => setForm({ name: '', image_item: '' })}><Plus className="h-4 w-4" /> Crear mi primera isla</Button>
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? 'Editar isla' : 'Nueva isla'}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <FormField label="Nombre">
                <Input value={form.name} maxLength={60} autoFocus onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Isla Martlock 1" />
              </FormField>
              <FormField label="Ícono">
                <IconPicker value={form.image_item} onChange={(v) => setForm({ ...form, image_item: v })} />
              </FormField>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form?.id ? 'Guardar' : 'Crear'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title={`¿Eliminar "${toDelete?.name}"?`}
        description="Se borran la isla y todas sus parcelas. No se puede deshacer."
        isPending={saving}
        onConfirm={async () => {
          setSaving(true);
          try {
            await deleteIsland(toDelete.id);
            toast.success('Isla eliminada');
            setToDelete(null);
            load();
            notifyIslandsChanged();
          } catch (e) {
            toast.error(errorText(e));
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
