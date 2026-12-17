import { ChevronRight, Globe, Lock, Pencil, Shield, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ItemIcon } from '@/components/builds/ItemIcon';
import { contentLabel } from '@/lib/albion';
import { MAX_COMP_ROLES, sortedEntries } from '@/lib/compositions';

const ICON = 34;
const GAP = 2;

// Tarjeta de composición como en el AlbionGG original: nombre, modo, roles y las armas en filas de 10.
export function CompositionCard({ comp, states, showOwner, showVisibility, showGuild, onOpen, onEdit, onDelete }) {
  const entries = sortedEntries(comp).slice(0, MAX_COMP_ROLES);
  const weapons = entries.map((e) => {
    const w = states?.[e.build_id]?.equipment.mainhand;
    return { key: e.id, item: w?.item, enchantment: w?.enchantment ?? 0, name: w?.item?.name_es ?? e.builds?.name };
  });
  const rows = [weapons.slice(0, 10), weapons.slice(10, 20)].filter((r) => r.length);

  return (
    <div
      onClick={onOpen}
      className="group w-full text-left rounded-xl border border-border bg-card p-4 transition-all duration-150 hover:border-primary/40 hover:-translate-y-px hover:shadow-lg hover:shadow-primary/5 space-y-3 cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <span className="block font-semibold text-foreground truncate transition-colors group-hover:text-primary">{comp.name}</span>
          {comp.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{comp.description}</p>}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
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
          <ChevronRight className="h-4 w-4 text-muted-foreground ml-1 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="secondary" className="text-xs">{contentLabel(comp)}</Badge>
        {showGuild && comp.guilds && (
          <Badge variant="outline" className="text-xs gap-1 border-primary/30 text-primary" title={comp.guilds.name}>
            <Shield className="h-3 w-3" />
            {comp.guilds.tag || comp.guilds.name}
          </Badge>
        )}
        <span className="text-xs text-muted-foreground">
          {entries.length} {entries.length === 1 ? 'rol' : 'roles'}
        </span>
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

      {rows.length > 0 ? (
        <div className="space-y-0.5 overflow-x-auto">
          {rows.map((row, i) => (
            <div key={i} className="flex" style={{ width: 10 * ICON + 9 * GAP, gap: GAP }}>
              {row.map((w) => (
                <ItemIcon
                  key={w.key}
                  itemId={w.item?.id}
                  slot="mainhand"
                  tier={w.item?.tier}
                  enchantment={w.enchantment}
                  size={ICON}
                  tooltip={w.name ?? 'Sin build'}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">Sin roles todavía</p>
      )}
    </div>
  );
}
