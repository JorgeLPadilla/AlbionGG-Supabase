import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink, Globe, Link2, Loader2, Lock, Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CombatBadge } from '@/components/builds/Combat';
import { BuildPreview } from '@/components/builds/BuildPreview';
import { MAX_FULL_SETS } from '@/components/compositions/CompositionPlayers';
import { RoleTag } from '@/components/compositions/RoleTag';
import { EquipmentSlotRow } from '@/components/compositions/EquipmentSlotRow';
import { CompositionFormDialog } from '@/components/compositions/CompositionFormDialog';
import { useAuth } from '@/lib/auth';
import { canManageGuild, useMyGuilds } from '@/lib/guilds';
import {
  COMP_SELECT,
  ROLE_BY_ID,
  compContent,
  playersLabel,
  hydrateCompositions,
  metaFromComposition,
  sortedEntries,
} from '@/lib/compositions';
import { errorText, supabase } from '@/lib/supabase';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un rol de la composición, como en el AlbionGG original.
function EntryRow({ entry, state, onPreview }) {
  const role = ROLE_BY_ID[entry.role] ?? {};
  const weapon = state?.equipment.mainhand;
  const tierLabel = weapon?.item ? `T${weapon.item.tier}${weapon.enchantment > 0 ? `.${weapon.enchantment}` : ''}` : null;

  return (
    <div
      className={`group rounded-lg border border-border bg-card overflow-hidden transition-all duration-150 ${
        state ? 'role-row cursor-pointer hover:-translate-y-px hover:shadow-lg' : ''
      }`}
      style={{ borderLeft: `3px solid ${role.color}`, '--role': role.color }}
      title={state ? 'Ver build' : undefined}
      onClick={state ? onPreview : undefined}
    >
      <div className="px-3 py-2">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
          <div className="flex items-center gap-1.5 shrink-0">
            <RoleTag role={entry.role} size="sm" />
            {tierLabel && (
              <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[11px] text-muted-foreground">{tierLabel}</span>
            )}
          </div>
          <p className="text-sm font-semibold text-foreground truncate text-center transition-colors group-hover:text-primary">
            {weapon?.item?.name_es ?? (
              <span className="text-muted-foreground font-normal italic text-xs">
                {entry.build_id ? 'Sin arma' : 'Sin build'}
              </span>
            )}
          </p>
          {entry.builds ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              asChild
              title={`Abrir build "${entry.builds.name}"`}
              onClick={(e) => e.stopPropagation()}
            >
              <Link to={`/builds/${entry.build_id}`}>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </div>
        {entry.notes && <p className="text-[11px] text-muted-foreground italic truncate mt-0.5">{entry.notes}</p>}
      </div>
      {state && (
        <div className="border-t border-border/50 px-3 py-2 overflow-x-auto transition-[filter] group-hover:brightness-125" style={{ background: role.bg }}>
          <EquipmentSlotRow equipment={state.equipment} size={48} />
        </div>
      )}
    </div>
  );
}

export default function CompositionDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { roleIn } = useMyGuilds();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(null); // entrada cuya build se muestra

  const load = useCallback(async () => {
    if (!UUID.test(id)) return setError('Esta composición no existe o es privada.');
    const { data: comp, error: err } = await supabase.from('compositions').select(COMP_SELECT).eq('id', id).maybeSingle();
    if (err) return setError(errorText(err));
    if (!comp) return setError('Esta composición no existe o es privada.');
    try {
      setData({ comp, ...(await hydrateCompositions([comp])) });
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    setError('');
    load();
  }, [load]);

  const comp = data?.comp;
  const entries = comp ? sortedEntries(comp) : [];
  const large = entries.length > MAX_FULL_SETS; // en dos columnas para no bajar tanto
  // Personal: la edita su dueño. Del gremio: su líder y oficiales.
  const canEdit =
    !!user && !!comp && (comp.guild_id ? canManageGuild(roleIn(comp.guild_id)) : comp.owner_id === user.id);
  const previewState = preview ? data?.states[preview.build_id] : null;

  return (
    <div className={`p-4 sm:p-8 space-y-4 mx-auto ${large ? 'max-w-7xl' : 'max-w-3xl'}`}>
      <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => navigate(-1)}>
        <ArrowLeft className="h-4 w-4" />
        Volver
      </Button>

      {error && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {error} <Link to="/composiciones/publicas" className="text-primary hover:underline">Ver composiciones públicas</Link>
          </CardContent>
        </Card>
      )}

      {!data && !error && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {comp && (
        <Card className="!bg-card/80 backdrop-blur-md">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <h1 className="text-xl font-bold flex items-center gap-2 flex-wrap">
                  {comp.name}
                  {comp.is_public ? (
                    <Badge variant="outline" className="text-xs gap-1 text-emerald-400 border-emerald-400/30">
                      <Globe className="h-3 w-3" />Pública
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs gap-1 text-muted-foreground">
                      <Lock className="h-3 w-3" />Privada
                    </Badge>
                  )}
                </h1>
                {comp.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{comp.description}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs">{compContent(comp).label}</Badge>
                  <CombatBadge of={comp} />
                  {comp.profiles?.username && <span className="text-xs text-muted-foreground">por {comp.profiles.username}</span>}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                {comp.is_public && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => navigator.clipboard.writeText(window.location.href).then(() => toast.success('Enlace copiado'))}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copiar enlace</span>
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="h-px bg-border" />

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {playersLabel(comp)}
              </p>
              {entries.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-6">Sin jugadores todavía</p>
              )}
              <div className={large ? 'grid grid-cols-1 lg:grid-cols-2 gap-2' : 'space-y-2'}>
                {entries.map((e) => (
                  <EntryRow key={e.id} entry={e} state={data.states[e.build_id]} onPreview={() => setPreview(e)} />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-2xl max-h-[90svh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="pb-3">
            <DialogTitle className="flex items-center gap-2 flex-wrap text-base pr-6">
              {preview && <RoleTag role={preview.role} size="sm" />}
              {preview?.builds?.name}
            </DialogTitle>
            <DialogDescription>{preview?.notes || ' '}</DialogDescription>
          </DialogHeader>
          {previewState && (
            <BuildPreview
              equipment={previewState.equipment}
              spells={previewState.spells}
              swaps={previewState.swaps}
              spellOptions={data.spellOptions}
            />
          )}
        </DialogContent>
      </Dialog>

      {canEdit && (
        <CompositionFormDialog
          open={editing}
          onOpenChange={setEditing}
          initial={editing ? { id: comp.id, meta: metaFromComposition(comp), entries } : null}
          onSaved={load}
        />
      )}
    </div>
  );
}
