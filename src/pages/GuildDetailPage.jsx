import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft, Copy, Crown, Link2, Loader2, LogOut, Pencil, RefreshCw, Shield, ShieldCheck, Swords, Trash2, User, UserMinus, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/form-field';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import BuildsPage from '@/pages/BuildsPage';
import CompositionsPage from '@/pages/CompositionsPage';
import { useAuth } from '@/lib/auth';
import {
  GUILD_ROLE_LABEL, GUILD_ROLE_ORDER, canManageGuild, deleteGuild, fetchGuild, inviteLink, leaveGuild,
  regenerateCode, removeMember, setMemberRole, updateGuild,
} from '@/lib/guilds';
import { errorText } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_ICON = { leader: Crown, officer: ShieldCheck, member: User };

const TABS = [
  { id: 'builds', label: 'Builds', icon: Swords },
  { id: 'comps', label: 'Composiciones', icon: Users },
  { id: 'members', label: 'Miembros', icon: Shield },
];

export default function GuildDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [guild, setGuild] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('builds');
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({ name: '', tag: '' });
  const [confirm, setConfirm] = useState(null); // { title, description, run }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!UUID.test(id)) return setError('Este gremio no existe o no eres miembro.');
    try {
      const g = await fetchGuild(id);
      if (!g) return setError('Este gremio no existe o no eres miembro.');
      setGuild(g);
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);

  useEffect(() => {
    setGuild(null);
    setError('');
    load();
  }, [load]);

  const members = [...(guild?.guild_members ?? [])].sort(
    (a, b) =>
      GUILD_ROLE_ORDER[a.role] - GUILD_ROLE_ORDER[b.role] ||
      (a.profiles?.username ?? '').localeCompare(b.profiles?.username ?? ''),
  );
  const myRole = members.find((m) => m.user_id === user.id)?.role ?? null;
  const isLeader = myRole === 'leader';
  const manager = canManageGuild(myRole);

  const copy = (text, msg) => navigator.clipboard.writeText(text).then(() => toast.success(msg));

  async function run(action, success) {
    setBusy(true);
    try {
      await action();
      if (success) toast.success(success);
      setConfirm(null);
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveGuild(e) {
    e.preventDefault();
    if (form.name.trim().length < 2) return toast.error('El nombre debe tener al menos 2 caracteres');
    if (await run(() => updateGuild(id, form.name.trim(), form.tag.trim()), 'Gremio actualizado')) {
      setEditOpen(false);
      load();
    }
  }

  const changeRole = (m, role) => {
    if (role === 'leader') {
      return setConfirm({
        title: `¿Pasar el liderazgo a ${m.profiles?.username}?`,
        confirmLabel: 'Transferir', destructive: false,
        description: 'Tú quedarás como oficial y ya no podrás cambiar rangos ni borrar el gremio.',
        run: () => run(() => setMemberRole(id, m.user_id, 'leader'), 'Liderazgo transferido').then((ok) => ok && load()),
      });
    }
    run(() => setMemberRole(id, m.user_id, role), 'Rango actualizado').then((ok) => ok && load());
  };

  if (error) {
    return (
      <div className="p-4 sm:p-8 max-w-3xl mx-auto">
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {error} <Link to="/gremios" className="text-primary hover:underline">Ir a Mis Gremios</Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!guild) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8 space-y-5">
      <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={() => navigate('/gremios')}>
        <ArrowLeft className="h-4 w-4" />
        Mis Gremios
      </Button>

      {/* Cabecera */}
      <Card className="!bg-card/80 backdrop-blur-md">
        <CardContent className="p-5 flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="h-12 w-12 rounded-xl bg-primary/10 border border-primary/30 flex items-center justify-center shrink-0">
              <Shield className="h-6 w-6 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold truncate">
                {guild.tag && <span className="text-primary mr-1.5">[{guild.tag}]</span>}
                {guild.name}
              </h1>
              <p className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                <span>{members.length} {members.length === 1 ? 'miembro' : 'miembros'}</span>
                <span>·</span>
                <span>Tu rango: {GUILD_ROLE_LABEL[myRole]}</span>
              </p>
            </div>
          </div>

          {/* Invitación */}
          <div className="rounded-lg border border-border bg-background/60 px-3 py-2 flex items-center gap-2 flex-wrap">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Código de invitación</p>
              <p className="font-mono text-lg font-bold tracking-[0.2em] text-primary">{guild.invite_code}</p>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" title="Copiar código" onClick={() => copy(guild.invite_code, 'Código copiado')}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Copiar enlace de invitación"
                onClick={() => copy(inviteLink(guild.invite_code), 'Enlace de invitación copiado')}
              >
                <Link2 className="h-4 w-4" />
              </Button>
              {manager && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  title="Generar un código nuevo (el anterior deja de servir)"
                  onClick={() =>
                    setConfirm({
                      title: '¿Generar un código nuevo?',
                      confirmLabel: 'Generar', destructive: false,
                      description: 'El código y el enlace actuales dejarán de funcionar. Los miembros actuales no se ven afectados.',
                      run: () => run(() => regenerateCode(id), 'Código nuevo generado').then((ok) => ok && load()),
                    })
                  }
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Pestañas */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                tab === t.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border',
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {t.id === 'members' && <span className="text-xs opacity-70">({members.length})</span>}
            </button>
          );
        })}
      </div>

      {tab === 'builds' && <BuildsPage mode="guild" guildId={id} canManage={manager} embedded />}
      {tab === 'comps' && <CompositionsPage mode="guild" guildId={id} canManage={manager} embedded />}

      {tab === 'members' && (
        <div className="space-y-4 max-w-3xl">
          <div className="rounded-xl border border-border bg-card divide-y divide-border">
            {members.map((m) => {
              const Icon = ROLE_ICON[m.role];
              const isMe = m.user_id === user.id;
              const canKick = !isMe && m.role !== 'leader' && (isLeader || (myRole === 'officer' && m.role === 'member'));
              return (
                <div key={m.user_id} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-accent/30">
                  <Icon className={cn('h-4 w-4 shrink-0', m.role === 'leader' ? 'text-primary' : 'text-muted-foreground')} />
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">
                    {m.profiles?.username ?? 'Jugador'}
                    {isMe && <span className="text-muted-foreground font-normal"> (tú)</span>}
                  </span>
                  {isLeader && !isMe ? (
                    <select
                      aria-label="Rango"
                      value={m.role}
                      disabled={busy}
                      onChange={(e) => changeRole(m, e.target.value)}
                      className={`${selectCls} h-8 w-28`}
                    >
                      <option value="member">Miembro</option>
                      <option value="officer">Oficial</option>
                      <option value="leader">Líder</option>
                    </select>
                  ) : (
                    <Badge variant={m.role === 'leader' ? 'default' : 'outline'} className="text-xs">
                      {GUILD_ROLE_LABEL[m.role]}
                    </Badge>
                  )}
                  {canKick ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Expulsar"
                      className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() =>
                        setConfirm({
                          title: `¿Expulsar a ${m.profiles?.username}?`,
                          confirmLabel: 'Expulsar',
                          description: 'Dejará de ver las builds y composiciones del gremio. Puede volver a unirse con el código.',
                          run: () => run(() => removeMember(id, m.user_id), 'Miembro expulsado').then((ok) => ok && load()),
                        })
                      }
                    >
                      <UserMinus className="h-4 w-4" />
                    </Button>
                  ) : (
                    <span className="w-8" />
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground">
            Líder y oficiales crean y editan las builds y composiciones del gremio; los miembros solo las ven.
          </p>

          <div className="flex flex-wrap gap-2">
            {isLeader && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setForm({ name: guild.name, tag: guild.tag ?? '' });
                  setEditOpen(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar gremio
              </Button>
            )}
            {!isLeader && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() =>
                  setConfirm({
                    title: '¿Salir del gremio?',
                    confirmLabel: 'Salir',
                    description: 'Dejarás de ver sus builds y composiciones. Tus builds del gremio se quedan en el gremio.',
                    run: () => run(() => leaveGuild(id), 'Saliste del gremio').then((ok) => ok && navigate('/gremios')),
                  })
                }
              >
                <LogOut className="h-3.5 w-3.5" />
                Salir del gremio
              </Button>
            )}
            {isLeader && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() =>
                  setConfirm({
                    title: `¿Borrar el gremio "${guild.name}"?`,
                    confirmLabel: 'Borrar gremio',
                    description:
                      'Se borra el gremio y sus miembros salen. Sus builds y composiciones no se pierden: vuelven a ser privadas de quien las creó.',
                    run: () => run(() => deleteGuild(id), 'Gremio borrado').then((ok) => ok && navigate('/gremios')),
                  })
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
                Borrar gremio
              </Button>
            )}
          </div>
        </div>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editar gremio</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveGuild} className="space-y-4">
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <FormField label="Nombre" required>
                <Input maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </FormField>
              <FormField label="Tag">
                <Input
                  maxLength={6}
                  className="uppercase"
                  value={form.tag}
                  onChange={(e) => setForm({ ...form, tag: e.target.value.toUpperCase() })}
                />
              </FormField>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">Cancelar</Button>
              </DialogClose>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={confirm?.title}
        description={confirm?.description}
        confirmLabel={confirm?.confirmLabel}
        destructive={confirm?.destructive ?? true}
        onConfirm={() => confirm?.run()}
        isPending={busy}
      />
    </div>
  );
}
