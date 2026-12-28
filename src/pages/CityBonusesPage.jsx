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

// Lo que devuelve de los materiales, sin foco y con foco.
function returnsOf(cat, city, pct) {
  const base = CITIES[city][cat.refining ? 'refine' : 'craft'] + pct;
  return [rate(base), rate(base + PRODUCTION_BONUS.focus)];
}
const mainCity = (cat) => cat.cities.find((c) => !isRest(c.city));

const SECTIONS = [
  ['Armas', (c) => !c.refining && WEAPONS.has(c.id)],
  ['Armaduras', (c) => /^(plate|leather|cloth)_/.test(c.id)],
  ['Accesorios y consumibles', (c) => !c.refining && !WEAPONS.has(c.id) && !/^(plate|leather|cloth|meat)_/.test(c.id)],
  ['Refinado', (c) => c.refining],
  ['Carnicería', (c) => c.id.startsWith('meat_')],
];
const WEAPONS = new Set([
  'sword', 'axe', 'mace', 'hammer', 'crossbow', 'knuckles', 'bow', 'spear', 'dagger', 'quarterstaff', 'shapeshifterstaff',
  'naturestaff', 'firestaff', 'froststaff', 'arcanestaff', 'holystaff', 'cursestaff',
]);

function CategoryRow({ cat, daily }) {
  const { city, pct } = mainCity(cat);
  const rests = cat.cities.filter((c) => isRest(c.city)).map((c) => c.city);
  const extra = daily?.pct ?? 0;
  const [plain, focus] = returnsOf(cat, city, pct + extra);
  return (
    <div
      data-category={cat.id}
      title={`${[city, ...rests].join(' y ')}: +${pct + extra} %. Devuelve ${plain} de los materiales, ${focus} con foco`}
      className={cn('flex items-center gap-2.5 rounded-lg border bg-card px-2.5 py-2', extra ? 'border-emerald-500/50' : 'border-border')}
    >
      <img src={itemImage(cat.match?.id ?? cat.icon, 0, 96)} alt="" className="h-10 w-10 shrink-0 object-contain" loading="lazy" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-tight">{cat.name}</p>
        {cat.match && <p className="truncate text-[11px] leading-tight text-muted-foreground">{cat.match.name}</p>}
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
          <span className={cn('h-2 w-2 shrink-0 rounded-full', CITY_COLOR[city])} />
          <span className="shrink-0 text-foreground/90">{city}</span>
          {rests.length > 0 && <span className="truncate text-[11px] text-muted-foreground">o {rests.join(', ')}</span>}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn('text-lg font-bold leading-none tabular-nums', extra ? 'text-emerald-300' : 'text-primary')}>+{pct + extra} %</p>
        {extra > 0 && <p className="mt-1 text-[11px] leading-none text-emerald-300">{pct} + {extra} hoy</p>}
      </div>
    </div>
  );
}

function Section({ title, cats, dailyOf }) {
  // Lo que devuelven es igual en casi toda la sección: se dice una vez arriba en vez de repetirlo en cada fila.
  const returns = [...new Set(cats.map((c) => returnsOf(c, mainCity(c).city, mainCity(c).pct).join(' · ')))];
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-semibold">{title}</h2>
        {returns.length === 1 && <p className="text-xs text-muted-foreground">Devuelve {returns[0]} con foco</p>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {cats.map((c) => <CategoryRow key={c.id} cat={c} daily={dailyOf(c.id)} />)}
      </div>
    </section>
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
  const sections = SECTIONS.map(([title, has]) => [title, results.filter(has)]).filter(([, cats]) => cats.length);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6">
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
            if (!c) return null;
            const { city, pct } = mainCity(c);
            const [plain, focus] = returnsOf(c, city, pct + b.pct);
            return (
              <button
                key={b.category}
                type="button"
                onClick={() => setQ(c.name)}
                className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-card py-1.5 pl-2 pr-3 text-left text-sm transition-colors hover:bg-emerald-500/15"
              >
                <img src={itemImage(c.icon, 0, 64)} alt="" className="h-8 w-8 shrink-0 object-contain" />
                <span className="leading-tight">
                  {c.name} <b className="text-emerald-300">+{b.pct} % en todas</b>
                  <span className="block text-[11px] text-muted-foreground">{city} +{pct + b.pct} %: devuelve {plain} · {focus} con foco</span>
                </span>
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

      {sections.length ? (
        sections.map(([title, cats]) => <Section key={title} title={title} cats={cats} dailyOf={dailyOf} />)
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
