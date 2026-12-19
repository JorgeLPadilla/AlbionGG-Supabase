import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Crosshair, Eye, Loader2, RefreshCw, Star, StarOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PlayerSearch } from '@/components/killboard/PlayerSearch';
import { EventCard } from '@/components/killboard/EventCard';
import { Encounters } from '@/components/killboard/Encounters';
import { ProfitStats } from '@/components/killboard/ProfitStats';
import { useAuth } from '@/lib/auth';
import { errorText } from '@/lib/supabase';
import {
  SERVER_SHORT,
  activityStatus,
  addTracked,
  clearAlbionCache,
  eventTime,
  fetchPlayer,
  fetchPlayerAssists,
  fetchPlayerEvents,
  mergeEvents,
  fetchTracked,
  formatFame,
  isServer,
  lastServer,
  playerPath,
  timeAgo,
  useMyCharacter,
} from '@/lib/killboard';
import { cn } from '@/lib/utils';

const FILTERS = [
  { id: 'all', label: 'Todo' },
  { id: 'kill', label: 'Kills' },
  { id: 'assist', label: 'Asistencias' },
  { id: 'death', label: 'Muertes' },
];

function Stat({ label, value, className, title, small }) {
  return (
    <div
      className={cn('rounded-lg border border-border/60 bg-background/40 px-3', small ? 'py-1.5' : 'py-2', title && 'cursor-help')}
      title={title}
    >
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('font-bold', small ? 'text-base' : 'text-lg', className)}>{value}</p>
    </div>
  );
}

const fmtFull = (n) => (n ?? 0).toLocaleString('es-MX');
const breakdown = (rows) => rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${fmtFull(v)}`).join('\n');

// Fama de vida del jugador. La total suma todas las categorías que da la API.
function fameStats(player) {
  const l = player.LifetimeStatistics ?? {};
  const pve = l.PvE ?? {};
  const gat = l.Gathering ?? {};
  const pvp = player.KillFame ?? 0;
  const pveTotal = pve.Total ?? 0;
  const gathering = gat.All?.Total ?? 0;
  const crafting = l.Crafting?.Total ?? 0;
  const others = (l.FishingFame ?? 0) + (l.FarmingFame ?? 0) + (l.CrystalLeague ?? 0);
  return {
    total: pvp + pveTotal + gathering + crafting + others,
    totalTitle: breakdown([
      ['PvP', pvp], ['PvE', pveTotal], ['Recolección', gathering], ['Artesanía', crafting],
      ['Pesca', l.FishingFame], ['Granja', l.FarmingFame], ['Liga de cristal', l.CrystalLeague],
    ]),
    pvp,
    pve: pveTotal,
    pveTitle: breakdown([
      ['Hellgate', pve.Hellgate], ['Mists', pve.Mists], ['Avalon', pve.Avalon],
      ['Mazmorras corruptas', pve.CorruptedDungeon], ['Tierras exteriores', pve.Outlands], ['Reales', pve.Royal],
    ]),
    gathering,
    gatheringTitle: breakdown([
      ['Fibra', gat.Fiber?.Total], ['Piel', gat.Hide?.Total], ['Mineral', gat.Ore?.Total],
      ['Piedra', gat.Rock?.Total], ['Madera', gat.Wood?.Total],
    ]),
    crafting,
  };
}

export default function KillboardPage() {
  const { server: routeServer, playerId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { loading: charLoading, character, setCharacter } = useMyCharacter();
  const [server, setServer] = useState(() => (isServer(routeServer) ? routeServer : lastServer()));

  useEffect(() => {
    if (isServer(routeServer)) setServer(routeServer);
  }, [routeServer]);

  const open = (p, srv = server) => navigate(playerPath(srv, p.Id));

  // Sin jugador en la URL: abre tu personaje si lo tienes configurado.
  if (!playerId) {
    if (charLoading) {
      return (
        <div className="flex justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (character) return <Navigate to={playerPath(character.server, character.id)} replace />;
  }

  return (
    <div className="p-4 sm:p-8 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Crosshair className="h-6 w-6 text-primary" />
            Killboard
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">Kills y muertes recientes de cualquier jugador, en vivo desde Albion</p>
        </div>
        {user && (
          <Button variant="outline" size="sm" onClick={() => navigate('/killboard/rastreados')}>
            <Eye className="h-4 w-4" />
            Jugadores rastreados
          </Button>
        )}
      </div>

      <PlayerSearch server={server} onServerChange={setServer} onSelect={(p) => open(p)} autoFocus={!playerId} />

      {!playerId && (
        <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground space-y-1">
          <p>Busca a un jugador por su nombre en el juego y elige el correcto de la lista.</p>
          {user ? (
            <p>
              Si es tu personaje, márcalo con <Star className="inline h-3.5 w-3.5 text-primary" /> <b>Es mi personaje</b> y el
              killboard lo abrirá directamente la próxima vez.
            </p>
          ) : (
            <p>
              <Link to="/login" className="text-primary hover:underline">Inicia sesión</Link> para guardar tu personaje y rastrear
              jugadores.
            </p>
          )}
        </div>
      )}

      {playerId && isServer(routeServer) && (
        <PlayerView
          key={`${routeServer}/${playerId}`}
          server={routeServer}
          playerId={playerId}
          character={character}
          setCharacter={setCharacter}
        />
      )}
      {playerId && !isServer(routeServer) && <p className="text-sm text-destructive">Servidor no válido.</p>}
    </div>
  );
}

function PlayerView({ server, playerId, character, setCharacter }) {
  const { user } = useAuth();
  const [player, setPlayer] = useState(undefined);
  const [events, setEvents] = useState(null);
  const [assists, setAssists] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState('all');
  const [tracked, setTracked] = useState(false);
  const [busy, setBusy] = useState('');
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const [p, ev] = await Promise.all([fetchPlayer(server, playerId), fetchPlayerEvents(server, playerId)]);
      setPlayer(p);
      setEvents(ev);
      setNow(Date.now());
      // Las asistencias salen de los eventos del gremio: llegan después, sin bloquear la lista.
      if (p?.GuildId) {
        fetchPlayerAssists(server, playerId, p.GuildId)
          .then(setAssists)
          .catch(() => setAssists((prev) => prev ?? []));
      } else {
        setAssists([]);
      }
    } catch (e) {
      setError(e.message);
      setPlayer((prev) => prev ?? null);
    } finally {
      setRefreshing(false);
    }
  }, [server, playerId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!user) return;
    fetchTracked()
      .then((list) => setTracked(list.some((t) => t.server === server && t.player_id === playerId)))
      .catch(() => {});
  }, [user, server, playerId]);

  if (player === undefined) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!player) {
    return <p className="text-sm text-destructive">{error || 'No se encontró a ese jugador.'}</p>;
  }

  const isMine = character?.server === server && character?.id === player.Id;
  const all = mergeEvents(events ?? [], assists ?? []);
  const last = all.length ? eventTime(all[0]) : null;
  const status = activityStatus(last, now);
  const shown = all.filter((e) => filter === 'all' || e.kind === filter);
  const kills = events?.filter((e) => e.kind === 'kill').length ?? 0;
  const deaths = events?.filter((e) => e.kind === 'death').length ?? 0;
  const assistCount = assists?.length ?? 0;
  const assistsLoading = events !== null && assists === null;
  const guild = [player.AllianceTag && `[${player.AllianceTag}]`, player.GuildName].filter(Boolean).join(' ');

  async function toggleMine() {
    setBusy('mine');
    try {
      await setCharacter(isMine ? null : { server, id: player.Id, name: player.Name });
      toast.success(isMine ? 'Quitaste tu personaje' : `${player.Name} es ahora tu personaje`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy('');
    }
  }

  async function track() {
    setBusy('track');
    try {
      await addTracked(server, player);
      setTracked(true);
      toast.success(`Rastreando a ${player.Name}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-bold truncate">{player.Name}</h2>
              <Badge variant="outline">{SERVER_SHORT[server]}</Badge>
              {isMine && (
                <Badge>
                  <Star className="h-3 w-3 mr-1" />
                  Tu personaje
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{guild || 'Sin gremio'}</p>
            <p className="text-xs mt-1 inline-flex items-center gap-1.5" style={{ color: status.color }}>
              <span className="h-2 w-2 rounded-full" style={{ background: status.color }} />
              {status.label}
              {last && <span className="text-muted-foreground">· última actividad {timeAgo(last, now)}</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                clearAlbionCache();
                load();
              }}
              disabled={refreshing}
            >
              <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
              Actualizar
            </Button>
            {user && (
              <>
                {/* Con un personaje ya guardado, solo se puede quitar desde su propio perfil. */}
                {!character && (
                  <Button size="sm" onClick={toggleMine} disabled={busy === 'mine'}>
                    <Star className="h-4 w-4" />
                    Es mi personaje
                  </Button>
                )}
                {!isMine && (
                  <Button variant="outline" size="sm" onClick={track} disabled={tracked || busy === 'track'}>
                    <Eye className="h-4 w-4" />
                    {tracked ? 'Rastreado' : 'Rastrear'}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {(() => {
          const f = fameStats(player);
          return (
            <div className="space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Stat label="Fama total" value={formatFame(f.total)} className="text-primary" title={f.totalTitle} />
                <Stat label="Fama PvP" value={formatFame(f.pvp)} className="text-emerald-400" title={`Fama de kills: ${fmtFull(f.pvp)}`} />
                <Stat label="Fama PvE" value={formatFame(f.pve)} className="text-sky-400" title={f.pveTitle} />
                <Stat label="Ratio" value={(player.FameRatio ?? 0).toFixed(2)} title="Fama de kills ÷ fama de muertes" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Stat small label="Fama de muertes" value={formatFame(player.DeathFame)} className="text-red-400" title={fmtFull(player.DeathFame)} />
                <Stat small label="Recolección" value={formatFame(f.gathering)} className="text-muted-foreground" title={f.gatheringTitle} />
                <Stat small label="Artesanía" value={formatFame(f.crafting)} className="text-muted-foreground" title={fmtFull(f.crafting)} />
              </div>
            </div>
          );
        })()}

        <ProfitStats server={server} events={all} now={now} />

        {isMine && (
          <button
            type="button"
            onClick={toggleMine}
            disabled={busy === 'mine'}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground/70 hover:text-destructive transition-colors"
          >
            <StarOff className="h-3 w-3" />
            Este no es mi personaje
          </button>
        )}
      </div>

      {user && character && !isMine && character.server === server && (
        <Encounters server={server} character={character} player={player} />
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-1 rounded-lg border border-border p-1 bg-card">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'px-3 py-1 rounded-md text-sm transition-colors',
                filter === f.id ? 'bg-primary/15 text-primary font-semibold' : 'text-muted-foreground hover:text-foreground hover:bg-accent',
              )}
            >
              {f.label}
              {f.id === 'kill' && ` (${kills})`}
              {f.id === 'assist' && (assistsLoading ? <Loader2 className="inline h-3 w-3 ml-1 animate-spin" /> : ` (${assistCount})`)}
              {f.id === 'death' && ` (${deaths})`}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground max-w-md text-right">
          Últimas 10 kills y 10 muertes.{' '}
          {player.GuildId
            ? 'Asistencias de las kills recientes de su gremio (cuando el golpe final lo dio alguien de su gremio).'
            : 'Sin gremio: la API no permite ver sus asistencias.'}
        </p>
      </div>

      <div className="space-y-2">
        {shown.map((e) => (
          <EventCard key={`${e.kind}-${e.EventId}`} event={e} server={server} focusId={player.Id} now={now} />
        ))}
        {filter === 'assist' && assistsLoading && (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {events && shown.length === 0 && !(filter === 'assist' && assistsLoading) && (
          <p className="text-sm text-muted-foreground py-6 text-center">Sin eventos recientes.</p>
        )}
      </div>
    </div>
  );
}

