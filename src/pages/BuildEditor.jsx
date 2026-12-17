import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import ItemPicker from '../components/ItemPicker';
import {
  CONTENT_TYPES,
  SLOTS,
  SLOT_LABEL,
  SLOT_SPELL_KEYS,
  SPELL_KEY_LABEL,
  itemIdForTier,
  itemImage,
  spellImage,
} from '../lib/albion';
import { useAuth } from '../lib/auth';
import { itemsByIds, itemsForSlot, spellsForBase } from '../lib/catalog';
import { errorText, supabase } from '../lib/supabase';

const EMPTY_META = { name: '', description: '', content_type: 'general', is_public: false };

export default function BuildEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [loading, setLoading] = useState(Boolean(id));
  const [ownerId, setOwnerId] = useState(null);
  const [author, setAuthor] = useState('');
  const [meta, setMeta] = useState(EMPTY_META);
  const [items, setItems] = useState({}); // slot → { item_id, enchantment }
  const [spells, setSpells] = useState({}); // slot → { Q: spellId, … }
  const [info, setInfo] = useState({}); // item_id → fila del catálogo
  const [options, setOptions] = useState({}); // base_id → { Q: [spell], … }
  const [picking, setPicking] = useState(null);
  const [status, setStatus] = useState(location.state?.saved ? { type: 'ok', text: 'Build guardada.' } : null);
  const [saving, setSaving] = useState(false);

  const isNew = !id;
  const readOnly = !isNew && (!user || user.id !== ownerId);

  // Cargar una build existente
  useEffect(() => {
    if (!id) {
      setMeta(EMPTY_META);
      setItems({});
      setSpells({});
      setOwnerId(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    supabase
      .from('builds')
      .select(
        'id, owner_id, name, description, content_type, is_public, profiles (username), ' +
          'build_items!build_items_build_id_fkey (slot, item_id, enchantment), ' +
          'build_spells (slot, spell_key, spell_id)',
      )
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        if (error) return setStatus({ type: 'error', text: errorText(error) });
        if (!data) return setStatus({ type: 'error', text: 'Esta build no existe o es privada.' });
        setOwnerId(data.owner_id);
        setAuthor(data.profiles?.username ?? '');
        setMeta({
          name: data.name,
          description: data.description ?? '',
          content_type: data.content_type,
          is_public: data.is_public,
        });
        setItems(Object.fromEntries(data.build_items.map((i) => [i.slot, { item_id: i.item_id, enchantment: i.enchantment }])));
        const sp = {};
        for (const s of data.build_spells) (sp[s.slot] ??= {})[s.spell_key] = s.spell_id;
        setSpells(sp);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Traer del catálogo los ítems elegidos y sus hechizos posibles
  const itemIds = useMemo(() => Object.values(items).map((i) => i.item_id).sort().join(','), [items]);
  useEffect(() => {
    if (!itemIds) return;
    let cancelled = false;
    itemsByIds(itemIds.split(','))
      .then(async (found) => {
        if (cancelled) return;
        setInfo((prev) => ({ ...prev, ...found }));
        const bases = [...new Set(Object.values(found).filter((it) => SLOT_SPELL_KEYS[it.slot]).map((it) => it.base_id))];
        const loaded = await Promise.all(bases.map(async (b) => [b, await spellsForBase(b)]));
        if (!cancelled) setOptions((prev) => ({ ...prev, ...Object.fromEntries(loaded) }));
      })
      .catch((e) => !cancelled && setStatus({ type: 'error', text: errorText(e) }));
    return () => {
      cancelled = true;
    };
  }, [itemIds]);

  const mainhand = info[items.mainhand?.item_id];
  const twoHanded = Boolean(mainhand?.two_handed);

  const pick = useCallback(
    (item) => {
      setItems((prev) => {
        const next = { ...prev };
        const enchantment = Math.min(prev[picking]?.enchantment ?? 0, item.max_enchantment);
        next[picking] = { item_id: item.id, enchantment };
        if (picking === 'mainhand' && item.two_handed) delete next.offhand;
        return next;
      });
      setInfo((prev) => ({ ...prev, [item.id]: item }));
      setSpells((prev) => {
        const next = { ...prev };
        if (info[items[picking]?.item_id]?.base_id !== item.base_id) delete next[picking];
        if (picking === 'mainhand' && item.two_handed) delete next.offhand;
        return next;
      });
      setPicking(null);
    },
    [picking, info, items],
  );

  function removeItem(slot) {
    setItems(({ [slot]: _, ...rest }) => rest);
    setSpells(({ [slot]: _, ...rest }) => rest);
  }

  async function changeTier(slot, tier) {
    const current = info[items[slot].item_id];
    const list = await itemsForSlot(slot);
    const target = list.find((it) => it.id === itemIdForTier(current, tier));
    if (!target) return;
    setInfo((prev) => ({ ...prev, [target.id]: target }));
    setItems((prev) => ({
      ...prev,
      [slot]: { item_id: target.id, enchantment: Math.min(prev[slot].enchantment, target.max_enchantment) },
    }));
  }

  function setEnchant(slot, enchantment) {
    setItems((prev) => ({ ...prev, [slot]: { ...prev[slot], enchantment } }));
  }

  function toggleSpell(slot, key, spellId) {
    setSpells((prev) => {
      const forSlot = { ...(prev[slot] ?? {}) };
      if (forSlot[key] === spellId) delete forSlot[key];
      else forSlot[key] = spellId;
      return { ...prev, [slot]: forSlot };
    });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const payload = {
      id: id ?? null,
      ...meta,
      items: Object.entries(items).map(([slot, it]) => ({ slot, ...it })),
      spells: Object.entries(spells).flatMap(([slot, keys]) =>
        Object.entries(keys).map(([spell_key, spell_id]) => ({ slot, spell_key, spell_id })),
      ),
    };
    const { data, error } = await supabase.rpc('save_build', { p_build: payload });
    setSaving(false);
    if (error) return setStatus({ type: 'error', text: errorText(error) });
    setStatus({ type: 'ok', text: 'Build guardada.' });
    if (isNew) navigate(`/builds/${data}`, { replace: true, state: { saved: true } });
  }

  async function remove() {
    if (!window.confirm(`¿Borrar la build "${meta.name}"? No se puede deshacer.`)) return;
    const { error } = await supabase.from('builds').delete().eq('id', id);
    if (error) return setStatus({ type: 'error', text: errorText(error) });
    navigate('/mis-builds');
  }

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setStatus({ type: 'ok', text: 'Enlace copiado.' });
  }

  if (loading) return <p className="page muted">Cargando build…</p>;
  if (!isNew && !ownerId) return <main className="page">{status && <p className="error">{status.text}</p>}</main>;

  const spellSlots = SLOTS.filter((s) => items[s.id] && SLOT_SPELL_KEYS[s.id]);

  return (
    <main className="page editor">
      <section className="equipment card">
        <div className="slot-grid">
          {SLOTS.map((s) => {
            const it = items[s.id];
            const disabled = s.id === 'offhand' && twoHanded;
            return (
              <div key={s.id} className={`slot slot-${s.id}`}>
                <button
                  type="button"
                  className={`slot-button${it ? ' filled' : ''}`}
                  disabled={readOnly || disabled}
                  onClick={() => setPicking(s.id)}
                  title={disabled ? 'El arma es a dos manos' : info[it?.item_id]?.name_es ?? `Elegir ${s.label}`}
                >
                  {it ? (
                    <img src={itemImage(it.item_id, it.enchantment, 128)} alt={info[it.item_id]?.name_es ?? it.item_id} />
                  ) : (
                    <span>{disabled ? '2 manos' : s.label}</span>
                  )}
                </button>
                {it && !readOnly && (
                  <button type="button" className="slot-remove" onClick={() => removeItem(s.id)} aria-label={`Quitar ${s.label}`}>
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="details">
        <form className="card form" onSubmit={save}>
          {readOnly ? (
            <>
              <h1>{meta.name}</h1>
              <p className="muted">
                {CONTENT_TYPES.find((c) => c.id === meta.content_type)?.label}
                {author && ` · por ${author}`}
              </p>
              {meta.description && <p className="description">{meta.description}</p>}
              <button type="button" className="button secondary" onClick={copyLink}>Copiar enlace</button>
            </>
          ) : (
            <>
              <label>
                Nombre
                <input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} maxLength={80} required />
              </label>
              <div className="row">
                <label>
                  Contenido
                  <select value={meta.content_type} onChange={(e) => setMeta({ ...meta, content_type: e.target.value })}>
                    {CONTENT_TYPES.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={meta.is_public}
                    onChange={(e) => setMeta({ ...meta, is_public: e.target.checked })}
                  />
                  Pública
                </label>
              </div>
              <label>
                Notas
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={meta.description}
                  onChange={(e) => setMeta({ ...meta, description: e.target.value })}
                  placeholder="Rotación, cuándo usarla, alternativas…"
                />
              </label>
              <div className="row">
                <button className="button" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
                {!isNew && meta.is_public && (
                  <button type="button" className="button secondary" onClick={copyLink}>Copiar enlace</button>
                )}
                {!isNew && (
                  <button type="button" className="button danger" onClick={remove}>Borrar</button>
                )}
              </div>
            </>
          )}
          {status && <p className={status.type === 'error' ? 'error' : 'ok'}>{status.text}</p>}
        </form>

        {spellSlots.map((s) => (
          <SlotSpells
            key={s.id}
            slot={s.id}
            entry={items[s.id]}
            item={info[items[s.id].item_id]}
            options={options[info[items[s.id].item_id]?.base_id]}
            chosen={spells[s.id] ?? {}}
            readOnly={readOnly}
            onTier={(t) => changeTier(s.id, t)}
            onEnchant={(n) => setEnchant(s.id, n)}
            onToggle={(key, spellId) => toggleSpell(s.id, key, spellId)}
          />
        ))}
        {SLOTS.filter((s) => items[s.id] && !SLOT_SPELL_KEYS[s.id]).map((s) => (
          <SlotSpells
            key={s.id}
            slot={s.id}
            entry={items[s.id]}
            item={info[items[s.id].item_id]}
            readOnly={readOnly}
            onTier={(t) => changeTier(s.id, t)}
            onEnchant={(n) => setEnchant(s.id, n)}
          />
        ))}
      </section>

      {picking && <ItemPicker slot={picking} onPick={pick} onClose={() => setPicking(null)} />}
    </main>
  );
}

// Tier, encantamiento y hechizos de una ranura equipada.
function SlotSpells({ slot, entry, item, options, chosen, readOnly, onTier, onEnchant, onToggle }) {
  const [tiers, setTiers] = useState([]);

  useEffect(() => {
    if (!item || readOnly) return;
    itemsForSlot(slot).then((list) =>
      setTiers(list.filter((it) => it.base_id === item.base_id).map((it) => it.tier).sort((a, b) => a - b)),
    );
  }, [slot, item, readOnly]);

  if (!item) return null;
  const keys = (SLOT_SPELL_KEYS[slot] ?? []).filter((k) => options?.[k]?.length);

  return (
    <div className="card slot-detail">
      <div className="slot-detail-head">
        <img src={itemImage(item.id, entry.enchantment, 64)} alt="" />
        <div>
          <span className="muted small">{SLOT_LABEL[slot]}</span>
          <strong>{item.name_es}</strong>
        </div>
        {readOnly ? (
          <span className="badge">T{item.tier}.{entry.enchantment}</span>
        ) : (
          <div className="row tight">
            <select value={item.tier} onChange={(e) => onTier(Number(e.target.value))} aria-label="Tier">
              {(tiers.length ? tiers : [item.tier]).map((t) => (
                <option key={t} value={t}>T{t}</option>
              ))}
            </select>
            <select value={entry.enchantment} onChange={(e) => onEnchant(Number(e.target.value))} aria-label="Encantamiento">
              {Array.from({ length: item.max_enchantment + 1 }, (_, n) => (
                <option key={n} value={n}>.{n}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {keys.map((key) => {
        const list = readOnly ? options[key].filter((sp) => chosen[key] === sp.id) : options[key];
        if (readOnly && list.length === 0) return null;
        return (
          <div key={key} className="spell-row">
            <span className="spell-key">{SPELL_KEY_LABEL[key] ?? key}</span>
            <div className="spell-options">
              {list.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={`spell${chosen[key] === sp.id ? ' selected' : ''}`}
                  onClick={() => onToggle?.(key, sp.id)}
                  disabled={readOnly}
                  title={sp.name_es ?? sp.id}
                >
                  <img src={spellImage(sp.id, 64)} alt={sp.name_es ?? sp.id} loading="lazy" />
                  {readOnly && <span>{sp.name_es}</span>}
                </button>
              ))}
              {!readOnly && chosen[key] && (
                <span className="spell-name">{options[key].find((sp) => sp.id === chosen[key])?.name_es}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
