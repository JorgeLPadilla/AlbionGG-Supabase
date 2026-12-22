import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChefHat, ChevronDown, ChevronRight, Coins, FlaskConical, Hammer, Loader2, Search, Zap } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { itemImage, norm } from '@/lib/albion';
import {
  CATEGORIES, CATEGORY_LABEL, PRODUCTION_BONUS, RECIPES, RECIPE_BY_ID, TAXES, craftsFor, ingredientRows, recipeAt, returnRate,
} from '@/lib/crafting';
import { SERVERS, formatFame, lastServer } from '@/lib/killboard';
import { itemPrice, usePrices } from '@/lib/prices';
import { cn } from '@/lib/utils';

const TIERS = [1, 2, 3, 4, 5, 6, 7, 8];
const CAT_ICON = { FOOD: ChefHat, POTION: FlaskConical, INGREDIENT: Hammer };
const CAT_COLOR = { FOOD: 'text-amber-400', POTION: 'text-violet-400', INGREDIENT: 'text-orange-400' };
const SETTINGS_KEY = 'albion-crafting-settings';

const short = (n) => (n < 0 ? `-${formatFame(-n)}` : formatFame(n));
const silver = (n) => (n == null ? '—' : Math.round(n).toLocaleString('es-MX'));

function loadSettings() {
  try {
    return { city: false, focus: false, custom: '', tax: 'premium', ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return { city: false, focus: false, custom: '', tax: 'premium' };
  }
}

function Chip({ active, onClick, children, mono }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-xs px-2 py-1 rounded-md border transition-colors',
        mono && 'font-mono',
        active ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

export default function CraftingPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [tier, setTier] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(!params.get('r'));
  const [level, setLevel] = useState(0);
  const [mode, setMode] = useState('qty');
  const [value, setValue] = useState('');
  const [ingId, setIngId] = useState('');
  const [server, setServer] = useState(lastServer);
  const [settings, setSettings] = useState(loadSettings);

  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)), [settings]);

  const base = RECIPE_BY_ID.get(params.get('r')) ?? null;
  const recipe = base ? recipeAt(base, level) : null;

  const filtered = useMemo(
    () => RECIPES.filter((r) => (!cat || r.category === cat) && (!tier || r.tier === tier) && (!search || norm(r.name).includes(norm(search)))),
    [cat, tier, search],
  );

  function select(id) {
    setParams({ r: id });
    setLevel(0);
    setValue('');
    setIngId('');
    setMode('qty');
    setPickerOpen(false);
  }

  const bonus = PRODUCTION_BONUS.base + (settings.city ? PRODUCTION_BONUS.city : 0) + (settings.focus ? PRODUCTION_BONUS.focus : 0);
  const custom = settings.custom === '' ? null : Math.min(90, Math.max(0, Number(settings.custom)));
  const rrr = custom != null && !Number.isNaN(custom) ? custom / 100 : returnRate(bonus);
  const taxRate = TAXES.find((t) => t.id === settings.tax)?.rate ?? 0;

  const crafts = recipe ? craftsFor(recipe, { mode, value, ingId: ingId || recipe.ingredients[0]?.id, rrr }) : 0;
  const rows = recipe ? ingredientRows(recipe, crafts, rrr) : [];
  const produced = recipe ? crafts * recipe.amount : 0;

  const priceItems = recipe ? [{ Type: recipe.outputId, Quality: 1 }, ...recipe.ingredients.map((i) => ({ Type: i.id, Quality: 1 }))] : [];
  const pricesReady = usePrices(server, priceItems, !!recipe);
  const unit = (id) => itemPrice(server, { Type: id, Quality: 1, Count: 1 });
  let cost = 0;
  let costPartial = false;
  for (const r of rows) {
    const p = unit(r.id);
    if (p == null) costPartial = true;
    else cost += p * r.real;
  }
  const outUnit = recipe ? unit(recipe.outputId) : null;
  const gross = outUnit == null ? null : outUnit * produced;
  const net = gross == null ? null : gross * (1 - taxRate);
  const profit = net == null ? null : net - cost;

  const recipeList = (
    <div className="space-y-0.5">
      {filtered.map((r) => {
        const Icon = CAT_ICON[r.category];
        const active = r.id === base?.id;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => select(r.id)}
            className={cn(
              'w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-left transition-all border',
              active ? 'bg-primary/10 border-primary/30' : 'hover:bg-white/5 border-transparent',
            )}
          >
            <img src={itemImage(r.id, 0, 64)} alt="" className="h-8 w-8 shrink-0 object-contain" loading="lazy" />
            <div className="flex-1 min-w-0">
              <p className={cn('text-sm truncate', active ? 'text-primary font-semibold' : 'text-foreground font-medium')}>{r.name}</p>
              <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                <Icon className={cn('h-2.5 w-2.5', CAT_COLOR[r.category])} />
                T{r.tier} · {CATEGORY_LABEL[r.category]}{r.enchants.length ? ' · .1/.2/.3' : ''}
              </p>
            </div>
            <ChevronRight className={cn('h-3 w-3 shrink-0', active ? 'text-primary' : 'text-muted-foreground/30')} />
          </button>
        );
      })}
      {!filtered.length && <p className="text-center text-xs text-muted-foreground py-6">Sin resultados</p>}
    </div>
  );

  const filters = (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        <Input placeholder="Buscar receta…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-sm" />
      </div>
      <div className="flex flex-wrap gap-1">
        <Chip active={!cat} onClick={() => setCat('')}>Todo</Chip>
        {CATEGORIES.map((c) => <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</Chip>)}
      </div>
      <div className="flex flex-wrap gap-1">
        <Chip mono active={!tier} onClick={() => setTier(0)}>Todos</Chip>
        {TIERS.map((t) => <Chip mono key={t} active={tier === t} onClick={() => setTier(t)}>T{t}</Chip>)}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row min-h-full">
      {/* Lista de recetas: barra lateral en escritorio, acordeón en móvil */}
      <aside className="lg:w-80 lg:shrink-0 lg:border-r border-b lg:border-b-0 border-border/50 lg:h-[calc(100vh-7rem)] lg:sticky lg:top-0 flex flex-col">
        <button type="button" onClick={() => setPickerOpen((v) => !v)} className="lg:hidden w-full flex items-center justify-between px-4 py-3 text-left">
          <span className="text-sm font-semibold">{recipe ? `${recipe.name} · cambiar` : 'Seleccionar receta…'}</span>
          <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', pickerOpen && 'rotate-180')} />
        </button>
        <div className={cn('flex-col min-h-0 flex-1', pickerOpen ? 'flex' : 'hidden lg:flex')}>
          <div className="p-3 space-y-2 border-b border-border/40">
            <h2 className="hidden lg:block text-sm font-semibold">Calculadora de crafteo</h2>
            {filters}
          </div>
          <div className="flex-1 overflow-y-auto p-2 max-h-[60vh] lg:max-h-none">{recipeList}</div>
        </div>
      </aside>

      <section className="flex-1 min-w-0 p-4 lg:p-6">
        {!recipe ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-20 text-muted-foreground gap-2">
            <ChefHat className="h-10 w-10 opacity-50" />
            <p>Elige una receta de comida, poción o ingrediente.</p>
            <p className="text-xs">{RECIPES.length} recetas de los datos oficiales del juego.</p>
          </div>
        ) : (
          <div className="max-w-3xl space-y-5">
            {/* Encabezado */}
            <div className="flex items-center gap-4">
              <img src={itemImage(recipe.id, recipe.level, 128)} alt="" className="h-20 w-20 object-contain shrink-0" />
              <div className="min-w-0">
                <h1 className="text-xl font-bold text-foreground">{recipe.name}{recipe.level ? ` .${recipe.level}` : ''}</h1>
                <p className="text-sm text-muted-foreground">
                  T{recipe.tier} · {CATEGORY_LABEL[recipe.category]} · {recipe.amount} por crafteo · {recipe.focus.toLocaleString('es-MX')} de foco por crafteo
                </p>
                {base.enchants.length > 0 && (
                  <div className="flex gap-1 mt-2">
                    {[0, ...base.enchants.map((e) => e.level)].map((l) => (
                      <Chip key={l} mono active={level === l} onClick={() => setLevel(l)}>.{l}</Chip>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Cantidad */}
            <div className="rounded-xl border border-border/50 bg-card/60 p-4 space-y-3">
              <div className="flex flex-wrap gap-1">
                <Chip active={mode === 'qty'} onClick={() => { setMode('qty'); setValue(''); }}>Quiero fabricar…</Chip>
                <Chip active={mode === 'have'} onClick={() => { setMode('have'); setValue(''); }}>Tengo de un ingrediente…</Chip>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="number" min={1} value={value} onChange={(e) => setValue(e.target.value)} placeholder={mode === 'qty' ? `${recipe.amount}` : 'Cantidad'} className="w-32 h-9" />
                {mode === 'qty' ? (
                  <span className="text-sm text-muted-foreground">unidades de {recipe.name}</span>
                ) : (
                  <select value={ingId || recipe.ingredients[0]?.id} onChange={(e) => setIngId(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
                    {recipe.ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                )}
              </div>
              <p className="text-sm">
                <span className="font-semibold text-primary">{crafts.toLocaleString('es-MX')}</span> {crafts === 1 ? 'crafteo' : 'crafteos'} →{' '}
                <span className="font-semibold">{produced.toLocaleString('es-MX')}</span> {recipe.name}
                <span className="text-muted-foreground"> · foco total {(recipe.focus * crafts).toLocaleString('es-MX')}</span>
              </p>
            </div>

            {/* Retorno e impuestos */}
            <div className="rounded-xl border border-border/50 bg-card/60 p-4 space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <span className="font-semibold">Retorno de recursos: <span className="text-primary">{(rrr * 100).toFixed(1)} %</span></span>
                <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                  <input type="checkbox" checked={settings.city} onChange={(e) => setSettings({ ...settings, city: e.target.checked, custom: '' })} />
                  Bono de ciudad (+{PRODUCTION_BONUS.city} %)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                  <input type="checkbox" checked={settings.focus} onChange={(e) => setSettings({ ...settings, focus: e.target.checked, custom: '' })} />
                  <Zap className="h-3.5 w-3.5 text-sky-400" />Con foco (+{PRODUCTION_BONUS.focus} %)
                </label>
                <label className="flex items-center gap-1.5 text-muted-foreground">
                  Otro %
                  <Input type="number" min={0} max={90} step="0.1" value={settings.custom} onChange={(e) => setSettings({ ...settings, custom: e.target.value })} className="w-20 h-7 text-sm" />
                </label>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Bono de producción {custom != null ? 'personalizado' : `${bonus} %`} en ciudad real (18 % base). El retorno es un promedio: al inicio necesitas el material completo y una parte te vuelve al craftear.
              </p>
            </div>

            {/* Ingredientes */}
            <div className="rounded-xl border border-border/50 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-white/[0.03] text-xs text-muted-foreground">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Ingrediente</th>
                    <th className="text-right font-medium px-3 py-2">Por crafteo</th>
                    <th className="text-right font-medium px-3 py-2">Total</th>
                    <th className="text-right font-medium px-3 py-2">Gasto real</th>
                    <th className="text-right font-medium px-3 py-2 hidden sm:table-cell">Precio</th>
                    <th className="text-right font-medium px-3 py-2">Costo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const p = unit(r.id);
                    const isEnchant = recipe.level > 0 && /FISHSAUCE|ALCHEMY_EXTRACT/.test(r.id);
                    const sub = RECIPE_BY_ID.get(r.id);
                    return (
                      <tr key={r.id} className={cn('border-t border-border/40', isEnchant && 'bg-violet-500/5')}>
                        <td className="px-3 py-1.5">
                          <div className="flex items-center gap-2">
                            <img src={itemImage(r.id, 0, 64)} alt="" className="h-8 w-8 object-contain" loading="lazy" />
                            <div className="min-w-0">
                              {sub ? (
                                <button type="button" onClick={() => select(sub.id)} className="truncate hover:text-primary hover:underline text-left" title="Ver su receta">{r.name}</button>
                              ) : (
                                <span className="truncate">{r.name}</span>
                              )}
                              {r.noReturn && <p className="text-[10px] text-muted-foreground">No se devuelve</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{r.count}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{r.total.toLocaleString('es-MX')}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums font-semibold" title={r.returned ? `Te vuelven ≈ ${r.returned.toLocaleString('es-MX')}` : undefined}>
                          {r.real.toLocaleString('es-MX')}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground hidden sm:table-cell">{p == null ? (pricesReady ? '—' : '…') : silver(p)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{p == null ? '—' : silver(p * r.real)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Ganancia */}
            <div className="rounded-xl border border-border/50 bg-card/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Coins className="h-4 w-4 text-primary" />
                <span className="font-semibold">Precios de mercado</span>
                <select value={server} onChange={(e) => setServer(e.target.value)} className="h-7 rounded-md border border-input bg-transparent px-1.5 text-xs">
                  {SERVERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <select value={settings.tax} onChange={(e) => setSettings({ ...settings, tax: e.target.value })} className="h-7 rounded-md border border-input bg-transparent px-1.5 text-xs">
                  {TAXES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
                {!pricesReady && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <p className="text-[11px] text-muted-foreground">Costo de ingredientes</p>
                  <p className="font-semibold tabular-nums">{costPartial && cost === 0 ? '—' : `${costPartial ? '≈ ' : ''}${formatFame(cost)}`}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Valor de venta ({produced})</p>
                  <p className="font-semibold tabular-nums">{gross == null ? '—' : formatFame(gross)}</p>
                  {outUnit != null && <p className="text-[10px] text-muted-foreground">{silver(outUnit)} c/u</p>}
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Después de impuestos</p>
                  <p className="font-semibold tabular-nums">{net == null ? '—' : formatFame(net)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Ganancia</p>
                  <p className={cn('font-bold tabular-nums', profit == null ? '' : profit >= 0 ? 'text-green-400' : 'text-red-400')}>
                    {profit == null ? '—' : `${costPartial ? '≈ ' : ''}${profit >= 0 ? '+' : ''}${short(profit)}`}
                  </p>
                  {profit != null && cost > 0 && <p className="text-[10px] text-muted-foreground">{((profit / cost) * 100).toFixed(0)} % sobre el costo</p>}
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Precio promedio de ventas de los últimos 30 días en las ciudades (Albion Online Data Project, datos de la comunidad).
                {costPartial && ' A algún ingrediente le falta precio: el costo es parcial.'}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
