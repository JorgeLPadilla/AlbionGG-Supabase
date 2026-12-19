import { Coins } from 'lucide-react';
import { formatFame, formatNumber } from '@/lib/killboard';
import { sumValue, usePrices } from '@/lib/prices';
import { cn } from '@/lib/utils';

// Valor estimado en plata de una lista de ítems, con precios de mercado de la comunidad.
// "≈" y el aviso aparecen cuando a algún ítem le faltó precio.
export function SilverValue({ server, items, label, full = false, className }) {
  const ready = usePrices(server, items);
  const { total, partial, empty } = sumValue(server, items);
  if (empty) return null;

  const title = partial
    ? 'Valor aproximado: algunos ítems no tienen precio reciente en el mercado'
    : 'Valor aproximado con precios recientes del mercado';

  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-zinc-300', className)} title={title}>
      <Coins className="h-3 w-3 text-zinc-400" />
      {label && <span className="text-muted-foreground">{label}</span>}
      {!ready && total === 0 ? (
        <span className="text-muted-foreground">…</span>
      ) : total === 0 ? (
        <span className="text-muted-foreground">sin precio</span>
      ) : (
        <span>
          {partial && '≈ '}
          {full ? formatNumber(Math.round(total)) : formatFame(total)}
        </span>
      )}
    </span>
  );
}
