import { useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { SERVERS, formatFame, rememberServer, searchPlayers } from '@/lib/killboard';
import { cn } from '@/lib/utils';

// Busca jugadores por nombre y muestra los resultados con gremio y fama, para poder
// confirmar que es la persona correcta aunque el nombre tenga símbolos o números raros.
export function PlayerSearch({ server, onServerChange, onSelect, renderAction, placeholder = 'Nombre del jugador', autoFocus }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (query.trim().length < 2) return setError('Escribe al menos 2 caracteres');
    setLoading(true);
    setError('');
    try {
      setResults(await searchPlayers(server, query));
    } catch (err) {
      setError(err.message);
      setResults(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="flex gap-2">
        <select
          value={server}
          onChange={(e) => {
            rememberServer(e.target.value);
            onServerChange(e.target.value);
            setResults(null);
          }}
          className={cn(selectCls, 'w-28 shrink-0')}
          aria-label="Servidor"
        >
          {SERVERS.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className="flex-1 min-w-0"
          maxLength={64}
        />
        <Button type="submit" disabled={loading} className="shrink-0">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          <span className="hidden sm:inline">Buscar</span>
        </Button>
      </form>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {results?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No hay jugadores con ese nombre en {SERVERS.find((s) => s.id === server)?.label}. Revisa el servidor y la escritura.
        </p>
      )}

      {results?.length > 0 && (
        <div className="rounded-lg border border-border divide-y divide-border/60 max-h-80 overflow-y-auto bg-card">
          {results.map((p) => (
            <div key={p.Id} className="flex items-center gap-3 px-3 py-2 transition-colors hover:bg-accent/40">
              <button
                type="button"
                onClick={() => {
                  onSelect?.(p);
                  setResults(null);
                }}
                className="flex-1 min-w-0 text-left"
              >
                <p className="font-semibold truncate hover:text-primary">{p.Name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {[p.AllianceName && `[${p.AllianceName}]`, p.GuildName || 'Sin gremio'].filter(Boolean).join(' ')}
                  {' · '}Kills {formatFame(p.KillFame)} · Muertes {formatFame(p.DeathFame)}
                </p>
              </button>
              {renderAction?.(p, () => setResults(null))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
