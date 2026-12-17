import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_TIER, SLOT_LABEL, itemImage, prettyCategory } from '../lib/albion';
import { itemsForSlot } from '../lib/catalog';
import { errorText } from '../lib/supabase';

const MAX_RESULTS = 160;

// Ventana para elegir el ítem de una ranura, con búsqueda y filtros.
export default function ItemPicker({ slot, onPick, onClose }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState(DEFAULT_TIER[slot] ?? '8');
  const [category, setCategory] = useState('');

  useEffect(() => {
    itemsForSlot(slot).then(setItems).catch((e) => setError(errorText(e)));
  }, [slot]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const categories = useMemo(
    () =>
      [...new Set((items ?? []).map((i) => i.category))].sort((a, b) =>
        prettyCategory(a).localeCompare(prettyCategory(b), 'es'),
      ),
    [items],
  );
  const tiers = useMemo(() => [...new Set((items ?? []).map((i) => i.tier))].sort((a, b) => b - a), [items]);

  const filtered = useMemo(() => {
    if (!items) return [];
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        (tier === 'all' || i.tier === Number(tier)) &&
        (!category || i.category === category) &&
        (!q ||
          i.name_es?.toLowerCase().includes(q) ||
          i.name_en?.toLowerCase().includes(q) ||
          prettyCategory(i.category).toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q)),
    );
  }, [items, search, tier, category]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={`Elegir ${SLOT_LABEL[slot]}`}>
        <div className="modal-head">
          <h2>{SLOT_LABEL[slot]}</h2>
          <button className="link" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        <div className="filters">
          <input
            autoFocus
            placeholder="Buscar por nombre…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="all">Todos los tiers</option>
            {tiers.map((t) => (
              <option key={t} value={t}>T{t}</option>
            ))}
          </select>
          {categories.length > 1 && (
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c} value={c}>{prettyCategory(c)}</option>
              ))}
            </select>
          )}
        </div>

        {error && <p className="error">{error}</p>}
        {!items && !error && <p className="muted">Cargando catálogo…</p>}
        {items && filtered.length === 0 && <p className="muted">Nada coincide con esos filtros.</p>}

        <div className="item-grid">
          {filtered.slice(0, MAX_RESULTS).map((item) => (
            <button key={item.id} className="item-option" onClick={() => onPick(item)} title={item.name_en ?? ''}>
              <img src={itemImage(item.id, 0, 64)} alt="" loading="lazy" />
              <span>{item.name_es}</span>
              <small>
                T{item.tier}
                {item.two_handed ? ' · 2 manos' : ''}
              </small>
            </button>
          ))}
        </div>
        {filtered.length > MAX_RESULTS && (
          <p className="muted small">
            Mostrando {MAX_RESULTS} de {filtered.length}. Afina la búsqueda para ver el resto.
          </p>
        )}
      </div>
    </div>
  );
}
