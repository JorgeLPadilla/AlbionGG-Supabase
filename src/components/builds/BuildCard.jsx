import { Globe, Lock, Pencil, Repeat2, Shield, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CombatBadge } from './Combat';
import { ItemIcon } from './ItemIcon';
import { contentLabel } from '@/lib/albion';

// Fila 1: arma · casco · armadura · botas — Fila 2: segunda mano · capa · comida · poción
const CARD_SLOTS = ['mainhand', 'head', 'armor', 'shoes', 'offhand', 'cape', 'food', 'potion'];

export function BuildCard({ build, equipment, loading, showOwner, showVisibility, showGuild, onPreview, onEdit, onDelete }) {
  const twoHanded = Boolean(equipment?.mainhand?.item?.two_handed);

  return (
    <div
      onClick={onPreview}
      className="rounded-xl border border-border bg-card p-3 flex items-center gap-3 transition-all duration-150 hover:border-primary/40 hover:-translate-y-px hover:shadow-lg hover:shadow-primary/5 cursor-pointer"
    >
      <div className="grid grid-cols-4 gap-[3px] shrink-0">
        {CARD_SLOTS.map((slot) => {
          const locked = slot === 'offhand' && twoHanded;
          const entry = locked ? equipment?.mainhand : equipment?.[slot];
          return (
            <ItemIcon
              key={slot}
              itemId={entry?.item?.id}
              tier={locked ? null : entry?.item?.tier}
              slot={slot}
              enchantment={locked ? 0 : (entry?.enchantment ?? 0)}
              size={44}
              className={`${loading ? 'opacity-40' : ''} ${locked ? 'opacity-30' : ''} [&>div]:!bg-black/60 [&>div]:!border-white/10`}
            />
          );
        })}
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        <span className="block font-semibold text-foreground text-sm leading-tight truncate">{build.name}</span>
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary" className="text-xs">{contentLabel(build)}</Badge>
          <CombatBadge of={build} />
          {build.build_swaps?.length > 0 && (
            <Badge variant="outline" className="text-xs gap-1 text-muted-foreground">
              <Repeat2 className="h-3 w-3" />
              {build.build_swaps.length} {build.build_swaps.length === 1 ? 'swap' : 'swaps'}
            </Badge>
          )}
          {showGuild && build.guilds && (
            <Badge variant="outline" className="text-xs gap-1 border-primary/30 text-primary" title={build.guilds.name}>
              <Shield className="h-3 w-3" />
              {build.guilds.tag || build.guilds.name}
            </Badge>
          )}
          {showVisibility &&
            (build.is_public ? (
              <Badge className="text-xs gap-1"><Globe className="h-3 w-3" />Pública</Badge>
            ) : (
              <Badge variant="outline" className="text-xs gap-1 text-muted-foreground"><Lock className="h-3 w-3" />Privada</Badge>
            ))}
        </div>
        {(equipment?.mainhand?.item?.name_es || build.description || (showOwner && build.profiles?.username)) && (
          <p className="text-xs text-muted-foreground truncate">
            {[showOwner && build.profiles?.username && `por ${build.profiles.username}`, equipment?.mainhand?.item?.name_es, build.description]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>

      {(onEdit || onDelete) && (
        <div className="flex flex-col gap-1 shrink-0">
          {onEdit && (
            <Button variant="ghost" size="icon" className="h-7 w-7" title="Editar" onClick={(e) => { e.stopPropagation(); onEdit(); }}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              title="Eliminar"
              className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
