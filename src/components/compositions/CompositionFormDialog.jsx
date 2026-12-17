import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Globe, Loader2, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { ItemIcon } from '@/components/builds/ItemIcon';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { ContentTypeFields, partySizeError } from '@/components/builds/ContentTypeFields';
import { ROLE_ICON } from './RoleTag';
import { ROLES, ROLE_BY_ID, saveComposition, totalPlayers } from '@/lib/compositions';
import { BUILD_SELECT, hydrate, toState } from '@/lib/builds';
import { contentLabel } from '@/lib/albion';
import { useAuth } from '@/lib/auth';
import { errorText, supabase } from '@/lib/supabase';

const EMPTY_META = {
  name: '',
  description: '',
  content_type: 'zvz',
  content_variant: null,
  party_size: null,
  is_public: false,
};

let nextKey = 1;
const newEntry = (role = 'dps_melee') => ({ key: nextKey++, role, build_id: '', quantity: 1, notes: '' });

// Crear o editar una composición.
// initial: { id, meta, entries: [{ role, build_id, quantity, notes, builds }] } o null.
export function CompositionFormDialog({ open, onOpenChange, initial, onSaved }) {
  const { user } = useAuth();
  const [meta, setMeta] = useState(EMPTY_META);
  const [entries, setEntries] = useState([]);
  const [builds, setBuilds] = useState(null); // builds que se pueden elegir
  const [weapons, setWeapons] = useState({}); // build_id → { item, enchantment } del arma
  const [saving, setSaving] = useState(false);

  // Se rellena solo al abrir, para no perder lo que se está editando si el padre se repinta.
  useEffect(() => {
    if (!open) return;
    setMeta(initial?.meta ?? EMPTY_META);
    setEntries(
      initial?.entries?.length
        ? initial.entries.map((e) => ({ key: nextKey++, role: e.role, build_id: e.build_id ?? '', quantity: e.quantity, notes: e.notes ?? '' }))
        : [newEntry('tank'), newEntry('healer'), newEntry('dps_melee')],
    );

    // Tus builds, más las de otros que ya estén en la composición.
    let cancelled = false;
    setBuilds(null);
    (async () => {
      const { data, error } = await supabase
        .from('builds')
        .select(BUILD_SELECT)
        .eq('owner_id', user.id)
        .order('name');
      if (error) return toast.error(errorText(error));
      const others = (initial?.entries ?? []).map((e) => e.builds).filter((b) => b && b.owner_id !== user.id);
      const all = [...new Map([...data, ...others].map((b) => [b.id, b])).values()];
      const { items } = await hydrate(all);
      if (cancelled) return;
      setBuilds(all);
      setWeapons(Object.fromEntries(all.map((b) => [b.id, toState(b, items).equipment.mainhand])));
    })().catch((e) => toast.error(errorText(e)));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const total = useMemo(() => totalPlayers(entries), [entries]);

  const update = (key, patch) => setEntries((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  const remove = (key) => setEntries((list) => list.filter((e) => e.key !== key));
  const move = (index, dir) =>
    setEntries((list) => {
      const next = [...list];
      const target = index + dir;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  async function submit(e) {
    e.preventDefault();
    if (!meta.name.trim()) return toast.error('Ponle un nombre a la composición');
    const sizeError = partySizeError(meta);
    if (sizeError) return toast.error(sizeError);
    if (entries.some((en) => !en.quantity || en.quantity < 1 || en.quantity > 300)) {
      return toast.error('Cada puesto debe tener entre 1 y 300 jugadores');
    }
    setSaving(true);
    try {
      const id = await saveComposition({ id: initial?.id, meta: { ...meta, name: meta.name.trim() }, entries });
      toast.success(initial?.id ? 'Composición actualizada' : 'Composición creada');
      onSaved?.(id);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const overTarget = meta.party_size && total > meta.party_size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[calc(100vw-2rem)] sm:w-full max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initial?.id ? 'Editar Composición' : 'Nueva Composición'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Nombre" required className="col-span-full">
              <Input
                placeholder="ZvZ Martes — Brawl"
                maxLength={80}
                value={meta.name}
                onChange={(e) => setMeta({ ...meta, name: e.target.value })}
              />
            </FormField>
            <FormField label="Tipo de contenido">
              <ContentTypeFields meta={meta} onChange={(patch) => setMeta({ ...meta, ...patch })} />
            </FormField>
            <FormField label="Notas (opcional)">
              <Input
                placeholder="Estrategia, llamadas..."
                maxLength={2000}
                value={meta.description}
                onChange={(e) => setMeta({ ...meta, description: e.target.value })}
              />
            </FormField>
          </div>

          <div className="flex items-center gap-3">
            <Checkbox id="comp_public" checked={meta.is_public} onCheckedChange={(v) => setMeta({ ...meta, is_public: !!v })} />
            <label htmlFor="comp_public" className="text-sm font-medium cursor-pointer select-none flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-primary" />
              Composición pública (también muestra sus builds a quien la abra)
            </label>
          </div>

          <div className="h-px bg-border" />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-sm font-semibold">Puestos</p>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-1 rounded border ${
                  overTarget ? 'border-destructive/50 text-destructive bg-destructive/10' : 'border-primary/30 text-primary bg-primary/10'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                {total}
                {meta.party_size ? ` / ${meta.party_size}` : ''} jugadores
              </span>
            </div>

            {builds && builds.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Aún no tienes builds. Crea algunas en <Link to="/mis-builds" className="text-primary hover:underline">Mis Builds</Link>{' '}
                para asignarlas a los puestos.
              </p>
            )}

            <div className="space-y-2">
              {entries.map((en, i) => {
                const role = ROLE_BY_ID[en.role];
                const Icon = ROLE_ICON[en.role];
                const weapon = weapons[en.build_id];
                return (
                  <div
                    key={en.key}
                    className="rounded-md border bg-card/50 p-2.5 flex items-center gap-2 flex-wrap"
                    style={{ borderColor: `${role.color}55`, borderLeft: `3px solid ${role.color}` }}
                  >
                    <ItemIcon itemId={weapon?.item?.id} slot="mainhand" showTier={false} size={40} />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Icon className="h-4 w-4" style={{ color: role.color }} />
                      <select
                        aria-label="Rol"
                        value={en.role}
                        onChange={(e) => update(en.key, { role: e.target.value })}
                        className={`${selectCls} w-32 font-semibold`}
                        style={{ color: role.color }}
                      >
                        {ROLES.map((r) => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    </div>

                    <select
                      aria-label="Build"
                      value={en.build_id}
                      onChange={(e) => update(en.key, { build_id: e.target.value })}
                      className={`${selectCls} flex-1 min-w-[160px]`}
                      disabled={!builds}
                    >
                      <option value="">{builds ? '— Sin build —' : 'Cargando builds…'}</option>
                      {builds?.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} · {contentLabel(b)}
                        </option>
                      ))}
                    </select>

                    <Input
                      type="number"
                      min={1}
                      max={300}
                      aria-label="Jugadores en este puesto"
                      title="Jugadores en este puesto"
                      className="w-16"
                      value={en.quantity}
                      onChange={(e) => update(en.key, { quantity: e.target.value ? Number(e.target.value) : '' })}
                    />

                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" title="Subir" onClick={() => move(i, -1)} disabled={i === 0}>
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title="Bajar"
                        onClick={() => move(i, 1)}
                        disabled={i === entries.length - 1}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Quitar puesto"
                        className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => remove(en.key)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <Input
                      placeholder="Nota del puesto (opcional)..."
                      maxLength={500}
                      className="h-7 text-xs w-full"
                      value={en.notes}
                      onChange={(e) => update(en.key, { notes: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>

            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setEntries((l) => [...l, newEntry()])}>
              <Plus className="h-3.5 w-3.5" />
              Agregar puesto
            </Button>
          </div>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancelar</Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
