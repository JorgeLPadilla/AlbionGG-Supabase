import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Copy, Globe, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { ItemIcon } from '@/components/builds/ItemIcon';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { ROLE_ICON } from './RoleTag';
import { COMP_CONTENTS, MAX_COMP_ROLES, ROLES, ROLE_BY_ID, compContent, compSize, saveComposition } from '@/lib/compositions';
import { BUILD_SELECT, hydrate, toState } from '@/lib/builds';
import { CombatField } from '@/components/builds/Combat';
import { combatOf, contentLabel } from '@/lib/albion';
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
  combat: 'pvp',
  is_public: false,
  guild_id: null,
};

let nextKey = 1;
const newEntry = (role = 'dps_melee') => ({ key: nextKey++, role, build_id: '', notes: '' });
const isEmpty = (e) => !e.build_id && !e.notes;

// Roles con los que empieza una composición vacía.
const startingRoles = (size) =>
  size === 2 ? ['dps_melee', 'healer'] : ['tank', 'healer', 'support', 'dps_melee', 'dps_ranged'];

// Agrega puestos o quita los vacíos del final hasta llegar a `size`. Los que ya tienen
// build o instrucciones no se tocan, así que puede quedar con más.
function fitEntries(list, size) {
  const next = list.every(isEmpty) && size <= 5 ? startingRoles(size).slice(0, size).map((r) => newEntry(r)) : [...list];
  for (let i = next.length - 1; i >= 0 && next.length > size; i--) {
    if (isEmpty(next[i])) next.splice(i, 1);
  }
  while (next.length < size) next.push(newEntry());
  return next;
}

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
  const [sizeText, setSizeText] = useState(null); // lo que se está escribiendo en "Jugadores"
  const content = compContent(meta);
  const fixedSize = content.size ?? null;

  // Se rellena solo al abrir, para no perder lo que se está editando si el padre se repinta.
  useEffect(() => {
    if (!open) return;
    const start = initial?.meta ?? { ...EMPTY_META, guild_id: defaultGuildId };
    const { type, variant } = compContent(start);
    setMeta({ ...start, content_type: type, content_variant: variant });
    setSizeText(null);
    const list = (initial?.entries ?? []).map((e) => ({
      key: nextKey++,
      role: e.role,
      build_id: e.build_id ?? '',
      notes: e.notes ?? '',
    }));
    const size = compSize({ ...start, composition_entries: list }) || 5;
    setEntries(fitEntries(list, Math.min(size, MAX_COMP_ROLES)));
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

  const changeContent = (index) => {
    const next = COMP_CONTENTS[index];
    setMeta((m) => ({ ...m, content_type: next.type, content_variant: next.variant, combat: combatOf({ content_type: next.type, combat: combatOf(m) }) }));
    setSizeText(null);
    if (next.size) setEntries((list) => fitEntries(list, next.size));
  };

  // Se aplica al salir del campo o con Enter, no en cada tecla: si no, al escribir "20"
  // pasaría primero por 2 y quitaría puestos.
  const applySize = () => {
    if (sizeText === null) return;
    const size = Math.round(Number(sizeText));
    setSizeText(null);
    if (!size || size < 1) return;
    if (size > MAX_COMP_ROLES) toast.error(`Máximo ${MAX_COMP_ROLES} jugadores por composición`);
    const next = fitEntries(entries, Math.min(size, MAX_COMP_ROLES));
    if (next.length > size) toast.error(`Hay ${next.length} jugadores con build o instrucciones. Quita los que sobran.`);
    setEntries(next);
  };

  const duplicate = (index) =>
    setEntries((list) => [...list.slice(0, index + 1), { ...list[index], key: nextKey++ }, ...list.slice(index + 1)]);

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
    if (entries.length === 0) return toast.error('Agrega al menos un jugador');
    if (entries.length > MAX_COMP_ROLES) return toast.error(`Máximo ${MAX_COMP_ROLES} jugadores por composición`);
    if (fixedSize && entries.length !== fixedSize) {
      return toast.error(`${content.label} es de ${fixedSize} jugadores y hay ${entries.length}`);
    }
    // La BD solo guarda la cantidad en ZvZ; en los demás se cuentan los puestos.
    const party_size = meta.content_type === 'zvz' && entries.length >= 2 ? entries.length : null;
    setSaving(true);
    try {
      const id = await saveComposition({ id: initial?.id, meta: { ...meta, name: meta.name.trim(), party_size }, entries });
      toast.success(initial?.id ? 'Composición actualizada' : 'Composición creada');
      onSaved?.(id);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const maxPlayers = fixedSize ?? MAX_COMP_ROLES;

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
              <select
                aria-label="Tipo de contenido"
                value={COMP_CONTENTS.indexOf(content)}
                onChange={(e) => changeContent(Number(e.target.value))}
                className={`${selectCls} w-full`}
              >
                {COMP_CONTENTS.map((c, i) => (
                  <option key={c.label} value={i}>{c.label}</option>
                ))}
              </select>
            </FormField>
            <FormField label={fixedSize ? 'Jugadores (fijo por el contenido)' : `Jugadores (hasta ${MAX_COMP_ROLES})`}>
              <Input
                type="number"
                min={1}
                max={MAX_COMP_ROLES}
                aria-label="Jugadores"
                disabled={!!fixedSize}
                value={fixedSize ?? sizeText ?? entries.length}
                onChange={(e) => setSizeText(e.target.value)}
                onBlur={applySize}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  applySize();
                }}
              />
            </FormField>
            <FormField label="PvP o PvE" className="col-span-full">
              <CombatField meta={meta} onChange={(patch) => setMeta({ ...meta, ...patch })} />
            </FormField>
            {(managed.length > 0 || meta.guild_id) && (
              <FormField label="Organización" className="col-span-full">
                <OwnerField guilds={managed} value={meta.guild_id} onChange={changeOwner} />
              </FormField>
            )}
            <FormField label="Notas (opcional)" className="col-span-full">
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
                Jugadores ({entries.length}{fixedSize ? `/${fixedSize}` : ''})
              </p>
              {fixedSize && entries.length > fixedSize && (
                <p className="text-xs text-destructive">
                  {content.label} es de {fixedSize} jugadores: quita {entries.length - fixedSize}
                </p>
              )}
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
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title="Duplicar jugador"
                        onClick={() => duplicate(i)}
                        disabled={entries.length >= maxPlayers}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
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
                        title="Quitar jugador"
                        disabled={fixedSize ? entries.length <= fixedSize : entries.length <= 1}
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

            {entries.length < maxPlayers ? (
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setEntries((l) => [...l, newEntry()])}>
                <Plus className="h-3.5 w-3.5" />
                Añadir jugador
              </Button>
            ) : (
              !fixedSize && <p className="text-xs text-muted-foreground">Límite de {MAX_COMP_ROLES} jugadores alcanzado</p>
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
