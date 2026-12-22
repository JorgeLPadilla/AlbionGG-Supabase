import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, CheckCircle2, Droplets, Eraser, LayoutGrid, Loader2, PawPrint, RefreshCw, Sprout, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ContentPicker } from '@/components/islands/ContentPicker';
import { notifyIslandsChanged } from '@/components/islands/IslandAlerts';
import { PARCEL_CONFIG, PARCEL_DESC, ParcelCard } from '@/components/islands/ParcelCard';
import {
  PARCEL_TYPES, POSITIONS, addParcels, applyFocus, clearContent, contentInfo, fetchIsland, focusState,
  harvestAndReplant, isReady, islandStats, removeParcels, setContent, startProduction,
} from '@/lib/islands';
import { errorText } from '@/lib/supabase';
import { cn } from '@/lib/utils';

function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function TypeButtons({ value, onChange, types = PARCEL_TYPES, counts }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {types.map((type) => {
        const cfg = PARCEL_CONFIG[type];
        const Icon = cfg.icon;
        return (
          <button
            key={type}
            type="button"
            onClick={() => onChange(type)}
            className={cn(
              'flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors',
              value === type ? cn(cfg.bg, cfg.activeBorder) : 'border-border/50 hover:bg-white/5',
            )}
          >
            <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', cfg.text)} />
            <div className="min-w-0">
              <p className={cn('text-sm font-semibold', cfg.text)}>
                {cfg.label}{counts ? ` (${counts[type] ?? 0})` : ''}
              </p>
              <p className="text-[11px] text-muted-foreground leading-snug">{PARCEL_DESC[type]}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export default function IslandDetailPage() {
  const { id } = useParams();
  const now = useNow();
  const [island, setIsland] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const [addPos, setAddPos] = useState(null);
  const [addType, setAddType] = useState('FARM');
  const [plantTarget, setPlantTarget] = useState(null);
  const [choice, setChoice] = useState(null);
  const [bulkPlant, setBulkPlant] = useState(null); // tipo de parcela elegido o '' al abrir
  const [bulkAdd, setBulkAdd] = useState(false);
  const [bulkAddType, setBulkAddType] = useState('FARM');
  const [bulkAddCount, setBulkAddCount] = useState('');
  const [confirm, setConfirm] = useState(null); // { title, description, label, run }

  const load = useCallback(async () => {
    try {
      setIsland(await fetchIsland(id));
    } catch (e) {
      setError(errorText(e));
      setIsland(null);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const parcels = useMemo(() => island?.parcels ?? [], [island]);
  const byPos = useMemo(() => new Map(parcels.map((p) => [p.position, p])), [parcels]);
  const emptyPositions = POSITIONS.filter((p) => !byPos.has(p));
  const withContent = parcels.filter((p) => contentInfo(p));
  const ready = withContent.filter((p) => isReady(p, now));
  const focusable = withContent.filter((p) => focusState(p, now).available);
  const grownBreeding = ready.filter((p) => p.phase === 'breeding' && p.parcel_type === 'PASTURE' && contentInfo(p)?.canProduce);
  const emptyByType = {};
  for (const p of parcels) if (p.parcel_type !== 'HOUSE' && !contentInfo(p)) emptyByType[p.parcel_type] = (emptyByType[p.parcel_type] ?? 0) + 1;
  const plantableTypes = PARCEL_TYPES.filter((t) => emptyByType[t]);
  const stats = islandStats(parcels, now);

  async function run(key, fn, okMsg) {
    setBusy(key);
    try {
      await fn();
      if (okMsg) toast.success(okMsg);
      await load();
      notifyIslandsChanged();
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      setBusy('');
    }
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  if (island === undefined) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (!island) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <p className="text-muted-foreground">{error || 'Esta isla no existe.'}</p>
        <Link to="/islas" className="text-primary hover:underline text-sm">Volver a Mis Islas</Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
      <div className="flex items-center gap-3">
        <Link to="/islas" className="p-1.5 rounded-lg hover:bg-white/5 text-muted-foreground hover:text-foreground transition-colors" title="Volver">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-foreground truncate">{island.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs mt-0.5">
            <span className="text-muted-foreground">{parcels.length}/16 parcelas</span>
            {stats.ready > 0 && (
              <span className="inline-flex items-center gap-1 text-green-400 font-semibold">
                <CheckCircle2 className="h-3 w-3" />{plural(stats.ready, 'lista', 'listas')}
              </span>
            )}
            {stats.focusable > 0 && (
              <span className="inline-flex items-center gap-1 text-sky-400 font-semibold">
                <Droplets className="h-3 w-3" />{stats.focusable} para regar
              </span>
            )}
            {stats.growing > 0 && <span className="text-muted-foreground">{stats.growing} creciendo</span>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {ready.length > 0 && (
          <>
            <Button size="sm" className="bg-green-600 hover:bg-green-500 text-white" disabled={!!busy}
              onClick={() => run('harvest', () => clearContent(ready.filter((p) => p.phase !== 'production').map((p) => p.id))
                .then(() => harvestAndReplant(ready.filter((p) => p.phase === 'production'))), `${plural(ready.length, 'parcela cosechada', 'parcelas cosechadas')}`)}>
              {busy === 'harvest' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Cosechar {ready.length}
            </Button>
            <Button size="sm" variant="outline" className="border-green-500/40 text-green-300 hover:bg-green-500/10" disabled={!!busy}
              title="Cosecha y vuelve a plantar o colocar lo mismo, con el timer desde ahora"
              onClick={() => run('replant', () => harvestAndReplant(ready), 'Cosechado y replantado')}>
              {busy === 'replant' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Cosechar y replantar
            </Button>
          </>
        )}
        {grownBreeding.length > 0 && (
          <Button size="sm" variant="outline" className="border-sky-500/40 text-sky-300 hover:bg-sky-500/10" disabled={!!busy}
            title="Las crías que ya crecieron se quedan en el pasto dando huevos o leche"
            onClick={() => run('prod', () => startProduction(grownBreeding), 'Animales en producción')}>
            <PawPrint className="h-4 w-4" />
            {grownBreeding.length} a producción
          </Button>
        )}
        {focusable.length > 0 && (
          <Button size="sm" variant="outline" className="border-sky-500/40 text-sky-300 hover:bg-sky-500/10" disabled={!!busy}
            onClick={() => run('focus', () => applyFocus(focusable), `${plural(focusable.length, 'parcela regada', 'parcelas regadas')}`)}>
            {busy === 'focus' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Droplets className="h-4 w-4" />}
            Regar {focusable.length}
          </Button>
        )}
        {plantableTypes.length > 0 && (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { setChoice(null); setBulkPlant(plantableTypes.length === 1 ? plantableTypes[0] : ''); }}>
            <Sprout className="h-4 w-4" />
            Plantar en vacías
          </Button>
        )}
        {emptyPositions.length > 0 && (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { setBulkAddCount(String(emptyPositions.length)); setBulkAdd(true); }}>
            <LayoutGrid className="h-4 w-4" />
            Añadir parcelas
          </Button>
        )}
        {withContent.length > 0 && (
          <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={!!busy}
            onClick={() => setConfirm({
              title: '¿Vaciar todas las parcelas?',
              description: `Se quitan los cultivos y animales de ${plural(withContent.length, 'parcela', 'parcelas')}, listos o no. Las parcelas se quedan.`,
              label: 'Vaciar',
              run: () => run('clear', () => clearContent(withContent.map((p) => p.id)), 'Parcelas vaciadas'),
            })}>
            <Eraser className="h-4 w-4" />
            Vaciar todo
          </Button>
        )}
        {parcels.length > 0 && (
          <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={!!busy}
            onClick={() => setConfirm({
              title: '¿Quitar todas las parcelas?',
              description: `Se borran las ${parcels.length} parcelas de la isla con lo que tengan dentro.`,
              label: 'Quitar todas',
              run: () => run('remove', () => removeParcels(parcels.map((p) => p.id)), 'Parcelas quitadas'),
            })}>
            <Trash2 className="h-4 w-4" />
            Quitar todas
          </Button>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {POSITIONS.map((pos) => {
          const p = byPos.get(pos);
          return (
            <ParcelCard
              key={pos}
              position={pos}
              parcel={p}
              now={now}
              onAdd={() => { setAddType('FARM'); setAddPos(pos); }}
              onDelete={() => run('del', () => removeParcels([p.id]))}
              onPlant={() => { setChoice(null); setPlantTarget(p); }}
              onHarvest={() => run('one', () => (p.phase === 'production' ? harvestAndReplant([p]) : clearContent([p.id])),
                p.phase === 'production' ? 'Recolectado, empieza otro ciclo' : 'Cosechado')}
              onFocus={() => run('one', () => applyFocus([p]), contentInfo(p)?.kind === 'crop' ? 'Regado' : 'Alimentado con foco')}
              onClear={() => setConfirm({
                title: '¿Vaciar esta parcela?',
                description: `Se quita ${contentInfo(p)?.name ?? 'el contenido'} aunque no esté listo.`,
                label: 'Vaciar',
                run: () => run('one', () => clearContent([p.id])),
              })}
            />
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground/70 leading-relaxed">
        Tiempos, foco y bonus salen de los datos oficiales del juego. El foco es el costo base, sin tu especialización.
        Los cultivos se riegan una vez; las crías se pueden alimentar con foco una vez por cada ciclo de 22 h.
      </p>

      {/* Añadir una parcela */}
      <Dialog open={addPos != null} onOpenChange={(v) => !v && setAddPos(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Añadir parcela · posición {addPos}</DialogTitle>
            <DialogDescription>Elige qué tipo de parcela va en esta posición.</DialogDescription>
          </DialogHeader>
          <TypeButtons value={addType} onChange={setAddType} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddPos(null)}>Cancelar</Button>
            <Button disabled={!!busy} onClick={async () => { if (await run('add', () => addParcels(island.id, [addPos], addType))) setAddPos(null); }}>
              {busy === 'add' && <Loader2 className="h-4 w-4 animate-spin" />}
              Añadir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plantar en una parcela */}
      <Dialog open={!!plantTarget} onOpenChange={(v) => !v && setPlantTarget(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {plantTarget?.parcel_type === 'FARM' || plantTarget?.parcel_type === 'GARDEN' ? 'Plantar' : 'Colocar'}
              {' · '}{PARCEL_CONFIG[plantTarget?.parcel_type]?.label} {plantTarget?.position}
            </DialogTitle>
          </DialogHeader>
          {plantTarget && <ContentPicker parcelType={plantTarget.parcel_type} value={choice} onChange={setChoice} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlantTarget(null)}>Cancelar</Button>
            <Button disabled={!choice || !!busy}
              onClick={async () => { if (await run('plant', () => setContent([plantTarget.id], choice), `${choice.name} plantado`)) setPlantTarget(null); }}>
              {busy === 'plant' && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Plantar en todas las vacías de un tipo */}
      <Dialog open={bulkPlant != null} onOpenChange={(v) => !v && setBulkPlant(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Plantar en parcelas vacías</DialogTitle>
            <DialogDescription>
              {bulkPlant ? `Se planta en las ${emptyByType[bulkPlant] ?? 0} parcelas vacías de tipo ${PARCEL_CONFIG[bulkPlant]?.label}.` : 'Elige el tipo de parcela.'}
            </DialogDescription>
          </DialogHeader>
          {plantableTypes.length > 1 && (
            <TypeButtons value={bulkPlant} onChange={(t) => { setBulkPlant(t); setChoice(null); }} types={plantableTypes} counts={emptyByType} />
          )}
          {bulkPlant && <ContentPicker parcelType={bulkPlant} value={choice} onChange={setChoice} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkPlant(null)}>Cancelar</Button>
            <Button disabled={!bulkPlant || !choice || !!busy}
              onClick={async () => {
                const ids = parcels.filter((p) => p.parcel_type === bulkPlant && !contentInfo(p)).map((p) => p.id);
                if (await run('bulkplant', () => setContent(ids, choice), `${choice.name} en ${plural(ids.length, 'parcela', 'parcelas')}`)) setBulkPlant(null);
              }}>
              {busy === 'bulkplant' && <Loader2 className="h-4 w-4 animate-spin" />}
              Plantar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Añadir varias parcelas */}
      <Dialog open={bulkAdd} onOpenChange={setBulkAdd}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Añadir parcelas</DialogTitle>
            <DialogDescription>Se ocupan las primeras posiciones libres ({emptyPositions.length} disponibles).</DialogDescription>
          </DialogHeader>
          <TypeButtons value={bulkAddType} onChange={setBulkAddType} />
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Cantidad</span>
            <Input type="number" min={1} max={emptyPositions.length} value={bulkAddCount} onChange={(e) => setBulkAddCount(e.target.value)} className="w-24 h-8" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkAdd(false)}>Cancelar</Button>
            <Button disabled={!!busy || !(Number(bulkAddCount) >= 1)}
              onClick={async () => {
                const n = Math.min(emptyPositions.length, Math.max(1, Math.floor(Number(bulkAddCount))));
                if (await run('bulkadd', () => addParcels(island.id, emptyPositions.slice(0, n), bulkAddType), `${plural(n, 'parcela añadida', 'parcelas añadidas')}`)) setBulkAdd(false);
              }}>
              {busy === 'bulkadd' && <Loader2 className="h-4 w-4 animate-spin" />}
              Añadir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={confirm?.title}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        isPending={!!busy}
        onConfirm={async () => { await confirm.run(); setConfirm(null); }}
      />
    </div>
  );
}

