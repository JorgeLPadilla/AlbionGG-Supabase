import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Link2, Loader2, Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BuildPreview } from '@/components/builds/BuildPreview';
import { BuildFormDialog } from '@/components/builds/BuildFormDialog';
import { CombatBadge } from '@/components/builds/Combat';
import { contentLabel } from '@/lib/albion';
import { useAuth } from '@/lib/auth';
import { canManageGuild, useMyGuilds } from '@/lib/guilds';
import { BUILD_SELECT, hydrate, metaFromBuild, toState } from '@/lib/builds';
import { errorText, supabase } from '@/lib/supabase';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Página para compartir una build con su enlace.
export default function BuildDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { roleIn } = useMyGuilds();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    if (!UUID.test(id)) return setError('Esta build no existe o es privada.');
    const { data: build, error: err } = await supabase.from('builds').select(BUILD_SELECT).eq('id', id).maybeSingle();
    if (err) return setError(errorText(err));
    if (!build) return setError('Esta build no existe o es privada.');
    try {
      const catalog = await hydrate([build]);
      setData({ build, ...toState(build, catalog.items), spellOptions: catalog.spellOptions });
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    setError('');
    load();
  }, [load]);

  // Edita su dueño o, si es del gremio, sus líderes y oficiales.
  const build = data?.build;
  const isOwner =
    !!user && !!build && (build.owner_id === user.id || (!!build.guild_id && canManageGuild(roleIn(build.guild_id))));

  return (
    <div className="p-4 sm:p-8 space-y-4 max-w-3xl mx-auto">
      <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => navigate(-1)}>
        <ArrowLeft className="h-4 w-4" />
        Volver
      </Button>

      {error && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {error} <Link to="/" className="text-primary hover:underline">Ver builds públicas</Link>
          </CardContent>
        </Card>
      )}

      {!data && !error && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {data && (
        <Card className="!bg-card/80 backdrop-blur-md">
          <CardHeader className="space-y-2">
            <div className="flex items-start justify-between gap-3">
              <CardTitle className="text-xl">{data.build.name}</CardTitle>
              <div className="flex gap-2 shrink-0">
                {data.build.is_public && (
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
                {isOwner && (
                  <Button size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" className="text-xs">{contentLabel(data.build)}</Badge>
              <CombatBadge of={data.build} />
              {data.build.profiles?.username && (
                <span className="text-xs text-muted-foreground">por {data.build.profiles.username}</span>
              )}
            </div>
            {data.build.description && <p className="text-sm text-muted-foreground whitespace-pre-line">{data.build.description}</p>}
          </CardHeader>
          <CardContent>
            <BuildPreview equipment={data.equipment} spells={data.spells} swaps={data.swaps} spellOptions={data.spellOptions} />
          </CardContent>
        </Card>
      )}

      {isOwner && (
        <BuildFormDialog
          open={editing}
          onOpenChange={setEditing}
          initial={
            editing
              ? {
                  id: data.build.id,
                  meta: metaFromBuild(data.build),
                  equipment: data.equipment,
                  spells: data.spells,
                  swaps: data.swaps,
                  spellOptions: data.spellOptions,
                }
              : null
          }
          onSaved={load}
        />
      )}
    </div>
  );
}
