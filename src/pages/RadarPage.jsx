import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Bookmark, Check, ChevronDown, Columns2, Eye, Loader2, LogOut, Pause, Play, RotateCcw, Rows3, Skull, SlidersHorizontal, Swords } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { CaptionedSlot, GearSlot } from '@/components/killboard/EventItem';
import { EventRecap } from '@/components/killboard/EventRecap';
import { PRESETS, Segmented } from '@/components/killboard/DuoParts';
import { useQuickProfile } from '@/components/killboard/QuickProfile';
import { DEFAULT_FILTERS, beep, useRadar } from '@/components/killboard/RadarProvider';
import { useAuth } from '@/lib/auth';
import { SERVERS, formatFame, formatNumber, helpersText, timeAgo } from '@/lib/killboard';
import { GEAR_LEVELS, killersIn, weaponBase, weaponOf } from '@/lib/radar';
import { cn } from '@/lib/utils';

const GEAR = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Mount'];
const EXTRA_GEAR = ['Bag', 'Food', 'Potion']; // solo en 1 columna, donde sobra ancho
const ROWS = 100; // con 8 horas de historial puede haber cientos de dúos
const LAYOUT_KEY = 'albion-radar-layout-v2';
const AGES = [
  { value: 10, label: '10 minutos' },
  { value: 20, label: '20 minutos' },
  { value: 30, label: '30 minutos' },
  { value: 60, label: '1 hora' },
  { value: 120, label: '2 horas' },
  { value: 240, label: '4 horas' },
  { value: 480, label: '8 horas' },
  { value: 0, label: 'Todo (24 horas)' },
];
const DEATH_PRESETS = [
  { id: 'tagged', label: 'DPS + healer y oneshot' },
  { id: 'healer', label: 'Solo DPS + healer' },
  { id: 'oneshot', label: 'Solo oneshot' },
  { id: 'all', label: 'Todos los dúos' },
];
const SHORT_PRESETS = PRESETS.map((p) => ({ ...p, label: { all: 'Todos', healer: 'Healer', oneshot: 'Oneshot' }[p.id] }));
// Brillo de los dúos recién aparecidos, para encontrarlos de un vistazo.
const GLOW = {
  healer: 'radar-new border-emerald-400 bg-emerald-500/15 [--glow:#34d399]',
  oneshot: 'radar-new border-orange-400 bg-orange-500/15 [--glow:#fb923c]',
  other: 'radar-new border-primary bg-primary/15 [--glow:var(--primary)]',
};
const SOUND_KINDS = [
  { id: 'healer', label: 'Solo DPS + healer' },
  { id: 'oneshot', label: 'Solo oneshot' },
  { id: 'all', label: 'Cualquier dúo de la lista' },
];
const STRIPE = { healer: 'bg-emerald-400', oneshot: 'bg-orange-400' };

// 45 min, 1h 58m
const shortTime = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${min % 60}m`);
const minutes = (time, now) => Math.max(0, Math.round((now - time) / 60e3));
const gearLabel = (v) => GEAR_LEVELS.find((g) => g.value === v)?.label.split(' ')[0];

export default function RadarPage() {
  const radar = useRadar();
  const { filters, patchFilters, stats, loading, now, list, counts, fallen, gone, paused, setPaused, server, markShown, waiting } = radar;
  const [view, setView] = useState('duos'); // solo en pantallas angostas, donde no caben las dos columnas
  const [single, setSingle] = useState(() => localStorage.getItem(LAYOUT_KEY) !== 'extended');
  const [recap, setRecap] = useState(null);
  useEffect(() => localStorage.setItem(LAYOUT_KEY, single ? 'single' : 'extended'), [single]);
  const [limit, setLimit] = useState(ROWS);
  const period = filters.maxAge > 60 ? `últimas ${filters.maxAge / 60} horas` : filters.maxAge ? 'última hora' : 'últimas 24 horas';
  const quick = useQuickProfile();
  // El brillo de los nuevos empieza a contar cuando de verdad se ven.
  useEffect(() => {
    const mark = () => !document.hidden && markShown(list.slice(0, limit));
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [list, limit, markShown]);
  const failed = !stats.lastPoll; // terminó la carga y nunca hubo respuesta
  // Mientras carga, una lista vacía no significa que no haya nadie.
  const count = (items) => ((loading || failed) && !items.length ? undefined : items.length);
  const soundOn = filters.soundDuo || filters.soundDeath;

  return (
    <div className="flex h-full flex-col">
      {/* Todo en una sola línea: los filtros se abren solo cuando hacen falta. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card/80 px-3 py-1.5">
        <Segmented options={SHORT_PRESETS} value={filters.preset} onChange={(preset) => patchFilters({ preset })} counts={(loading || failed) && !counts.all ? undefined : counts} news={waiting} />
        <FiltersMenu radar={radar} />
        <ActiveChips filters={filters} patch={patchFilters} />

        <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
          {stats.error ? (
            <span className="max-w-xs truncate text-destructive" title={stats.error}>{stats.error}</span>
          ) : (
            <span
              className="flex items-center gap-1.5"
              title={`${stats.source === 'collector' ? `${formatNumber(stats.events)} kills del historial compartido.` : `${formatNumber(stats.events)} kills leídas desde este navegador (el recolector no está activo).`} "Retraso" es la antigüedad de la kill más nueva que publicó la API de Albion.`}
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <span className={cn('h-2 w-2 rounded-full', paused ? 'bg-muted-foreground' : 'bg-emerald-400 animate-pulse')} />
              )}
              {loading ? (stats.lastPoll ? 'Actualizando…' : 'Cargando…') : paused ? 'En pausa' : stats.lastPoll ? timeAgo(stats.lastPoll, now) : 'Reintentando…'}
              {!loading && stats.newest && <span className="hidden md:inline">· retraso de la API {shortTime(minutes(stats.newest, now))}</span>}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            className="ml-2 hidden lg:inline-flex"
            title={single ? 'Cambiar a vista extendida (2 columnas de dúos)' : 'Cambiar a 1 sola columna de dúos'}
            onClick={() => setSingle(!single)}
          >
            {single ? <Columns2 className="h-4 w-4" /> : <Rows3 className="h-4 w-4" />}
            {single ? 'Vista extendida' : '1 columna'}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', soundOn && 'text-primary')}
            title={soundOn ? 'Silenciar avisos' : 'Avisar con sonido de dúos nuevos y dúos caídos'}
            onClick={() => {
              // Al volver a activar se respeta lo que estaba elegido antes de silenciar.
              const [duo, death] = filters.soundLast ?? [true, true];
              patchFilters(
                soundOn
                  ? { soundDuo: false, soundDeath: false, soundLast: [filters.soundDuo, filters.soundDeath] }
                  : { soundDuo: duo, soundDeath: death },
              );
              if (!soundOn) beep(duo ? 'duo' : 'death');
            }}
          >
            {soundOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title={paused ? 'Reanudar' : 'Pausar'} onClick={() => setPaused(!paused)}>
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </Button>
        </div>

        <div className="w-full lg:hidden">
          <Segmented
            options={[{ id: 'duos', label: 'Activos' }, { id: 'gone', label: 'Se fueron' }, { id: 'fallen', label: 'Caídos' }]}
            value={view}
            onChange={setView}
            counts={{ duos: count(list), gone: count(gone), fallen: count(fallen) }}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <section className={cn('min-w-0 flex-1 overflow-y-auto p-2', single && '@container/list', view !== 'duos' && 'hidden lg:block')}>
          {list.length === 0 && loading ? (
            <Searching label="Buscando dúos recientes…" rows={6} tall />
          ) : list.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {failed ? 'No se pudo cargar el radar. Se vuelve a intentar solo en unos segundos.' : 'Ningún dúo con estos filtros todavía. El radar sigue escuchando…'}
            </p>
          ) : (
            <div className={cn('grid gap-1.5', !single && '[grid-template-columns:repeat(auto-fill,minmax(min(100%,max(600px,40%)),1fr))]')}>
              {list.slice(0, limit).map((d) => (
                <DuoRow key={d.key} duo={d} radar={radar} wide={single} onDeath={(event) => setRecap({ event, kind: 'death', focus: event.Victim.Id })} onKill={() => setRecap({ event: d.event, kind: 'kill', focus: d.event.Killer.Id })} />
              ))}
            </div>
          )}
          {list.length > limit && (
            <Button variant="outline" size="sm" className="mx-auto mt-2 flex" onClick={() => setLimit(limit + ROWS)}>
              Mostrar más ({list.length - limit})
            </Button>
          )}
        </section>

        <section
          className={cn(
            'w-full shrink-0 flex-col border-border bg-card/40 lg:flex lg:w-[340px] lg:border-l',
            view === 'duos' ? 'hidden' : 'flex',
            quick.target && 'lg:hidden', // el perfil rápido ocupa su lugar
          )}
        >
          <h2
            className="hidden items-center gap-1.5 border-b border-border px-3 py-2 text-sm font-semibold lg:flex"
            title="Dúos que estaban en el radar y se fueron a mundo abierto, Ávalon, ZvZ o Hellgate. Aquí sigues viendo si caen."
          >
            <LogOut className="h-4 w-4 text-amber-400" />
            Se fueron del radar{count(gone) != null && ` (${gone.length})`}
            <span className="ml-auto text-[11px] font-normal text-muted-foreground">{period}</span>
          </h2>
          {/* Cada lista con su propio scroll: ninguna empuja a la otra fuera de la pantalla. */}
          <div className={cn('space-y-1.5 overflow-y-auto p-2 lg:block', gone.length ? 'min-h-0 flex-1' : 'shrink-0', view === 'fallen' && 'hidden')}>
            {gone.length === 0 && loading && <Searching label="Buscando quién se fue…" rows={2} />}
            {gone.length === 0 && !loading && !failed && <p className="py-3 text-center text-xs text-muted-foreground">Ningún dúo que pase tus filtros se ha ido.</p>}
            {gone.map((d) => (
              <GoneCard key={d.key} duo={d} radar={radar} onKill={(event) => setRecap({ event, kind: 'death', focus: event.Victim.Id })} />
            ))}
          </div>
          <h2
            className="hidden border-t items-center gap-1.5 border-b border-border px-3 py-2 text-sm font-semibold lg:flex"
            title="Dúos que murieron hace poco. Tus rastreados salen siempre; los demás, según los filtros."
          >
            <Skull className="h-4 w-4 text-red-400" />
            Dúos caídos{count(fallen) != null && ` (${fallen.length})`}
            <span className="ml-auto text-[11px] font-normal text-muted-foreground">{period}</span>
          </h2>
          <div className={cn('min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2 lg:block', view === 'gone' && 'hidden')}>
            {fallen.length === 0 && loading && <Searching label="Buscando caídos…" rows={3} />}
            {fallen.length === 0 && !loading && !failed && (
              <p className="py-6 text-center text-xs text-muted-foreground">Nadie que pase tus filtros ha caído todavía.</p>
            )}
            {fallen.map((g) => (
              <FallenCard key={g.key} g={g} radar={radar} onKill={(event) => setRecap({ event, kind: 'death', focus: event.Victim.Id })} />
            ))}
          </div>
        </section>
      </div>

      {recap && (
        <EventRecap
          key={recap.event.EventId}
          event={recap.event}
          server={server}
          focusId={recap.focus}
          kind={recap.kind}
          now={now}
          open
          onOpenChange={(o) => !o && setRecap(null)}
        />
      )}
    </div>
  );
}

// Cuenta regresiva de un dúo que murió y se va a quitar de la lista.
function LeavingIn({ at }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span
      className="rounded bg-red-500/20 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-red-200"
      title='Tienes activo "Ocultar a los que murieron". Si vuelven a matar, regresan a la lista.'
    >
      Se quita en {Math.max(0, Math.ceil((at - now) / 1000))} s
    </span>
  );
}

// Mientras carga: tarjetas vacías con la forma de las de verdad.
function Searching({ label, rows, tall }) {
  return (
    <div role="status" className="space-y-1.5">
      <p className="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
        <Loader2 className={cn('animate-spin text-primary', tall ? 'h-5 w-5' : 'h-4 w-4')} />
        {label}
      </p>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="animate-pulse space-y-2 rounded-lg border border-border bg-card p-2"
          style={{ opacity: 1 - i / (rows + 1), animationDelay: `${i * 120}ms` }}
        >
          {[0, 1].map((m) => (
            <div key={m} className="flex items-center gap-2">
              <span className={cn('h-3 shrink-0 rounded bg-foreground/10', tall ? 'w-20 sm:w-32' : 'w-14')} />
              {Array.from({ length: tall ? 6 : 5 }, (_, j) => (
                <span key={j} className={cn('min-w-0 rounded bg-foreground/10', tall ? 'h-9 w-9 sm:h-11 sm:w-11' : 'h-8 w-8')} />
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function DuoRow({ duo, radar, onKill, onDeath, wide }) {
  const { user } = useAuth();
  const quick = useQuickProfile();
  const { server, names, now, myId, isTracked, isFresh, isNewDuo, dismissNew, trackPlayers, saveDuo } = radar;
  const min = minutes(duo.time, now);
  const fresh = isFresh(duo.event.EventId);
  const glow = isNewDuo(duo);
  const openProfile = () => {
    dismissNew(duo);
    quick.open(server, duo.members);
  };
  const tracked = duo.members.every((m) => isTracked(server, m.Id));
  const dead = duo.deaths.length > 0;
  const [showKillers, setShowKillers] = useState(false);
  const lastDeath = dead && duo.deaths.reduce((a, b) => (b.time > a.time ? b : a));
  const selected = quick.target?.members.length === 2 && duo.members.every((m) => quick.target.members.some((x) => x.Id === m.Id));
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      title="Ver el perfil rápido de los dos"
      onClick={openProfile}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && openProfile()}
      className={cn(
        'flex cursor-pointer items-stretch gap-2 overflow-hidden rounded-lg border bg-card pr-1 transition-colors hover:border-primary/60 hover:bg-accent/40',
        duo.leavesAt ? 'border-red-500/80 bg-red-500/10' : selected ? 'border-primary' : duo.mine ? 'border-primary/60 bg-primary/10' : glow ? (GLOW[duo.tags[0]] ?? GLOW.other) : fresh ? 'border-emerald-400/70' : 'border-border',
      )}
    >
      <span className={cn('w-1 shrink-0', STRIPE[duo.tags[0]] ?? 'bg-border')} />
      <div className="flex w-12 shrink-0 flex-col items-center justify-center text-center leading-tight">
        <span className={cn('text-lg font-bold tabular-nums', min <= 10 ? 'text-emerald-400' : min <= 20 ? 'text-amber-300' : 'text-muted-foreground')}>
          {min < 60 ? min : `${Math.floor(min / 60)}h`}
        </span>
        <span className={cn('text-muted-foreground', min < 60 ? 'text-[10px]' : 'text-sm font-bold leading-none tabular-nums')}>{min < 60 ? 'min' : `${min % 60}m`}</span>
        <span className="text-[10px] text-muted-foreground" title={`${duo.kills} ${duo.kills === 1 ? 'kill vista' : 'kills vistas'}`}>
          <Swords className="mr-0.5 inline h-2.5 w-2.5" />
          {duo.kills}
        </span>
        {duo.crowdFight && (
          <span
            className="mt-0.5 rounded bg-sky-500/15 px-1 text-[9px] font-semibold text-sky-300"
            title={`En su última pelea se metió más gente (${duo.crowdFight.outsiders} de fuera), pero seguían los dos juntos y con las mismas armas`}
          >
            +{duo.crowdFight.outsiders} GENTE
          </span>
        )}
        {duo.openWorld && (
          <span className="mt-0.5 rounded bg-red-500/20 px-1 text-[9px] font-semibold text-red-300" title="En las últimas 2 horas mataron o murieron ante un grupo de 3 o más, pelearon donde alguien iba en grupo de 3 o más (Ávalon) o en una batalla de 10 o más, o pelean casi siempre con más gente">ABIERTO</span>
        )}
        {!duo.openWorld && !duo.confirmed && (
          <span
            className="mt-0.5 rounded bg-amber-500/15 px-1 text-center text-[9px] font-semibold leading-tight text-amber-300"
            title="Solo se le ha visto una kill de los dos solos: todavía no hay pruebas suficientes de que esté en Duo Mists"
          >
            SIN CONFIRMAR
          </span>
        )}
        {glow && <span className="mt-0.5 rounded bg-foreground px-1 text-[10px] font-bold text-background">NUEVO</span>}
      </div>

      {/* Se mide este hueco, no la pantalla: también se angosta al abrir el perfil rápido o con 2 columnas. */}
      <div className="@container/duo min-w-0 flex-1 py-1.5">
        <div className={cn('space-y-1', dead && 'opacity-50')}>
          {duo.members.map((m) => (
            <div key={m.Id} className="min-w-0 @[470px]/duo:flex @[470px]/duo:items-center @[470px]/duo:gap-2">
              {/* Nombre a la izquierda con ancho fijo: las armas de los dos quedan alineadas una sobre otra. */}
              <div className="flex min-w-0 items-baseline gap-1.5 @[470px]/duo:block @[470px]/duo:w-44 @[470px]/duo:shrink-0 @[470px]/duo:leading-tight">
                <p className="flex max-w-[60%] shrink-0 items-center gap-1 text-sm font-semibold @[470px]/duo:max-w-none">
                  <span className="truncate">{m.Name}</span>
                  {duo.mine && (
                    <span className={cn('shrink-0 rounded px-1 text-[10px] font-bold leading-4', m.Id === myId ? 'bg-primary text-primary-foreground' : 'bg-primary/20 text-primary')}>
                      {m.Id === myId ? 'TÚ' : 'TU DÚO'}
                    </span>
                  )}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {m.AverageItemPower > 0 && <span className="mr-1.5 text-xs font-bold text-primary">{Math.round(m.AverageItemPower)}</span>}
                  {names[weaponBase(weaponOf(m))]}
                </p>
              </div>
              {/* Siempre en una fila: los íconos se encogen y, si ni así, se quita la montura. */}
              <div className="flex min-w-0 flex-1 gap-px">
                {GEAR.map((slot) =>
                  m.AverageItemPower > 0 || m.Equipment?.[slot]?.Type ? (
                    <GearSlot
                      key={slot}
                      equipment={m.Equipment}
                      slot={slot}
                      size={48}
                      fluid={m.AverageItemPower > 0}
                      className={slot === 'Mount' ? 'hidden @[340px]/duo:block' : undefined}
                    />
                  ) : null,
                )}
                {wide &&
                  m.AverageItemPower > 0 &&
                  EXTRA_GEAR.map((slot) => (
                    <div key={slot} className="hidden @4xl/list:block">
                      <GearSlot equipment={m.Equipment} slot={slot} size={48} />
                    </div>
                  ))}
                {!(m.AverageItemPower > 0) && (
                  <span className="self-center pl-1.5 text-[11px] leading-tight text-muted-foreground">
                    No pegó en la kill: la API solo da su arma
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
        {dead && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="flex items-center gap-1 text-xs font-semibold text-red-400">
              <Skull className="h-3 w-3 shrink-0" />
              {duo.deaths.length === 2 ? 'Cayeron los dos' : `Cayó ${lastDeath.event.Victim.Name}`} {timeAgo(lastDeath.time, now)}
              <span className="font-normal text-muted-foreground">· {helpersText(lastDeath.event)}</span>
            </p>
            {duo.leavesAt && <LeavingIn at={duo.leavesAt} />}
            <KillersToggle open={showKillers} onClick={stop(() => setShowKillers(!showKillers))} />
            {showKillers && <Killers event={lastDeath.event} others={duo.deaths.map((d) => d.event)} onClick={stop(() => onDeath(lastDeath.event))} className="flex-wrap gap-x-4 gap-y-1" />}
          </div>
        )}
      </div>

      {wide && <LastKill event={duo.event} onClick={stop(onKill)} />}

      <div className="flex shrink-0 flex-col items-center justify-center">
        <IconBtn title={`Ver su última kill: ${duo.event.Victim.Name}, ${formatFame(duo.event.TotalVictimKillFame)} de fama`} onClick={stop(onKill)}>
          <Swords className="h-3.5 w-3.5" />
        </IconBtn>
        {user && (
          <>
            <IconBtn title="Guardar en pre-rastreados" onClick={stop(() => saveDuo(duo))}>
              <Bookmark className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn
              title={tracked ? 'Ya rastreas a los dos' : 'Rastrear dúo'}
              disabled={tracked}
              onClick={stop(() => trackPlayers(server, duo.members))}
              className={tracked ? 'text-primary' : ''}
            >
              {tracked ? <Check className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </IconBtn>
          </>
        )}
      </div>
    </div>
  );
}

// Botón que despliega a quienes hicieron la kill.
function KillersToggle({ open, onClick, className }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 rounded-md border border-red-500/50 bg-red-500/15 px-2 py-1 text-xs font-semibold text-red-300 transition-colors hover:border-red-400 hover:bg-red-500/30 hover:text-red-200',
        className,
      )}
    >
      {open ? 'Ocultar killer' : 'Ver killer'}
      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
    </button>
  );
}

const BRIEF = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape'];

// Quién los mató, con su set en chico. Al hacer clic se abre el recap de esa muerte.
// `stacked`: nombre arriba y set a todo el ancho, para la columna angosta de caídos.
function Killers({ event, others, max = 2, onClick, className, stacked }) {
  const killers = killersIn(event, others);
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ver el recap de esta muerte"
      className={cn('flex rounded-md border border-red-500/30 bg-red-500/5 px-2 py-1 text-left transition-colors hover:border-red-400', className)}
    >
      {killers.slice(0, max).map((k) => (
        <span key={k.Id} className={cn('flex min-w-0', stacked ? 'flex-col gap-0.5' : 'flex-wrap items-center gap-x-1.5')}>
          <span className={cn('min-w-0 leading-tight', stacked ? 'flex items-baseline gap-1.5' : 'w-24 shrink')}>
            <span className="block truncate text-xs font-semibold">{k.Name}</span>
            {k.AverageItemPower > 0 && <span className="block text-[11px] font-bold text-primary">{Math.round(k.AverageItemPower)}</span>}
          </span>
          <span className="flex max-w-full gap-px" style={{ width: (stacked ? 47 : 41) * BRIEF.length }}>
            {BRIEF.map((slot) =>
              k.AverageItemPower > 0 || k.Equipment?.[slot]?.Type ? (
                <CaptionedSlot key={slot} equipment={k.Equipment} slot={slot} size={stacked ? 46 : 40} fluid />
              ) : null,
            )}
            {!k.Equipment?.MainHand?.Type && <span className="whitespace-nowrap text-[11px] text-muted-foreground">equipo sin datos</span>}
          </span>
        </span>
      ))}
      {killers.length > max && <span className="self-center text-[11px] text-muted-foreground">+{killers.length - max} más</span>}
    </button>
  );
}

// A quién mataron por última vez: ocupa el ancho libre de la vista de 1 columna.
function LastKill({ event, onClick }) {
  const v = event.Victim;
  return (
    <button
      type="button"
      onClick={onClick}
      title="Ver el recap de esta kill"
      className="my-1.5 hidden w-[400px] shrink-0 flex-col justify-center gap-1.5 rounded-md border border-border/60 bg-background/40 px-3 text-left transition-colors hover:border-primary/60 @6xl/list:flex"
    >
      <span className="flex w-full items-baseline gap-1.5 text-xs text-muted-foreground">
        <span className="shrink-0">Mató a</span>
        <span className="truncate text-sm font-semibold text-foreground">{v.Name}</span>
        {v.AverageItemPower > 0 && <span className="shrink-0 font-bold text-primary">{Math.round(v.AverageItemPower)}</span>}
        <span className="ml-auto shrink-0">{helpersText(event)} · {formatFame(event.TotalVictimKillFame)} de fama</span>
      </span>
      <span className="flex gap-px">
        {GEAR.map((slot) => (
          <GearSlot key={slot} equipment={v.Equipment} slot={slot} size={44} />
        ))}
      </span>
    </button>
  );
}

function IconBtn({ className, ...props }) {
  return (
    <button
      type="button"
      className={cn('rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-primary', className)}
      {...props}
    />
  );
}

// Dúo que se fue del radar: por qué, cuándo, con qué equipo y si ya cayó.
function GoneCard({ duo, radar, onKill }) {
  const quick = useQuickProfile();
  const [showKillers, setShowKillers] = useState(false);
  const { server, now } = radar;
  const last = duo.deaths.length ? duo.deaths.reduce((a, b) => (b.time > a.time ? b : a)) : null;
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      title="Ver el perfil rápido"
      onClick={() => quick.open(server, duo.members)}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && quick.open(server, duo.members)}
      className={cn(
        'cursor-pointer space-y-1 rounded-lg border bg-card p-2 transition-colors hover:border-primary/60 hover:bg-accent/40',
        last ? 'border-red-500/40' : 'border-border',
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', STRIPE[duo.tags[0]] ?? 'bg-border')} />
        <span className="shrink-0 font-semibold text-foreground">{timeAgo(duo.exit.time, now)}</span>
        <span className="truncate text-amber-300" title={duo.reason}>· {duo.reason}</span>
        {duo.tracked && <Eye className="ml-auto h-3 w-3 shrink-0 text-primary" aria-label="rastreado" />}
      </div>
      {duo.members.map((m) => (
        <div key={m.Id} className="flex items-center gap-1.5">
          {['MainHand', 'Armor', 'Mount'].map((slot) => (
            <CaptionedSlot key={slot} equipment={m.Equipment} slot={slot} size={36} />
          ))}
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-semibold">{m.Name}</span>
            <span className="block text-[11px] text-muted-foreground">
              {m.AverageItemPower > 0 && <>IP {Math.round(m.AverageItemPower)}</>}
              {duo.deaths.some((d) => d.event.Victim.Id === m.Id) && <span className="text-red-400"> · murió</span>}
            </span>
          </span>
        </div>
      ))}
      {last && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1 text-xs font-semibold text-red-400">
              <Skull className="h-3 w-3 shrink-0" />
              <span className="truncate">{duo.deaths.length === 2 ? 'Cayeron los dos' : `Cayó ${last.event.Victim.Name}`} {timeAgo(last.time, now)}</span>
              <span className="shrink-0 font-normal text-muted-foreground">· {helpersText(last.event)}</span>
            </p>
            <KillersToggle open={showKillers} className="shrink-0" onClick={stop(() => setShowKillers(!showKillers))} />
          </div>
          {showKillers && (
            <Killers event={last.event} others={duo.deaths.map((d) => d.event)} max={3} stacked className="w-full flex-col gap-1.5" onClick={stop(() => onKill(last.event))} />
          )}
        </>
      )}
    </div>
  );
}

function FallenCard({ g, radar, onKill }) {
  const quick = useQuickProfile();
  const [showKillers, setShowKillers] = useState(false);
  const { server, now, isFresh } = radar;
  const last = [...g.fallen.values()].sort((a, b) => b.time - a.time)[0].event;
  const fresh = [...g.fallen.values()].some((d) => isFresh(d.event.EventId));

  return (
    <div
      role="button"
      tabIndex={0}
      title="Ver el perfil rápido"
      onClick={() => quick.open(server, g.members)}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && quick.open(server, g.members)}
      className={cn(
        'cursor-pointer space-y-1 rounded-lg border bg-card p-2 transition-colors hover:border-primary/60 hover:bg-accent/40',
        fresh ? 'border-red-400/80' : 'border-border',
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={cn('h-2 w-2 shrink-0 rounded-full', STRIPE[g.tags[0]] ?? 'bg-border')} />
        <span className="font-semibold text-foreground">{timeAgo(g.time, now)}</span>
        <span className="truncate">· {helpersText(last)}</span>
        {g.reduced && <span className="font-semibold text-amber-300" title="El IP de todos salió rebajado: fue en Hellgate o en Profundidades">Hellgate</span>}
        {g.tracked && (
          <span className="flex items-center gap-0.5 font-semibold text-primary">
            <Eye className="h-3 w-3" /> rastreado
          </span>
        )}
        {g.probable && (
          <span title="El mismo grupo los mató con segundos de diferencia, pero el radar no los había visto jugar juntos">· dúo probable</span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onKill(last);
          }}
          className="ml-auto rounded px-1 text-primary hover:underline"
        >
          Ver kill
        </button>
      </div>
      {g.members.map((m) => {
        const fell = g.fallen.has(m.Id);
        return (
          <div key={m.Id} className="flex items-center gap-1.5 text-sm">
            {['MainHand', 'Armor', 'Mount'].map((slot) => (
              <CaptionedSlot key={slot} equipment={m.Equipment} slot={slot} size={46} />
            ))}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate font-semibold">{m.Name}</span>
              <span className="block text-[11px] text-muted-foreground">
                {m.AverageItemPower > 0 && <>IP {Math.round(m.AverageItemPower)} · </>}
                <span className={fell ? 'text-red-400' : 'text-emerald-400'}>{fell ? 'murió' : 'no se vio morir'}</span>
              </span>
            </span>
          </div>
        );
      })}
      <KillersToggle
        open={showKillers}
        className="w-full justify-center"
        onClick={(e) => {
          e.stopPropagation();
          setShowKillers(!showKillers);
        }}
      />
      {showKillers && (
        <Killers
          event={last}
          others={[...g.fallen.values()].map((d) => d.event)}
          max={3}
          stacked
          className="w-full flex-col gap-1.5"
          onClick={(e) => {
            e.stopPropagation();
            onKill(last);
          }}
        />
      )}
    </div>
  );
}

function ActiveChips({ filters, patch }) {
  const chips = [
    filters.minIp > 0 && { label: `IP ${filters.minIp}+`, clear: { minIp: '' } },
    filters.minGear > 0 && { label: `Equipo ${gearLabel(filters.minGear)}+`, clear: { minGear: 0 } },
    filters.hideDead && { label: 'Sin muertos', clear: { hideDead: false } },
    filters.weapon1 && { label: filters.weapon1, clear: { weapon1: '' } },
    filters.weapon2 && { label: filters.weapon2, clear: { weapon2: '' } },
  ].filter(Boolean);
  return chips.map((c) => (
    <button
      key={c.label}
      type="button"
      title="Quitar este filtro"
      onClick={() => patch(c.clear)}
      className="hidden items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs text-primary hover:line-through md:inline-flex"
    >
      {c.label} ×
    </button>
  ));
}

function Field({ label, children }) {
  return (
    <label className="block space-y-1 text-xs text-muted-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}

function FiltersMenu({ radar }) {
  const { user } = useAuth();
  const { filters: f, patchFilters: set, server, setServer, names, autoSave, setAutoSave, savedCount } = radar;
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const down = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const weapons = [...new Set(Object.values(names))].sort((a, b) => a.localeCompare(b, 'es'));
  const select = cn(selectCls, 'w-full');
  const gearOptions = GEAR_LEVELS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>);
  const check = (key, label) => (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <Checkbox
        checked={f[key]}
        onCheckedChange={(v) => {
          set({ [key]: !!v });
          if (v && key.startsWith('sound')) beep(key === 'soundDuo' ? 'duo' : 'death');
        }}
      />
      {label}
    </label>
  );

  return (
    <div ref={ref} className="relative">
      <Button variant="outline" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        <SlidersHorizontal className="h-4 w-4" />
        Filtros
      </Button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1.5 max-h-[calc(100vh-8rem)] w-[min(92vw,360px)] space-y-3 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-2xl">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Dúos activos</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Servidor">
              <select className={select} value={server} onChange={(e) => setServer(e.target.value)}>
                {SERVERS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="Mataron hace menos de">
              <select className={select} value={f.maxAge} onChange={(e) => set({ maxAge: Number(e.target.value) })}>
                {AGES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </Field>
            <Field label="Arma 1">
              <Input list="radar-weapons" placeholder="Claymore" value={f.weapon1} onChange={(e) => set({ weapon1: e.target.value })} />
            </Field>
            <Field label="Arma 2">
              <Input list="radar-weapons" placeholder="Bastón sagrado" value={f.weapon2} onChange={(e) => set({ weapon2: e.target.value })} />
            </Field>
            <Field label="IP mínimo (los dos)">
              <Input type="number" min={0} step={50} value={f.minIp} onChange={(e) => set({ minIp: e.target.value ? Number(e.target.value) : '' })} />
            </Field>
            <Field label="Arma o armadura mínima">
              <select className={select} value={f.minGear} onChange={(e) => set({ minGear: Number(e.target.value) })}>{gearOptions}</select>
            </Field>
          </div>
          <datalist id="radar-weapons">{weapons.map((w) => <option key={w} value={w} />)}</datalist>
          {check('hideLowFame', 'Ocultar kills sin fama o con muy poca')}
          {check('hideOpen', `Ocultar los de mundo abierto, Ávalon y ZvZ${radar.openCount ? ` (${radar.openCount})` : ''}`)}
          {check('onlyConfirmed', 'Solo confirmados (2 kills o más de los dos solos)')}
          {check('hideCapped', 'Ocultar IP rebajado (Profundidades, Hellgate)')}
          {check('hideDead', 'Ocultar a los que murieron (se quitan a los 30 s)')}
          {user && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox checked={autoSave} onCheckedChange={(v) => setAutoSave(!!v)} />
              Guardar healer y oneshot en pre-rastreados
              {savedCount > 0 && <span className="text-primary">({savedCount})</span>}
            </label>
          )}

          <p className="border-t border-border pt-3 text-xs font-semibold uppercase tracking-wide text-red-400">Caídos y los que se fueron</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Qué dúos">
              <select className={select} value={f.deathPreset} onChange={(e) => set({ deathPreset: e.target.value })}>
                {DEATH_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </Field>
            <Field label="Arma o armadura mínima">
              <select className={select} value={f.deathGear} onChange={(e) => set({ deathGear: Number(e.target.value) })}>{gearOptions}</select>
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">También usan el IP mínimo de arriba. Tus rastreados salen siempre.</p>

          <p className="border-t border-border pt-3 text-xs font-semibold uppercase tracking-wide text-primary">Sonido</p>
          {check('soundDuo', 'Cuando aparezca un dúo nuevo')}
          <Field label="Qué dúos nuevos avisar e iluminar">
            <select className={select} value={f.soundKind} onChange={(e) => set({ soundKind: e.target.value })}>
              {SOUND_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </Field>
          {check('soundDeath', 'Cuando caiga un dúo')}

          <Button variant="ghost" size="sm" onClick={() => set(DEFAULT_FILTERS)}>
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer filtros
          </Button>
        </div>
      )}
    </div>
  );
}
