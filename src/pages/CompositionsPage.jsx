import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, Plus, Search, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { CompositionCard } from '@/components/compositions/CompositionCard';
import { CompositionFormDialog } from '@/components/compositions/CompositionFormDialog';
import { CombatFilter } from '@/components/builds/Combat';
import { CONTENT_TYPES, combatOf, norm } from '@/lib/albion';
import { useAuth } from '@/lib/auth';
import {
  COMP_SELECT,
  deleteComposition,
  hydrateCompositions,
  metaFromComposition,
  sortedEntries,
} from '@/lib/compositions';
import { errorText, supabase } from '@/lib/supabase';

// mode: 'mine', 'public' o 'guild' (las de un gremio; embedded dentro de su página).
export default function CompositionsPage({ mode, guildId, canManage = false, embedded = false }) {
  const mine = mode === 'mine';
  const guild = mode === 'guild';
  const editable = mine || (guild && canManage);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [comps, setComps] = useState(null);
  const [states, setStates] = useState({});
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [content, setContent] = useState('');
  const [combat, setCombat] = useState('');
  const [editing, setEditing] = useState(null); // null = cerrado; {} = nueva
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    let query = supabase
      .from('compositions')
      .select(COMP_SELECT)
      .order('updated_at', { ascending: false })
      .limit(100);
    query = mine ? query.eq('owner_id', user.id) : guild ? query.eq('guild_id', guildId) : query.eq('is_public', true);
    const { data, error: err } = await query;
    if (err) return setError(errorText(err));
    setComps(data);
    try {
      setStates((await hydrateCompositions(data)).states);
    } catch (e) {
      setError(errorText(e));
    }
  }, [mine, guild, guildId, user]);

  useEffect(() => {
    setComps(null);
    load();
  }, [load]);

  const filtered = useMemo(() => {
    let list = comps ?? [];
    if (search) list = list.filter((c) => norm(c.name).includes(norm(search)));
    if (content) list = list.filter((c) => c.content_type === content);
    if (combat) list = list.filter((c) => combatOf(c) === combat);
    return list;
  }, [comps, search, content, combat]);

  async function confirmDelete() {
    setDeleting(true);
    try {
      await deleteComposition(deleteTarget.id);
      toast.success('Composición eliminada');
      setDeleteTarget(null);
      load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setDeleting(false);
    }
  }

  const hasFilters = search || content || combat;
  const clearFilters = () => {
    setSearch('');
    setContent('');
    setCombat('');
  };

  return (
    <div className={embedded ? 'space-y-4' : 'p-4 sm:p-8 space-y-6'}>
      {!embedded && (
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{mine ? 'Mis Composiciones' : 'Composiciones públicas'}</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {mine ? 'Grupos de builds con rol y cantidad de jugadores' : 'Composiciones compartidas por la comunidad'}
          </p>
        </div>
        {mine && (
          <Button onClick={() => setEditing({})} className="gap-2">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Nueva Composición</span>
          </Button>
        )}
      </div>
      )}

      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 w-full sm:w-48 h-8 text-sm"
          />
        </div>
        <select value={content} onChange={(e) => setContent(e.target.value)} className={`${selectCls} h-8`}>
          <option value="">Todos los modos</option>
          {CONTENT_TYPES.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        <CombatFilter value={combat} onChange={setCombat} />
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground gap-1" onClick={clearFilters}>
            <X className="h-3 w-3" />
            Limpiar
          </Button>
        )}
        {comps && (
          <span className="text-xs text-muted-foreground ml-auto">
            {filtered.length} {filtered.length === 1 ? 'composición' : 'composiciones'}
          </span>
        )}
        {embedded && editable && (
          <Button size="sm" onClick={() => setEditing({})} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Nueva Composición
          </Button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {comps === null && !error && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {comps?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Users className="h-10 w-10 text-muted-foreground/40" />
          <p className="text-muted-foreground">
            {mine
              ? 'Aún no tienes composiciones'
              : guild
                ? 'El gremio aún no tiene composiciones'
                : 'Todavía nadie ha publicado composiciones'}
          </p>
          {editable ? (
            <Button variant="outline" onClick={() => setEditing({})}>Crear la primera</Button>
          ) : (
            !user && (
              <Button variant="outline" asChild>
                <Link to="/login">Inicia sesión para crear una</Link>
              </Button>
            )
          )}
        </div>
      )}

      {comps?.length > 0 && filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 gap-2">
          <p className="text-muted-foreground">No hay composiciones que coincidan con los filtros</p>
          <Button variant="ghost" size="sm" onClick={clearFilters}>Limpiar filtros</Button>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3 items-start">
          {filtered.map((c) => (
            <CompositionCard
              key={c.id}
              comp={c}
              states={states}
              showOwner={!mine}
              showVisibility={mine || guild}
              showGuild={!guild}
              onOpen={() => navigate(`/composiciones/${c.id}`)}
              onEdit={
                editable
                  ? () => setEditing({ id: c.id, meta: metaFromComposition(c), entries: sortedEntries(c) })
                  : undefined
              }
              onDelete={editable ? () => setDeleteTarget(c) : undefined}
            />
          ))}
        </div>
      )}

      {editable && (
        <CompositionFormDialog
          open={!!editing}
          onOpenChange={(v) => !v && setEditing(null)}
          initial={editing?.id ? editing : null}
          onSaved={load}
          defaultGuildId={guild ? guildId : null}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title={`¿Eliminar "${deleteTarget?.name}"?`}
        description="Se eliminará la composición con sus puestos. Tus builds no se borran."
        onConfirm={confirmDelete}
        isPending={deleting}
      />
    </div>
  );
}
