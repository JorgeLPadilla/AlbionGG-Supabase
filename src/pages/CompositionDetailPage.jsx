import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink, Link2, Loader2, Pencil, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BuildPreview } from '@/components/builds/BuildPreview';
import { RoleTag } from '@/components/compositions/RoleTag';
import { CompositionFormDialog } from '@/components/compositions/CompositionFormDialog';
import { contentLabel } from '@/lib/albion';
import { useAuth } from '@/lib/auth';
import {
  COMP_SELECT,
  ROLES,
  hydrateCompositions,
  metaFromComposition,
  roleCounts,
  sortedEntries,
  totalPlayers,
} from '@/lib/compositions';
import { errorText, supabase } from '@/lib/supabase';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Composición completa, agrupada por rol, con el equipo de cada build.
export default function CompositionDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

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
  const total = totalPlayers(entries);
  // Por ahora solo edita el dueño; con gremios, también sus oficiales (la BD ya lo permite).
  const canEdit = user && comp && !comp.guild_id && comp.owner_id === user.id;

  return (
    <div className="p-4 sm:p-8 space-y-4 max-w-5xl mx-auto">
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
        <>
          <Card className="!bg-card/80 backdrop-blur-md">
            <CardHeader className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="text-xl">{comp.name}</CardTitle>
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
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-xs">{contentLabel({ ...comp, party_size: null })}</Badge>
                <Badge variant="outline" className="text-xs gap-1">
                  <Users className="h-3 w-3" />
                  {total}
                  {comp.party_size ? ` / ${comp.party_size}` : ''} jugadores
                </Badge>
                {comp.profiles?.username && <span className="text-xs text-muted-foreground">por {comp.profiles.username}</span>}
              </div>
              {entries.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {roleCounts(entries).map(({ role, count }) => (
                    <RoleTag key={role.id} role={role.id} count={count} />
                  ))}
                </div>
              )}
              {comp.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{comp.description}</p>}
            </CardHeader>
          </Card>

          {entries.length === 0 && <p className="text-sm text-muted-foreground italic">Esta composición aún no tiene puestos.</p>}

          {ROLES.filter((r) => entries.some((e) => e.role === r.id)).map((role) => (
            <section key={role.id} className="space-y-2">
              <div className="flex items-center gap-2">
                <RoleTag role={role.id} />
                <span className="text-xs text-muted-foreground">
                  {totalPlayers(entries.filter((e) => e.role === role.id))} jugadores
                </span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {entries
                  .filter((e) => e.role === role.id)
                  .map((e) => {
                    const state = data.states[e.build_id];
                    return (
                      <div
                        key={e.id}
                        className="rounded-xl border bg-card p-4 space-y-3"
                        style={{ borderColor: `${role.color}40`, borderLeft: `3px solid ${role.color}` }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm truncate">
                              {e.builds ? e.builds.name : <span className="italic text-muted-foreground">Build eliminada</span>}
                            </p>
                            {e.notes && <p className="text-xs text-muted-foreground mt-0.5">{e.notes}</p>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className="text-xs font-bold px-2 py-0.5 rounded"
                              style={{ color: role.color, background: role.bg }}
                              title="Jugadores en este puesto"
                            >
                              ×{e.quantity}
                            </span>
                            {e.builds && (
                              <Button variant="ghost" size="icon" className="h-7 w-7" asChild title="Abrir build">
                                <Link to={`/builds/${e.build_id}`}>
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Link>
                              </Button>
                            )}
                          </div>
                        </div>
                        {state && (
                          <BuildPreview compact equipment={state.equipment} spells={state.spells} spellOptions={data.spellOptions} />
                        )}
                      </div>
                    );
                  })}
              </div>
            </section>
          ))}
        </>
      )}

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
