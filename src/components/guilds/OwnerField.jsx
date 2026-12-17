import { Shield } from 'lucide-react';
import { selectCls } from '@/components/builds/ItemSelectorDialog';
import { guildLabel } from '@/lib/guilds';

// "¿De quién es?": personal o de uno de los gremios que el usuario administra.
// guilds = gremios administrables; value = guild_id o null.
export function OwnerField({ guilds, value, onChange }) {
  if (!guilds.length && !value) return null;
  return (
    <div className="space-y-1">
      <select
        aria-label="Organización"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        className={`${selectCls} w-full`}
      >
        <option value="">Personal</option>
        {guilds.map((g) => (
          <option key={g.id} value={g.id}>{guildLabel(g)}</option>
        ))}
      </select>
      {value && (
        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
          <Shield className="h-3 w-3 text-primary" />
          La ven todos los miembros del gremio; la editan su líder y oficiales.
        </p>
      )}
    </div>
  );
}
