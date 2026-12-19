import { useState } from 'react';
import { Loader2, Swords } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchEncounters, fetchPlayer, formatDateTime } from '@/lib/killboard';
import { EventCard } from './EventCard';

// Busca en la API las veces que tu personaje y este jugador se han matado.
export function Encounters({ server, character, player }) {
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [events, setEvents] = useState([]);
  const [scanned, setScanned] = useState(0);
  const [error, setError] = useState('');

  async function search() {
    setState('loading');
    setScanned(0);
    setError('');
    try {
      const mine = await fetchPlayer(server, character.id);
      const result = await fetchEncounters(
        server,
        { id: character.id, guildId: mine?.GuildId },
        { id: player.Id, guildId: player.GuildId },
        setScanned,
      );
      setEvents(result);
      setState('done');
    } catch (e) {
      setError(e.message);
      setState('error');
    }
  }

  const kills = events.filter((e) => e.kind === 'kill').length;
  const assists = events.filter((e) => e.kind === 'assist').length;
  const deaths = events.filter((e) => e.kind === 'death' && e.Killer.Id === player.Id).length;
  const helpedKill = events.filter((e) => e.kind === 'death' && e.Killer.Id !== player.Id).length;
  const oldest = events.length ? events[events.length - 1].TimeStamp : null;

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold flex items-center gap-2">
            <Swords className="h-4 w-4 text-primary" />
            Enfrentamientos con {character.name}
          </h3>
          <p className="text-xs text-muted-foreground">
            Kills y asistencias entre los dos: las veces que lo mataste o ayudaste a matarlo, y las que te mató o ayudó a matarte.
          </p>
        </div>
        <Button size="sm" variant={state === 'done' ? 'outline' : 'default'} onClick={search} disabled={state === 'loading'}>
          {state === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}
          {state === 'done' ? 'Buscar de nuevo' : 'Buscar enfrentamientos'}
        </Button>
      </div>

      {state === 'loading' && (
        <p className="text-sm text-muted-foreground">
          Revisando eventos de los gremios… {scanned > 0 && `${scanned} revisados`}
        </p>
      )}
      {state === 'error' && <p className="text-sm text-destructive">{error}</p>}

      {state === 'done' && (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-emerald-400">
              Lo mataste <b>{kills}</b> {kills === 1 ? 'vez' : 'veces'}
            </span>
            <span className="rounded-md bg-sky-500/15 px-2 py-1 text-sky-400">
              Ayudaste a matarlo <b>{assists}</b> {assists === 1 ? 'vez' : 'veces'}
            </span>
            <span className="rounded-md bg-red-500/15 px-2 py-1 text-red-400">
              Te mató <b>{deaths}</b> {deaths === 1 ? 'vez' : 'veces'}
            </span>
            <span className="rounded-md bg-orange-500/15 px-2 py-1 text-orange-400">
              Ayudó a matarte <b>{helpedKill}</b> {helpedKill === 1 ? 'vez' : 'veces'}
            </span>
          </div>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No encontré enfrentamientos entre ustedes.</p>
          ) : (
            <div className="space-y-2">
              {events.map((e) => (
                <EventCard key={`${e.kind}-${e.EventId}`} event={e} server={server} focusId={character.id} rivalId={player.Id} now={Date.now()} />
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground">
            Se revisan las últimas 10 kills y muertes de cada uno y las kills de sus gremios (unas 1000 por gremio)
            {oldest && `; el enfrentamiento más antiguo encontrado es del ${formatDateTime(oldest)}`}. Una muerte tuya más antigua solo
            aparece si el golpe final lo dio alguien de su gremio; si ninguno tiene gremio, solo se ven las últimas 10.
          </p>
        </>
      )}
    </div>
  );
}
