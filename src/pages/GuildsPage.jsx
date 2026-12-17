import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronRight, KeyRound, Loader2, Plus, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/form-field';
import { useAuth } from '@/lib/auth';
import { GUILD_ROLE_LABEL, createGuild, fetchMyGuilds, guildLabel, joinGuild } from '@/lib/guilds';
import { errorText } from '@/lib/supabase';

export default function GuildsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [guilds, setGuilds] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    fetchMyGuilds(user.id)
      .then(setGuilds)
      .catch((e) => setError(errorText(e)));
  }, [user]);

  async function create(e) {
    e.preventDefault();
    if (name.trim().length < 2) return toast.error('El nombre debe tener al menos 2 caracteres');
    setBusy('create');
    try {
      const id = await createGuild(name.trim(), tag.trim());
      toast.success('Gremio creado');
      navigate(`/gremios/${id}`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy('');
    }
  }

  async function join(e) {
    e.preventDefault();
    if (!code.trim()) return toast.error('Escribe el código de invitación');
    setBusy('join');
    try {
      const id = await joinGuild(code.trim());
      toast.success('Te uniste al gremio');
      navigate(`/gremios/${id}`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Mis Gremios</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Builds y composiciones privadas que solo ven los miembros de tu gremio
        </p>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {guilds === null && !error && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {guilds?.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {guilds.map((g) => (
            <button
              key={g.id}
              onClick={() => navigate(`/gremios/${g.id}`)}
              className="group text-left rounded-xl border border-border bg-card p-4 flex items-center gap-3 transition-all duration-150 hover:border-primary/40 hover:-translate-y-px hover:shadow-lg hover:shadow-primary/5"
            >
              <div className="h-10 w-10 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center shrink-0">
                <Shield className="h-5 w-5 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold truncate transition-colors group-hover:text-primary">{guildLabel(g)}</p>
                <Badge variant="outline" className="text-xs mt-1">{GUILD_ROLE_LABEL[g.my_role]}</Badge>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            </button>
          ))}
        </div>
      )}

      {guilds?.length === 0 && (
        <p className="text-sm text-muted-foreground">Aún no perteneces a ningún gremio. Crea uno o únete con un código.</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Unirme con código
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={join} className="space-y-3">
              <FormField label="Código de invitación">
                <Input
                  placeholder="ABCD2345"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  className="font-mono tracking-widest uppercase"
                />
              </FormField>
              <Button type="submit" variant="outline" className="w-full" disabled={busy === 'join'}>
                {busy === 'join' && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Unirme
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              Crear gremio
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="space-y-3">
              <div className="grid grid-cols-[1fr_6rem] gap-2">
                <FormField label="Nombre" required>
                  <Input placeholder="Los Lobos" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
                </FormField>
                <FormField label="Tag">
                  <Input
                    placeholder="LOB"
                    maxLength={6}
                    value={tag}
                    onChange={(e) => setTag(e.target.value.toUpperCase())}
                    className="uppercase"
                  />
                </FormField>
              </div>
              <Button type="submit" className="w-full" disabled={busy === 'create'}>
                {busy === 'create' && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Crear
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
