// Lectura y guardado de composiciones.
import { supabase } from './supabase';
import { hydrate, toState } from './builds';

// Roles de un puesto, con los colores del AlbionGG original.
export const ROLES = [
  { id: 'tank', label: 'Tanque', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  { id: 'offtank', label: 'Off Tank', color: '#06b6d4', bg: 'rgba(6,182,212,0.12)' },
  { id: 'healer', label: 'Healer', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  { id: 'support', label: 'Soporte', color: '#a855f7', bg: 'rgba(168,85,247,0.12)' },
  { id: 'dps_melee', label: 'DPS Melee', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' },
  { id: 'dps_ranged', label: 'DPS Rango', color: '#f97316', bg: 'rgba(249,115,22,0.12)' },
  { id: 'stopper', label: 'Stopper', color: '#eab308', bg: 'rgba(234,179,8,0.12)' },
];
export const ROLE_BY_ID = Object.fromEntries(ROLES.map((r) => [r.id, r]));

const BUILD_FIELDS =
  'id, owner_id, name, description, is_public, content_type, content_variant, party_size, profiles (username), ' +
  'build_items!build_items_build_id_fkey (slot, item_id, enchantment), build_spells (slot, spell_key, spell_id)';

export const COMP_SELECT =
  'id, owner_id, guild_id, name, description, content_type, content_variant, party_size, is_public, updated_at, ' +
  'profiles (username), ' +
  `composition_entries (id, role, build_id, quantity, notes, sort_order, builds (${BUILD_FIELDS}))`;

export function metaFromComposition(c) {
  return {
    name: c.name,
    description: c.description ?? '',
    content_type: c.content_type,
    content_variant: c.content_variant ?? null,
    party_size: c.party_size ?? null,
    is_public: c.is_public,
  };
}

export function sortedEntries(c) {
  return [...(c.composition_entries ?? [])].sort((a, b) => a.sort_order - b.sort_order);
}

export function totalPlayers(entries) {
  return entries.reduce((sum, e) => sum + (Number(e.quantity) || 0), 0);
}

// Jugadores por rol, en el orden de ROLES: [{ role, count }]
export function roleCounts(entries) {
  const counts = {};
  for (const e of entries) counts[e.role] = (counts[e.role] ?? 0) + (Number(e.quantity) || 0);
  return ROLES.filter((r) => counts[r.id]).map((r) => ({ role: r, count: counts[r.id] }));
}

// Carga del catálogo los ítems y hechizos de todas las builds de varias composiciones.
// Devuelve { states: { build_id: { equipment, spells } }, spellOptions }.
export async function hydrateCompositions(comps) {
  const builds = comps.flatMap((c) => (c.composition_entries ?? []).map((e) => e.builds).filter(Boolean));
  const unique = [...new Map(builds.map((b) => [b.id, b])).values()];
  const { items, spellOptions } = await hydrate(unique);
  return { states: Object.fromEntries(unique.map((b) => [b.id, toState(b, items)])), spellOptions };
}

export async function saveComposition({ id, meta, entries }) {
  const payload = {
    id: id ?? null,
    ...meta,
    entries: entries.map((e) => ({
      role: e.role,
      build_id: e.build_id || null,
      quantity: e.quantity,
      notes: e.notes ?? '',
    })),
  };
  const { data, error } = await supabase.rpc('save_composition', { p_comp: payload });
  if (error) throw error;
  return data;
}

export async function deleteComposition(id) {
  const { error } = await supabase.from('compositions').delete().eq('id', id);
  if (error) throw error;
}
