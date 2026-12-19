import { formatFame } from '@/lib/killboard';
import { equipmentItems, sumValue, usePrices } from '@/lib/prices';
import { cn } from '@/lib/utils';

// El día cambia a las 10:00 UTC (hora del reloj de la barra de arriba), no a medianoche.
const DAY_START_UTC_HOUR = 10;
const utcDay = (date) => Math.floor((new Date(date).getTime() - DAY_START_UTC_HOUR * 36e5) / 864e5);

const lootOf = (player) => [...equipmentItems(player.Equipment), ...(player.Inventory ?? []).filter((it) => it?.Type)];

function Box({ title, value, partial, sub, loss }) {
  return (
    <div
      className={cn(
        'rounded-lg border px-3 py-2.5 text-center',
        loss ? 'border-red-500/30 bg-red-500/10' : 'border-emerald-500/25 bg-emerald-500/5',
      )}
      title={partial ? 'Valor aproximado: algunos ítems no tienen precio reciente' : undefined}
    >
      <p className={cn('text-[11px] font-semibold uppercase tracking-wide', loss ? 'text-red-400' : 'text-emerald-400')}>{title}</p>
      <p className={cn('text-xl font-bold', loss && value > 0 ? 'text-red-400' : 'text-foreground')}>
        {partial && value > 0 && '≈ '}
        {value > 0 ? formatFame(value) : '0'}
      </p>
      <p className="text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}

// Ganancia estimada (lo que llevaban tus víctimas, equipo + inventario) y lo perdido al morir, hoy y ayer.
export function ProfitStats({ server, events, now }) {
  const today = utcDay(now);
  const days = [today, today - 1];
  const relevant = events.filter((e) => days.includes(utcDay(e.TimeStamp)));
  usePrices(server, relevant.flatMap((e) => lootOf(e.Victim)));

  const stats = days.map((day) => {
    const list = relevant.filter((e) => utcDay(e.TimeStamp) === day);
    const won = list.filter((e) => e.kind === 'kill' || e.kind === 'assist');
    const lost = list.filter((e) => e.kind === 'death');
    const w = sumValue(server, won.flatMap((e) => lootOf(e.Victim)));
    const l = sumValue(server, lost.flatMap((e) => lootOf(e.Victim)));
    return { won: won.length, lost: lost.length, profit: w.total, profitPartial: w.partial, loss: l.total, lossPartial: l.partial };
  });

  const [t, y] = stats;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Box title="Ganancia hoy" value={t.profit} partial={t.profitPartial} sub={plural(t.won, 'kill o asistencia', 'kills y asistencias')} />
      <Box title="Perdido hoy" value={t.loss} partial={t.lossPartial} sub={plural(t.lost, 'muerte', 'muertes')} loss />
      <Box title="Ganancia ayer" value={y.profit} partial={y.profitPartial} sub={plural(y.won, 'kill o asistencia', 'kills y asistencias')} />
      <Box title="Perdido ayer" value={y.loss} partial={y.lossPartial} sub={plural(y.lost, 'muerte', 'muertes')} loss />
    </div>
  );
}
