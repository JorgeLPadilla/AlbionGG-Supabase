import { Ban, Crosshair, Heart, Shield, ShieldAlert, Swords, Zap } from 'lucide-react';
import { ROLE_BY_ID } from '@/lib/compositions';
import { cn } from '@/lib/utils';

export const ROLE_ICON = {
  tank: Shield,
  offtank: ShieldAlert,
  healer: Heart,
  support: Zap,
  dps_melee: Swords,
  dps_ranged: Crosshair,
  stopper: Ban,
};

// Etiqueta de color de un rol, como en el AlbionGG original. count = "×3" opcional.
export function RoleTag({ role, count, size = 'md', className }) {
  const cfg = ROLE_BY_ID[role];
  if (!cfg) return null;
  const Icon = ROLE_ICON[role];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded font-bold whitespace-nowrap',
        size === 'sm' ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2.5 py-1',
        className,
      )}
      style={{ color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.color}40` }}
    >
      <Icon className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {cfg.label}
      {count != null && <span className="opacity-80">×{count}</span>}
    </span>
  );
}
