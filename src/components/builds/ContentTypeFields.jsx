import { Input } from '@/components/ui/input';
import { selectCls } from './ItemSelectorDialog';
import { CONTENT_BY_ID, CONTENT_TYPES } from '@/lib/albion';

// Modo de contenido + submodo (Mists, Hellgate) o jugadores (ZvZ), según el modo.
// meta: { content_type, content_variant, party_size }
export function ContentTypeFields({ meta, onChange }) {
  const type = CONTENT_BY_ID[meta.content_type];
  return (
    <div className="flex gap-2">
      <select
        value={meta.content_type}
        // Al cambiar de modo se borran el submodo y los jugadores del modo anterior.
        onChange={(e) => onChange({ content_type: e.target.value, content_variant: null, party_size: null })}
        className={`${selectCls} flex-1 min-w-0`}
      >
        {CONTENT_TYPES.map((c) => (
          <option key={c.id} value={c.id}>{c.label}</option>
        ))}
      </select>
      {type?.variants && (
        <select
          aria-label="Submodo"
          value={meta.content_variant ?? ''}
          onChange={(e) => onChange({ content_variant: e.target.value || null })}
          className={`${selectCls} w-28`}
        >
          <option value="">Cualquiera</option>
          {type.variants.map((v) => (
            <option key={v.id} value={v.id}>{v.label}</option>
          ))}
        </select>
      )}
      {type?.partySize && (
        <Input
          type="number"
          min={2}
          max={300}
          aria-label="Jugadores"
          placeholder="Jugadores"
          className="w-28"
          value={meta.party_size ?? ''}
          onChange={(e) => onChange({ party_size: e.target.value ? Number(e.target.value) : null })}
        />
      )}
    </div>
  );
}

export function partySizeError(meta) {
  if (meta.party_size != null && (meta.party_size < 2 || meta.party_size > 300)) {
    return 'La cantidad de jugadores debe estar entre 2 y 300';
  }
  return null;
}
