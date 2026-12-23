import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Bookmark, Check, Eye, Pause, Play, RotateCcw, Skull, SlidersHorizontal, Swords } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { EventItem, GearSlot } from '@/components/killboard/EventItem';
import { EventRecap } from '@/components/killboard/EventRecap';
import { PRESETS, Segmented } from '@/components/killboard/DuoParts';
import { useQuickProfile } from '@/components/killboard/QuickProfile';
import { DEFAULT_FILTERS, beep, useRadar } from '@/components/killboard/RadarProvider';
import { useAuth } from '@/lib/auth';
import { SERVERS, formatFame, formatNumber, timeAgo } from '@/lib/killboard';
import { GEAR_LEVELS, weaponBase, weaponOf } from '@/lib/radar';
import { cn } from '@/lib/utils';

const GEAR = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape', 'Mount'];
const AGES = [
  { value: 10, label: '10 minutos' },
  { value: 20, label: '20 minutos' },
  { value: 30, label: '30 minutos' },
  { value: 60, label: '1 hora' },
  { value: 0, label: 'Todo lo visto' },
];
const DEATH_PRESETS = [
  { id: 'tagged', label: 'DPS + healer y oneshot' },
  { id: 'healer', label: 'Solo DPS + healer' },
  { id: 'oneshot', label: 'Solo oneshot' },
  { id: 'all', label: 'Todos los dúos' },
];
const SHORT_PRESETS = PRESETS.map((p) => ({ ...p, label: { all: 'Todos', healer: 'Healer', oneshot: 'Oneshot' }[p.id] }));
const STRIPE = { healer: 'bg-emerald-400', oneshot: 'bg-orange-400' };

const minutes = (time, now) => Math.max(0, Math.round((now - time) / 60e3));
const gearLabel = (v) => GEAR_LEVELS.find((g) => g.value === v)?.label.split(' ')[0];

export default function RadarPage() {
  const radar = useRadar();
  const { filters, patchFilters, stats, now, list, counts, fallen, paused, setPaused, server } = radar;
  const [view, setView] = useState('duos'); // solo en pantallas angostas, donde no caben las dos columnas
  const [recap, setRecap] = useState(null);
  const quick = useQuickProfile();
  const soundOn = filters.soundDuo || filters.soundDeath;

  return (
    <div className="flex h-full flex-col">
      {/* Todo en una sola línea: los filtros se abren solo cuando hacen falta. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card/80 px-3 py-1.5">
        <Segmented options={SHORT_PRESETS} value={filters.preset} onChange={(preset) => patchFilters({ preset })} counts={counts} />
        <FiltersMenu radar={radar} />
        <ActiveChips filters={filters} patch={patchFilters} />

        <div className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
          {stats.error ? (
            <span className="max-w-xs truncate text-destructive" title={stats.error}>{stats.error}</span>
          ) : (
            <span
              className="flex items-center gap-1.5"
              title={`${formatNumber(stats.events)} kills revisadas. "Retraso" es la antigüedad de la kill más nueva que publicó la API de Albion.`}
            >
              <span className={cn('h-2 w-2 rounded-full', paused ? 'bg-muted-foreground' : 'bg-emerald-400 animate-pulse')} />
              {paused ? 'En pausa' : stats.lastPoll ? timeAgo(stats.lastPoll, now) : 'Cargando…'}
              {stats.newest && <span className="hidden md:inline">· retraso de la API {minutes(stats.newest, now)} min</span>}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={cn('h-8 w-8', soundOn && 'text-primary')}
            title={soundOn ? 'Silenciar avisos' : 'Avisar con sonido de dúos nuevos y dúos caídos'}
            onClick={() => {
              patchFilters({ soundDuo: !soundOn, soundDeath: !soundOn });
              if (!soundOn) beep('duo');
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
            options={[{ id: 'duos', label: 'Dúos activos' }, { id: 'fallen', label: 'Dúos caídos' }]}
            value={view}
            onChange={setView}
            counts={{ duos: list.length, fallen: fallen.length }}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <section className={cn('min-w-0 flex-1 overflow-y-auto p-2', view !== 'duos' && 'hidden lg:block')}>
          {list.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {stats.lastPoll ? 'Ningún dúo con estos filtros todavía. El radar sigue escuchando…' : 'Cargando kills recientes…'}
            </p>
          ) : (
            <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,730px),1fr))]">
              {list.map((d) => (
                <DuoRow key={d.key} duo={d} radar={radar} onKill={() => setRecap({ event: d.event, kind: 'kill', focus: d.event.Killer.Id })} />
              ))}
            </div>
          )}
        </section>

        <section
          className={cn(
            'w-full shrink-0 flex-col border-border bg-card/40 lg:flex lg:w-[340px] lg:border-l',
            view === 'fallen' ? 'flex' : 'hidden',
            quick.target && 'lg:hidden', // el perfil rápido ocupa su lugar
          )}
        >
          <h2
            className="hidden items-center gap-1.5 border-b border-border px-3 py-2 text-sm font-semibold lg:flex"
            title="Dúos que murieron en la última hora. Tus rastreados salen siempre; los demás, según los filtros."
          >
            <Skull className="h-4 w-4 text-red-400" />
            Dúos caídos ({fallen.length})
            <span className="ml-auto text-[11px] font-normal text-muted-foreground">última hora</span>
          </h2>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
            {fallen.length === 0 && (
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

function DuoRow({ duo, radar, onKill }) {
  const { user } = useAuth();
  const quick = useQuickProfile();
  const { server, names, now, isTracked, isFresh, trackPlayers, saveDuo } = radar;
  const min = minutes(duo.time, now);
  const fresh = isFresh(duo.event.EventId);
  const tracked = duo.members.every((m) => isTracked(server, m.Id));
  const dead = duo.deaths.length > 0;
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
      onClick={() => quick.open(server, duo.members)}
      onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && quick.open(server, duo.members)}
      className={cn(
        'flex cursor-pointer items-stretch gap-2 overflow-hidden rounded-lg border bg-card pr-1 transition-colors hover:border-primary/60 hover:bg-accent/40',
        selected ? 'border-primary' : fresh ? 'border-emerald-400/70' : 'border-border',
      )}
    >
      <span className={cn('w-1 shrink-0', STRIPE[duo.tags[0]] ?? 'bg-border')} />
      <div className="flex w-12 shrink-0 flex-col items-center justify-center text-center leading-tight">
        <span className={cn('text-lg font-bold tabular-nums', min <= 10 ? 'text-emerald-400' : min <= 20 ? 'text-amber-300' : 'text-muted-foreground')}>
          {min}
        </span>
        <span className="text-[10px] text-muted-foreground">min</span>
        <span className="text-[10px] text-muted-foreground" title={`${duo.kills} ${duo.kills === 1 ? 'kill vista' : 'kills vistas'}`}>
          <Swords className="mr-0.5 inline h-2.5 w-2.5" />
          {duo.kills}
        </span>
      </div>

      <div className="min-w-0 flex-1 py-1.5">
        <div className={cn('grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-2', dead && 'opacity-50')}>
          {duo.members.map((m) => (
            <div key={m.Id} className="min-w-0">
              <p className="flex items-baseline gap-1.5 text-sm">
                <span className="truncate font-semibold">{m.Name}</span>
                {m.AverageItemPower > 0 && <span className="shrink-0 text-xs font-bold text-primary">{Math.round(m.AverageItemPower)}</span>}
                <span className="truncate text-[11px] text-muted-foreground">{names[weaponBase(weaponOf(m))]}</span>
              </p>
              <div className="flex flex-wrap gap-px sm:flex-nowrap">
                {GEAR.map((slot) =>
                  m.AverageItemPower > 0 || m.Equipment?.[slot]?.Type ? (
                    <GearSlot key={slot} equipment={m.Equipment} slot={slot} size={44} />
                  ) : null,
                )}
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
          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-red-400">
            <Skull className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {duo.deaths.length === 2
                ? `Cayeron los dos ${timeAgo(Math.max(...duo.deaths.map((d) => d.time)), now)}`
                : `Cayó ${duo.deaths[0].event.Victim.Name} ${timeAgo(duo.deaths[0].time, now)}`}{' '}
              contra {duo.deaths[0].event.Killer.Name}
            </span>
          </p>
        )}
      </div>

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

function IconBtn({ className, ...props }) {
  return (
    <button
      type="button"
      className={cn('rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-primary', className)}
      {...props}
    />
  );
}

function FallenCard({ g, radar, onKill }) {
  const quick = useQuickProfile();
  const { server, now, isFresh } = radar;
  const last = [...g.fallen.values()].sort((a, b) => b.time - a.time)[0].event;
  const fresh = [...g.fallen.values()].some((d) => isFresh(d.event.EventId));
  const group = last.groupMemberCount ?? 1;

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
            <EventItem item={m.Equipment?.MainHand} size={36} />
            <EventItem item={m.Equipment?.Armor} size={36} />
            <EventItem item={m.Equipment?.Mount} size={36} />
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
      <p className="truncate text-[11px] text-muted-foreground">
        Los mató {last.Killer.Name}
        {group > 1 && ` (grupo de ${group})`}
      </p>
    </div>
  );
}

function ActiveChips({ filters, patch }) {
  const chips = [
    filters.minIp > 0 && { label: `IP ${filters.minIp}+`, clear: { minIp: '' } },
    filters.minGear > 0 && { label: `Equipo ${gearLabel(filters.minGear)}+`, clear: { minGear: 0 } },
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
          {user && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox checked={autoSave} onCheckedChange={(v) => setAutoSave(!!v)} />
              Guardar healer y oneshot en pre-rastreados
              {savedCount > 0 && <span className="text-primary">({savedCount})</span>}
            </label>
          )}

          <p className="border-t border-border pt-3 text-xs font-semibold uppercase tracking-wide text-red-400">Dúos caídos</p>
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
