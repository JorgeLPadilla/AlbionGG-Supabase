// Lectura y guardado de builds, y conversión al formato que usan los componentes.
import { supabase } from './supabase';
import { itemsByIds, spellsForBases } from './catalog';
import { SLOT_SPELL_KEYS, combatOf } from './albion';

export const SWAPS_SELECT = 'build_swaps (slot, position, item_id, enchantment, note, spells)';

// "!build_items_build_id_fkey": hay dos caminos de builds a build_items (directo y vía
// build_spells) y PostgREST necesita saber cuál usar.
export const BUILD_SELECT =
  'id, owner_id, guild_id, name, description, content_type, content_variant, party_size, combat, is_public, updated_at, ' +
  'profiles (username), guilds (id, name, tag), ' +
  'build_items!build_items_build_id_fkey (slot, item_id, enchantment), ' +
  'build_spells (slot, spell_key, spell_id), ' +
  SWAPS_SELECT;

// Datos generales de una build, como los usa el formulario.
export function metaFromBuild(b) {
  return {
    name: b.name,
    description: b.description ?? '',
    content_type: b.content_type,
    content_variant: b.content_variant ?? null,
    party_size: b.party_size ?? null,
    combat: b.combat ?? null,
    is_public: b.is_public,
    guild_id: b.guild_id ?? null,
  };
}

// Trae del catálogo los ítems de varias builds y los hechizos de sus piezas.
export async function hydrate(builds) {
  const items = await itemsByIds(builds.flatMap((b) => [...b.build_items, ...(b.build_swaps ?? [])].map((i) => i.item_id)));
  const bases = Object.values(items)
    .filter((it) => SLOT_SPELL_KEYS[it.slot])
    .map((it) => it.base_id);
  const spellOptions = await spellsForBases(bases);
  return { items, spellOptions };
}

// Fila de la BD → { equipment: { slot: { item, enchantment } }, spells: { slot: { key: id } },
//                    swaps: { slot: [{ item, enchantment, note, spells }] } }
export function toState(build, items) {
  const equipment = {};
  for (const bi of build.build_items ?? []) {
    equipment[bi.slot] = { item: items[bi.item_id] ?? { id: bi.item_id }, enchantment: bi.enchantment };
  }
  const spells = {};
  for (const s of build.build_spells ?? []) (spells[s.slot] ??= {})[s.spell_key] = s.spell_id;
  const swaps = {};
  for (const s of [...(build.build_swaps ?? [])].sort((x, y) => x.position - y.position)) {
    (swaps[s.slot] ??= []).push({
      item: items[s.item_id] ?? { id: s.item_id },
      enchantment: s.enchantment,
      note: s.note ?? '',
      spells: s.spells ?? {},
    });
  }
  return { equipment, spells, swaps };
}

export async function saveBuild({ id, meta, equipment, spells, swaps }) {
  const payload = {
    id: id ?? null,
    ...meta,
    combat: combatOf(meta),
    items: Object.entries(equipment)
      .filter(([, e]) => e?.item)
      .map(([slot, e]) => ({ slot, item_id: e.item.id, enchantment: e.enchantment })),
    spells: Object.entries(spells).flatMap(([slot, keys]) =>
      Object.entries(keys).map(([spell_key, spell_id]) => ({ slot, spell_key, spell_id })),
    ),
    swaps: Object.entries(swaps ?? {}).flatMap(([slot, list]) =>
      list.map((s) => ({ slot, item_id: s.item.id, enchantment: s.enchantment, note: s.note, spells: s.spells })),
    ),
  };
  const { data, error } = await supabase.rpc('save_build', { p_build: payload });
  if (error) throw error;
  return data;
}

export async function deleteBuild(id) {
  const { error } = await supabase.from('builds').delete().eq('id', id);
  if (error) throw error;
}
