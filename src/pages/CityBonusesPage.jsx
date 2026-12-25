import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, PartyPopper, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { itemImage } from '@/lib/albion';
import { CATEGORY_BY_ID, CITIES, fetchDailyBonuses, isRest, searchCategories } from '@/lib/cityBonuses';
import { PRODUCTION_BONUS, returnRate } from '@/lib/crafting';
import { SERVERS, lastServer } from '@/lib/killboard';
import { cn } from '@/lib/utils';

const CITY_COLOR = {
  Thetford: 'bg-purple-400', Lymhurst: 'bg-green-400', Bridgewatch: 'bg-orange-400', Martlock: 'bg-sky-400',
  'Fort Sterling': 'bg-slate-100', Caerleon: 'bg-red-500', Brecilien: 'bg-fuchsia-300',
};
const rate = (pct) => `${(returnRate(pct) * 100).toFixed(1)} %`;

function timeLeft(ms) {
  const min = Math.max(0, Math.ceil(ms / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

function DailyTag({ pct }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-xs font-semibold text-emerald-300 whitespace-nowrap">
      <PartyPopper className="h-3 w-3" /> +{pct} % solo hoy
    </span>
  );
}

function CategoryCard({ cat, daily }) {
  const main = cat.cities.filter((c) => !isRest(c.city));
  const rests = cat.cities.filter((c) => isRest(c.city));
  const extra = daily?.pct ?? 0;
  return (
    <div className={cn('rounded-xl border bg-card/60 p-4', extra ? 'border-emerald-500/50' : 'border-border')} data-category={cat.id}>
      <div className="flex items-center gap-3">
        <img src={itemImage(cat.match?.id ?? cat.icon, 0, 96)} alt="" className="h-12 w-12 shrink-0 object-contain" loading="lazy" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">{cat.name}</p>
          {cat.match && <p className="truncate text-xs text-muted-foreground">Incluye {cat.match.name}</p>}
        </div>
        {extra > 0 && <DailyTag pct={extra} />}
      </div>

      {main.map(({ city, pct }) => (
        <div key={city} className="mt-3">
          <div className="flex items-center gap-2">
            <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', CITY_COLOR[city])} />
            <span className="flex-1 text-lg font-bold">{city}</span>
            <span className={cn('text-2xl font-bold tabular-nums', extra ? 'text-emerald-300' : 'text-primary')}>+{pct + extra} %</span>
          </div>
          {extra > 0 && (
            <p className="text-right text-xs text-muted-foreground">
              {pct} % de la ciudad + <span className="text-emerald-300">{extra} % del día</span>
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Te devuelve {rate(CITIES[city][cat.refining ? 'refine' : 'craft'] + pct + extra)} de los materiales ·{' '}
            {rate(CITIES[city][cat.refining ? 'refine' : 'craft'] + pct + extra + PRODUCTION_BONUS.focus)} con foco
          </p>
        </div>
      ))}

      {(rests.length > 0 || extra > 0) && (
        <p className="mt-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
          {rests.map((c) => `${c.city} (Outlands): +${c.pct + extra} %`).join(' · ')}
          {rests.length > 0 && extra > 0 && ' · '}
          {extra > 0 && `Otras ciudades: +${extra} % hoy`}
        </p>
      )}
    </div>
  );
}

export default function CityBonusesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const setQ = (v) => setParams(v ? { q: v } : {}, { replace: true });
  const [server, setServer] = useState(lastServer);
  const [state, setState] = useState({ status: 'loading', list: [] });
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // Se vuelve a pedir cada 10 min: tras el cambio de día tarda en aparecer hasta que algún jugador lo reporta.
  useEffect(() => {
    const ctrl = new AbortController();
    const load = () =>
      fetchDailyBonuses(server, ctrl.signal)
        .then((list) => setState({ status: 'ok', list }))
        .catch((e) => {
          if (e.name !== 'AbortError') setState((s) => (s.list.length ? s : { status: 'error', list: [] }));
        });
    setState({ status: 'loading', list: [] });
    load();
    const t = setInterval(load, 10 * 60000);
    return () => {
      ctrl.abort();
      clearInterval(t);
    };
  }, [server]);

  const today = state.list.filter((b) => b.start <= now && now < b.end);
  const dailyOf = (id) => today.find((b) => b.category === id);
  const results = useMemo(() => searchCategories(q), [q]);
  // Sin búsqueda, primero lo que hoy tiene bono extra.
  const shown = q ? results : [...results].sort((a, b) => (dailyOf(b.id) ? 1 : 0) - (dailyOf(a.id) ? 1 : 0));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold"><MapPin className="h-5 w-5 text-primary" /> Bonos de ciudad</h1>
          <p className="text-sm text-muted-foreground">En qué ciudad conviene fabricar o refinar cada cosa.</p>
        </div>
        <div className="flex gap-1" role="group" aria-label="Servidor">
          {SERVERS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={server === s.id}
              onClick={() => setServer(s.id)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs transition-colors',
                server === s.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300"><PartyPopper className="h-4 w-4" /> Bonos de hoy</span>
          {today.map((b) => {
            const c = CATEGORY_BY_ID.get(b.category);
            return c && (
              <button
                key={b.category}
                type="button"
                onClick={() => setQ(c.name)}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-card/60 py-1 pl-1.5 pr-2.5 text-sm transition-colors hover:bg-emerald-500/15"
              >
                <img src={itemImage(c.icon, 0, 64)} alt="" className="h-7 w-7 object-contain" />
                {c.name} <b className="text-emerald-300">+{b.pct} %</b>
              </button>
            );
          })}
          {today.length > 0 && <span className="text-xs text-muted-foreground">Terminan en {timeLeft(Math.min(...today.map((b) => b.end)) - now)}</span>}
          {!today.length && (
            <span className="text-sm text-muted-foreground">
              {state.status === 'loading' ? 'Cargando…'
                : state.status === 'error' ? 'No se pudieron consultar. Abajo solo se ven los bonos fijos.'
                  : 'Ningún jugador ha reportado los de hoy en este servidor. Abajo solo se ven los bonos fijos.'}
            </span>
          )}
        </div>
      </section>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          aria-label="Buscar bono"
          placeholder="Busca espadas, capas, claymore, Lymhurst…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-11 pl-9 pr-9 text-base"
        />
        {q && (
          <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {shown.length ? (
        <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => <CategoryCard key={c.id} cat={c} daily={dailyOf(c.id)} />)}
        </div>
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">Nada coincide con “{q}”. Prueba con el tipo de ítem, por ejemplo “espadas”.</p>
      )}

      <p className="text-xs text-muted-foreground">
        Todas las ciudades dan además un {CITIES.Caerleon.craft} % base, que ya está contado en los materiales devueltos. Los bonos del día cambian con el
        mantenimiento del servidor y los reportan jugadores del Albion Online Data Project.
      </p>
    </div>
  );
}
