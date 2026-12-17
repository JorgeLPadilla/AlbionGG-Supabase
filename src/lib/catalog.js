// Lecturas del catálogo (ítems y hechizos), con caché en memoria:
// el catálogo solo cambia cuando corres el importador.
import { supabase } from './supabase';

const ITEM_COLUMNS =
  'id, base_id, tier, slot, category, subcategory, two_handed, max_enchantment, item_power, name_es, name_en';

const slotCache = new Map();
const itemCache = new Map();
const spellsCache = new Map();

// Ítems que se pueden elegir en una ranura: uno por tipo de ítem (base_id), en su tier más
// alto. Así no hay que elegir tier: siempre es T8, o el máximo que exista (por ejemplo,
// las monturas que solo salen en un tier).
export async function itemsForSlot(slot) {
  if (!slotCache.has(slot)) {
    const promise = supabase
      .from('items')
      .select(ITEM_COLUMNS)
      .eq('slot', slot)
      .order('tier', { ascending: false })
      .limit(5000)
      .then(({ data, error }) => {
        if (error) throw error;
        const best = new Map();
        for (const it of data) {
          itemCache.set(it.id, it);
          // Capas decorativas y estandartes: son apariencias sin imagen, no se ofrecen.
          if (it.slot === 'cape' && it.category === 'other') continue;
          if (!best.has(it.base_id)) best.set(it.base_id, it);
        }
        return [...best.values()].sort((a, b) => (a.name_es ?? '').localeCompare(b.name_es ?? '', 'es'));
      });
    slotCache.set(slot, promise);
    promise.catch(() => slotCache.delete(slot));
  }
  return slotCache.get(slot);
}

export async function itemsByIds(ids) {
  const unique = [...new Set(ids)];
  const missing = unique.filter((id) => !itemCache.has(id));
  if (missing.length) {
    const { data, error } = await supabase.from('items').select(ITEM_COLUMNS).in('id', missing);
    if (error) throw error;
    data.forEach((it) => itemCache.set(it.id, it));
  }
  return Object.fromEntries(unique.filter((id) => itemCache.has(id)).map((id) => [id, itemCache.get(id)]));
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

// Hechizos de varios ítems a la vez: { base_id: { Q: [...] } }
export async function spellsForBases(baseIds) {
  const unique = [...new Set(baseIds)];
  const loaded = await Promise.all(unique.map(async (b) => [b, await spellsForBase(b)]));
  return Object.fromEntries(loaded);
}
