import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

// Los dos de una kill, con el jugador que se está viendo siempre a la izquierda. Si solo asistió, va el asesino.
export function sidesOf(event, focusId) {
  return event.Victim.Id === focusId ? [event.Victim, event.Killer] : [event.Killer, event.Victim];
}

// Flecha del asesino a la víctima. `flip`: el asesino está a la derecha.
export function KillArrow({ event, flip, className }) {
  return (
    <span
      className={cn('flex w-11 items-center sm:w-20', flip && 'rotate-180', className)}
      title={`${event.Killer.Name} mató a ${event.Victim.Name}`}
    >
      <span className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-transparent to-current" />
      <ArrowRight className="-ml-1.5 h-[17px] w-[17px] shrink-0" strokeWidth={2.5} />
    </span>
  );
}
