import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { BookOpen, Link2, Loader2, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BuildCard } from '@/components/builds/BuildCard';
import { BuildPreview } from '@/components/builds/BuildPreview';
import { BuildFormDialog } from '@/components/builds/BuildFormDialog';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { CONTENT_BY_ID, CONTENT_TYPES, combatOf, contentLabel, norm } from '@/lib/albion';
import { CombatBadge, CombatFilter } from '@/components/builds/Combat';
import { useAuth } from '@/lib/auth';
import { BUILD_SELECT, deleteBuild, hydrate, metaFromBuild, toState } from '@/lib/builds';
import { errorText, supabase } from '@/lib/supabase';

// mode: 'mine' (mis builds), 'public' (públicas) o 'guild' (las de un gremio; embedded dentro de su página).
export default function BuildsPage({ mode, guildId, canManage = false, embedded = false }) {
  const mine = mode === 'mine';
  const guild = mode === 'guild';
  const editable = mine || (guild && canManage);
  const { user } = useAuth();
  const [builds, setBuilds] = useState(null);
  const [catalog, setCatalog] = useState({ items: {}, spellOptions: {} });
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [content, setContent] = useState('');
  const [variant, setVariant] = useState('');
  const [combat, setCombat] = useState('');
  const [preview, setPreview] = useState(null);
  const [editing, setEditing] = useState(null); // null = cerrado; {} = nueva; {...} = editar
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // /mis-builds?nueva=1 abre directamente la ventana de nueva build.
  useEffect(() => {
    if (mine && !embedded && searchParams.get('nueva')) {
      setEditing({});
      setSearchParams({}, { replace: true });
    }
  }, [mine, embedded, searchParams, setSearchParams]);

  const load = useCallback(async () => {
    setError('');
    let query = supabase.from('builds').select(BUILD_SELECT).order('updated_at', { ascending: false }).limit(200);
    query = mine ? query.eq('owner_id', user.id) : guild ? query.eq('guild_id', guildId) : query.eq('is_public', true);
    const { data, error: err } = await query;
    if (err) return setError(errorText(err));
    setBuilds(data);
    try {
      setCatalog(await hydrate(data));
    } catch (e) {
      setError(errorText(e));
    }
  }, [mine, guild, guildId, user]);

  useEffect(() => {
    setBuilds(null);
    load();
  }, [load]);

  const states = useMemo(
    () => Object.fromEntries((builds ?? []).map((b) => [b.id, toState(b, catalog.items)])),
    [builds, catalog],
  );

  const filtered = useMemo(() => {
    let list = builds ?? [];
    if (search) {
      const q = norm(search);
      list = list.filter(
        (b) => norm(b.name).includes(q) || norm(states[b.id]?.equipment.mainhand?.item?.name_es).includes(q),
      );
    }
    if (content) list = list.filter((b) => b.content_type === content);
    if (variant) list = list.filter((b) => b.content_variant === variant);
    if (combat) list = list.filter((b) => combatOf(b) === combat);
    return list;
  }, [builds, search, content, variant, combat, states]);

  const hasFilters = search || content || combat;
  const clearFilters = () => {
    setSearch('');
    setContent('');
    setVariant('');
    setCombat('');
  };

  const openEdit = (b) =>
    setEditing({
      id: b.id,
      meta: metaFromBuild(b),
      ...states[b.id],
      spellOptions: catalog.spellOptions,
    });

  async function confirmDelete() {
    setDeleting(true);
    try {
      await deleteBuild(deleteTarget.id);
      toast.success('Build eliminada');
      setDeleteTarget(null);
      load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setDeleting(false);
    }
  }

  const copyLink = (b) =>
    navigator.clipboard
      .writeText(`${window.location.origin}/builds/${b.id}`)
      .then(() => toast.success('Enlace copiado'));

  const loading = builds === null && !error;

  return (
    <div className={embedded ? 'space-y-4' : 'p-4 sm:p-8 space-y-6'}>
      {!embedded && (
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{mine ? 'Mis Builds' : 'Builds públicas'}</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {mine ? 'Builds personales' : 'Builds compartidas por la comunidad'}
          </p>
        </div>
        {mine && (
          <Button onClick={() => setEditing({})} className="gap-2">
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Nueva Build</span>
          </Button>
        )}
      </div>
      )}

      {/* Filtros */}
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
        <select
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            setVariant('');
          }}
          className={`${selectCls} h-8`}
        >
          <option value="">Todos los modos</option>
          {CONTENT_TYPES.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        {CONTENT_BY_ID[content]?.variants && (
          <select value={variant} onChange={(e) => setVariant(e.target.value)} className={`${selectCls} h-8`}>
            <option value="">Todos</option>
            {CONTENT_BY_ID[content].variants.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        )}
        <CombatFilter value={combat} onChange={setCombat} />
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground gap-1" onClick={clearFilters}>
            <X className="h-3 w-3" />
            Limpiar
          </Button>
        )}
        {builds && (
          <span className="text-xs text-muted-foreground ml-auto">
            {filtered.length} {filtered.length === 1 ? 'build' : 'builds'}
          </span>
        )}
        {embedded && editable && (
          <Button size="sm" onClick={() => setEditing({})} className="gap-1.5">
            <Plus className="h-4 w-4" />
            Nueva Build
          </Button>
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {builds?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <BookOpen className="h-10 w-10 text-muted-foreground/40" />
          <p className="text-muted-foreground">
            {mine
              ? 'Aún no tienes builds personales'
              : guild
                ? 'El gremio aún no tiene builds'
                : 'Todavía nadie ha publicado builds'}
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

      {builds?.length > 0 && filtered.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 gap-2">
          <p className="text-muted-foreground">No hay builds que coincidan con los filtros</p>
          <Button variant="ghost" size="sm" onClick={clearFilters}>Limpiar filtros</Button>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((b) => (
            <BuildCard
              key={b.id}
              build={b}
              equipment={states[b.id]?.equipment}
              showOwner={!mine}
              showVisibility={mine || guild}
              showGuild={!guild}
              onPreview={() => setPreview(b)}
              onEdit={editable ? () => openEdit(b) : undefined}
              onDelete={editable ? () => setDeleteTarget(b) : undefined}
            />
          ))}
        </div>
      )}

      {/* Vista previa */}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[90svh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="pb-3">
            <DialogTitle className="flex items-center gap-2 flex-wrap text-base pr-6">{preview?.name}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {preview && <Badge variant="secondary" className="text-xs">{contentLabel(preview)}</Badge>}
                {preview && <CombatBadge of={preview} />}
                {!mine && preview?.profiles?.username && (
                  <span className="text-xs text-muted-foreground">por {preview.profiles.username}</span>
                )}
                {preview?.description && <span className="text-xs text-muted-foreground italic">{preview.description}</span>}
              </div>
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <BuildPreview
              equipment={states[preview.id]?.equipment}
              spells={states[preview.id]?.spells}
              swaps={states[preview.id]?.swaps}
              spellOptions={catalog.spellOptions}
            />
          )}
          {preview?.is_public && (
            <div className="flex justify-end pt-4">
              <Button variant="outline" size="sm" onClick={() => copyLink(preview)} className="gap-1.5">
                <Link2 className="h-3.5 w-3.5" />
                Copiar enlace
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {editable && (
        <BuildFormDialog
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
        description="Esta build se eliminará permanentemente."
        onConfirm={confirmDelete}
        isPending={deleting}
      />
    </div>
  );
}
