import { Globe, Lock, Pencil, Trash2, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ItemIcon } from '@/components/builds/ItemIcon';
import { RoleTag } from './RoleTag';
import { contentLabel } from '@/lib/albion';
import { ROLE_BY_ID, roleCounts, sortedEntries, totalPlayers } from '@/lib/compositions';

const MAX_ICONS = 10;

export function CompositionCard({ comp, states, showOwner, showVisibility, onOpen, onEdit, onDelete }) {
  const entries = sortedEntries(comp);
  const total = totalPlayers(entries);

  return (
    <div
      onClick={onOpen}
      className="rounded-xl border border-border bg-card p-3 space-y-2.5 hover:border-primary/30 transition-colors cursor-pointer"
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0 space-y-1">
          <span className="block font-semibold text-foreground text-sm leading-tight truncate">{comp.name}</span>
          <div className="flex flex-wrap gap-1 items-center">
            <Badge variant="secondary" className="text-xs">{contentLabel({ ...comp, party_size: null })}</Badge>
            <Badge variant="outline" className="text-xs gap-1">
              <Users className="h-3 w-3" />
              {total}
              {comp.party_size ? ` / ${comp.party_size}` : ''} jugadores
            </Badge>
            {showVisibility &&
              (comp.is_public ? (
                <Badge className="text-xs gap-1"><Globe className="h-3 w-3" />Pública</Badge>
              ) : (
                <Badge variant="outline" className="text-xs gap-1 text-muted-foreground"><Lock className="h-3 w-3" />Privada</Badge>
              ))}
            {showOwner && comp.profiles?.username && (
              <span className="text-xs text-muted-foreground">por {comp.profiles.username}</span>
            )}
          </div>
        </div>
        {(onEdit || onDelete) && (
          <div className="flex gap-1 shrink-0">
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

      {entries.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {roleCounts(entries).map(({ role, count }) => (
            <RoleTag key={role.id} role={role.id} count={count} size="sm" />
          ))}
        </div>
      )}

      {entries.length > 0 ? (
        <div className="flex flex-wrap gap-[3px]">
          {entries.slice(0, MAX_ICONS).map((e) => {
            const weapon = states?.[e.build_id]?.equipment.mainhand;
            const color = ROLE_BY_ID[e.role]?.color;
            return (
              <div key={e.id} className="relative">
                <ItemIcon
                  itemId={weapon?.item?.id}
                  slot="mainhand"
                  showTier={false}
                  size={40}
                  tooltip={e.builds?.name ?? 'Build eliminada'}
                />
                <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-b" style={{ background: color }} />
                {e.quantity > 1 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center leading-none">
                    {e.quantity}
                  </span>
                )}
              </div>
            );
          })}
          {entries.length > MAX_ICONS && (
            <span className="h-10 px-2 flex items-center text-xs text-muted-foreground">+{entries.length - MAX_ICONS}</span>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">Sin puestos todavía</p>
      )}
    </div>
  );
}
