import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Globe, Loader2, Plus, Trash2 } from 'lucide-react';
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
import { MAX_COMP_ROLES, ROLES, ROLE_BY_ID, saveComposition } from '@/lib/compositions';
import { BUILD_SELECT, hydrate, toState } from '@/lib/builds';
import { contentLabel } from '@/lib/albion';
import { useAuth } from '@/lib/auth';
import { errorText, supabase } from '@/lib/supabase';
import { useMyGuilds } from '@/lib/guilds';
import { OwnerField } from '@/components/guilds/OwnerField';

const EMPTY_META = {
  name: '',
  description: '',
  content_type: 'zvz',
  content_variant: null,
  party_size: null,
  is_public: false,
  guild_id: null,
};

let nextKey = 1;
const newEntry = (role = 'dps_melee') => ({ key: nextKey++, role, build_id: '', notes: '' });

// Crear o editar una composición.
// initial: { id, meta, entries: [{ role, build_id, notes, builds }] } o null.
// defaultGuildId: gremio preseleccionado al crear desde la página del gremio.
export function CompositionFormDialog({ open, onOpenChange, initial, onSaved, defaultGuildId = null }) {
  const { user } = useAuth();
  const { managed } = useMyGuilds();
  const managedKey = managed.map((g) => g.id).join(',');
  const [meta, setMeta] = useState(EMPTY_META);
  const [entries, setEntries] = useState([]);
  const [builds, setBuilds] = useState(null); // builds que se pueden elegir
  const [weapons, setWeapons] = useState({}); // build_id → { item, enchantment } del arma
  const [saving, setSaving] = useState(false);

  // Se rellena solo al abrir, para no perder lo que se está editando si el padre se repinta.
  useEffect(() => {
    if (!open) return;
    setMeta(initial?.meta ?? { ...EMPTY_META, guild_id: defaultGuildId });
    setEntries(
      initial?.entries?.length
        ? initial.entries.map((e) => ({ key: nextKey++, role: e.role, build_id: e.build_id ?? '', notes: e.notes ?? '' }))
        : [newEntry('tank'), newEntry('healer'), newEntry('dps_melee')],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Builds elegibles: las tuyas, las de los gremios que administras y las que ya estén en la composición.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBuilds(null);
    (async () => {
      const { data, error } = await supabase
        .from('builds')
        .select(BUILD_SELECT)
        .or(managedKey ? `owner_id.eq.${user.id},guild_id.in.(${managedKey})` : `owner_id.eq.${user.id}`)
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
  }, [open, managedKey]);

  // Una build de gremio solo puede ir en composiciones de ese gremio; las personales, en cualquiera.
  const allowed = (b) => (b.guild_id ? b.guild_id === meta.guild_id : true);
  const options = builds?.filter(allowed) ?? null;

  const changeOwner = (guild_id) => {
    setMeta((m) => ({ ...m, guild_id }));
    const byId = Object.fromEntries((builds ?? []).map((b) => [b.id, b]));
    setEntries((list) =>
      list.map((e) => {
        const b = byId[e.build_id];
        return b?.guild_id && b.guild_id !== guild_id ? { ...e, build_id: '' } : e;
      }),
    );
  };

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
    if (entries.length > MAX_COMP_ROLES) return toast.error(`Máximo ${MAX_COMP_ROLES} roles por composición`);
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
            {(managed.length > 0 || meta.guild_id) && (
              <FormField label="Organización" className="col-span-full">
                <OwnerField guilds={managed} value={meta.guild_id} onChange={changeOwner} />
              </FormField>
            )}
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
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Roles ({entries.length}/{MAX_COMP_ROLES})
              </p>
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
                    className="group rounded-md border bg-card/50 p-2.5 flex items-center gap-2 flex-wrap role-edit-row transition-colors hover:bg-card"
                    style={{ borderColor: `${role.color}55`, borderLeft: `3px solid ${role.color}`, '--role': role.color }}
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
                      {options?.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} · {contentLabel(b)}
                        </option>
                      ))}
                    </select>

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
                        title="Quitar rol"
                        className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => remove(en.key)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <Input
                      placeholder="Instrucciones para este rol (opcional)..."
                      maxLength={500}
                      className="h-7 text-xs w-full"
                      value={en.notes}
                      onChange={(e) => update(en.key, { notes: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>

            {entries.length < MAX_COMP_ROLES ? (
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setEntries((l) => [...l, newEntry()])}>
                <Plus className="h-3.5 w-3.5" />
                Añadir rol
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">Límite de {MAX_COMP_ROLES} roles alcanzado</p>
            )}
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
