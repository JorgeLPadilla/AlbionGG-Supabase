// Lecturas del catálogo (ítems y hechizos), con caché en memoria:
// el catálogo solo cambia cuando corres el importador.
import { supabase } from './supabase';

const ITEM_COLUMNS =
  'id, base_id, tier, slot, category, subcategory, two_handed, max_enchantment, item_power, name_es, name_en';

const slotCache = new Map();
const itemCache = new Map();
const spellsCache = new Map();

// Todos los ítems de una ranura (la más grande, armas, tiene ~670: cabe en una consulta).
export async function itemsForSlot(slot) {
  if (!slotCache.has(slot)) {
    const promise = supabase
      .from('items')
      .select(ITEM_COLUMNS)
      .eq('slot', slot)
      .order('category')
      .order('tier', { ascending: false })
      .order('name_es')
      .limit(2000)
      .then(({ data, error }) => {
        if (error) throw error;
        data.forEach((it) => itemCache.set(it.id, it));
        return data;
      });
    slotCache.set(slot, promise);
    promise.catch(() => slotCache.delete(slot));
  }
  return slotCache.get(slot);
}

export async function itemsByIds(ids) {
  const missing = ids.filter((id) => !itemCache.has(id));
  if (missing.length) {
    const { data, error } = await supabase.from('items').select(ITEM_COLUMNS).in('id', missing);
    if (error) throw error;
    data.forEach((it) => itemCache.set(it.id, it));
  }
  return Object.fromEntries(ids.filter((id) => itemCache.has(id)).map((id) => [id, itemCache.get(id)]));
}

// Hechizos disponibles para un ítem, agrupados por tecla: { Q: [spell, …], W: […], … }
export async function spellsForBase(baseId) {
  if (!spellsCache.has(baseId)) {
    const promise = supabase
      .from('item_spells')
      .select('spell_key, sort_order, spells (id, is_passive, name_es, name_en)')
      .eq('base_id', baseId)
      .order('sort_order')
      .then(({ data, error }) => {
        if (error) throw error;
        const byKey = {};
        for (const row of data) (byKey[row.spell_key] ??= []).push(row.spells);
        return byKey;
      });
    spellsCache.set(baseId, promise);
    promise.catch(() => spellsCache.delete(baseId));
  }
  return spellsCache.get(baseId);
}
