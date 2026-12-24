// Lectura y guardado de composiciones.
import { supabase } from './supabase';
import { SWAPS_SELECT, hydrate, toState } from './builds';
import { combatOf } from './albion';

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
  'id, owner_id, guild_id, name, description, is_public, content_type, content_variant, party_size, combat, profiles (username), ' +
  'build_items!build_items_build_id_fkey (slot, item_id, enchantment), build_spells (slot, spell_key, spell_id), ' +
  SWAPS_SELECT;

export const COMP_SELECT =
  'id, owner_id, guild_id, name, description, content_type, content_variant, party_size, combat, is_public, updated_at, ' +
  'profiles (username), guilds (id, name, tag), ' +
  `composition_entries (id, role, build_id, notes, sort_order, builds (${BUILD_FIELDS}))`;

export function metaFromComposition(c) {
  return {
    name: c.name,
    description: c.description ?? '',
    content_type: c.content_type,
    content_variant: c.content_variant ?? null,
    party_size: c.party_size ?? null,
    combat: c.combat ?? null,
    is_public: c.is_public,
    guild_id: c.guild_id ?? null,
  };
}

export function sortedEntries(c) {
  return [...(c.composition_entries ?? [])].sort((a, b) => a.sort_order - b.sort_order);
}

// Cada puesto es un jugador. Pasa de 20 (el máximo de un grupo) porque en ZvZ una
// composición puede repartirse en varios grupos.
export const MAX_COMP_ROLES = 50;

// Contenidos que se pueden elegir en una composición: sin los modos de un solo jugador.
// size = jugadores fijos; sin size, la cantidad la decide quien la crea.
export const COMP_CONTENTS = [
  { type: 'zvz', variant: null, label: 'ZvZ' },
  { type: 'mists', variant: 'duo', label: 'Duo Mists', size: 2 },
  { type: 'arena', variant: null, label: 'Arena / Crystal', size: 5 },
  { type: 'hellgate', variant: '2v2', label: 'Hellgate 2v2', size: 2 },
  { type: 'hellgate', variant: '5v5', label: 'Hellgate 5v5', size: 5 },
  { type: 'avalon', variant: null, label: 'Avalon' },
  { type: 'pve', variant: null, label: 'PvE' },
  { type: 'open_world', variant: null, label: 'Open World' },
  { type: 'general', variant: null, label: 'General' },
];

// Contenido de una composición. Las guardadas antes con un submodo que ya no se ofrece
// (Mists solo, Hellgate 1v1 o "cualquiera") caen en el primero de su mismo modo.
export function compContent({ content_type, content_variant }) {
  return (
    COMP_CONTENTS.find((c) => c.type === content_type && c.variant === (content_variant ?? null)) ??
    COMP_CONTENTS.find((c) => c.type === content_type) ??
    COMP_CONTENTS[0]
  );
}

// Jugadores que debe tener: los fijos del contenido, o los indicados al crearla.
export function compSize(comp) {
  const filled = comp.composition_entries?.length ?? 0;
  return compContent(comp).size ?? Math.max(filled, comp.party_size ?? 0);
}

// "2 jugadores", o "3 de 5 jugadores" si le faltan puestos.
export function playersLabel(comp) {
  const filled = comp.composition_entries?.length ?? 0;
  const size = compSize(comp);
  if (filled !== size) return `${filled} de ${size} jugadores`;
  return size === 1 ? '1 jugador' : `${size} jugadores`;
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
    combat: combatOf(meta),
    entries: entries.map((e) => ({
      role: e.role,
      build_id: e.build_id || null,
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
