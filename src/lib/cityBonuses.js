// Bonos de producción: el fijo de cada ciudad (datos del juego) y los dos del día (Albion Online Data Project).
import data from '@/data/cityBonuses.json';
import { norm } from './albion';
import { HOSTS } from './prices';

export const CITIES = data.cities;
// Los "Rest" están en las Outlands: sirven, pero no son la primera opción de casi nadie.
export const isRest = (city) => city.endsWith('Rest');

// id del juego -> [nombre, otras formas de buscarlo]
const LABELS = {
  sword: ['Espadas'], axe: ['Hachas'], mace: ['Mazas'], hammer: ['Martillos'], crossbow: ['Ballestas'],
  knuckles: ['Guantes de guerra', 'puños nudilleras'], bow: ['Arcos'], spear: ['Lanzas'], dagger: ['Dagas'],
  quarterstaff: ['Varas', 'bastones quarterstaff'], shapeshifterstaff: ['Bastones de cambiaformas', 'shapeshifter transformacion'],
  naturestaff: ['Bastones de naturaleza', 'natural'], firestaff: ['Bastones de fuego', 'igneo'],
  froststaff: ['Bastones de hielo', 'escarcha'], arcanestaff: ['Bastones arcanos'],
  holystaff: ['Bastones sagrados', 'healer'], cursestaff: ['Bastones malditos'],
  plate_helmet: ['Cascos de placas', 'cabeza'], plate_armor: ['Armaduras de placas', 'pecho'], plate_shoes: ['Botas de placas', 'zapatos'],
  leather_helmet: ['Capuchas de cuero', 'cascos cabeza'], leather_armor: ['Chaquetas de cuero', 'armaduras pecho'],
  leather_shoes: ['Zapatos de cuero', 'botas'],
  cloth_helmet: ['Hábitos de tela', 'cascos cabeza'], cloth_armor: ['Túnicas de tela', 'armaduras pecho'], cloth_shoes: ['Sandalias de tela', 'botas zapatos'],
  offhand: ['Segunda mano', 'offhand off hand escudos antorchas libros'], cape: ['Capas'], bag: ['Bolsas', 'mochilas'],
  gatherergear: ['Ropa de recolección', 'recolector'], tools: ['Herramientas'], food: ['Comida', 'cocina'], potion: ['Pociones', 'alquimia'],
  ore: ['Refinar mineral', 'lingotes metal'], wood: ['Refinar madera', 'tablas'], hide: ['Refinar piel', 'cuero'],
  fiber: ['Refinar fibra', 'tela algodon'], rock: ['Refinar piedra', 'bloques'],
  meat_pig: ['Carne de cerdo', 'carnicero'], meat_goose: ['Carne de ganso', 'carnicero'], meat_goat: ['Carne de cabra', 'carnicero'],
  meat_cow: ['Carne de ternera', 'res vaca carnicero'], meat_chicken: ['Carne de pollo', 'carnicero'], meat_sheep: ['Carne de carnero', 'oveja carnicero'],
};
const ICONS = {
  sword: 'T8_MAIN_SWORD', axe: 'T8_MAIN_AXE', mace: 'T8_MAIN_MACE', hammer: 'T8_MAIN_HAMMER', crossbow: 'T8_2H_CROSSBOW', bow: 'T8_2H_BOW',
  spear: 'T8_MAIN_SPEAR', dagger: 'T8_MAIN_DAGGER', knuckles: 'T8_2H_KNUCKLES_SET1', quarterstaff: 'T8_2H_QUARTERSTAFF',
  shapeshifterstaff: 'T8_2H_SHAPESHIFTER_SET1', naturestaff: 'T8_MAIN_NATURESTAFF', firestaff: 'T8_MAIN_FIRESTAFF', froststaff: 'T8_MAIN_FROSTSTAFF',
  arcanestaff: 'T8_MAIN_ARCANESTAFF', holystaff: 'T8_MAIN_HOLYSTAFF', cursestaff: 'T8_MAIN_CURSEDSTAFF', offhand: 'T8_OFF_SHIELD',
  cape: 'T8_CAPE', bag: 'T8_BAG', tools: 'T8_2H_TOOL_PICK', gatherergear: 'T8_BACKPACK_GATHERER_FIBER', food: 'T8_MEAL_STEW', potion: 'T6_POTION_HEAL',
  ore: 'T8_METALBAR', wood: 'T8_PLANKS', hide: 'T8_LEATHER', fiber: 'T8_CLOTH', rock: 'T8_STONEBLOCK',
};
const armorIcon = (id) => {
  const [mat, slot] = id.split('_');
  const part = { helmet: 'HEAD', armor: 'ARMOR', shoes: 'SHOES' }[slot];
  return part && mat !== 'meat' ? `T8_${part}_${mat.toUpperCase()}_SET1` : null;
};
const REFINING = new Set(['ore', 'wood', 'hide', 'fiber', 'rock']);

export const CATEGORIES = Object.keys(LABELS).map((id) => {
  const { cities, items } = data.categories[id];
  const [name, extra = ''] = LABELS[id];
  return {
    id,
    name,
    icon: ICONS[id] ?? armorIcon(id) ?? items[0][0],
    refining: REFINING.has(id),
    // Primero las ciudades y al final los Rest.
    cities: Object.entries(cities).map(([city, pct]) => ({ city, pct })).sort((a, b) => isRest(a.city) - isRest(b.city)),
    text: words(`${name} ${extra}`),
    items: items.map(([itemId, itemName]) => ({ id: itemId, name: itemName, text: words(itemName) })),
  };
});
export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

function words(s) {
  return norm(s).split(/[^a-z0-9]+/).filter(Boolean);
}
const FILLER = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'para', 'y']);
// "bastones sagrados" -> ["baston", "sagrado"], para que dé igual singular o plural.
const queryWords = (q) =>
  words(q).filter((w) => !FILLER.has(w)).map((w) => (/[nrl]es$/.test(w) && w.length > 5 ? w.slice(0, -2) : w.length > 3 ? w.replace(/s$/, '') : w));
const hits = (query, text) => query.every((q) => text.some((w) => w.startsWith(q)));

// Categorías que coinciden por su nombre, por ciudad o por un ítem ("claymore" -> Espadas, con `match`).
export function searchCategories(q) {
  const query = queryWords(q);
  if (!query.length) return CATEGORIES.map((c) => ({ ...c, match: null }));
  const byName = CATEGORIES.filter((c) => hits(query, c.text) || c.cities.some((x) => hits(query, words(x.city))));
  const byItem = CATEGORIES.filter((c) => !byName.includes(c))
    .map((c) => ({ ...c, match: c.items.find((i) => hits(query, i.text)) }))
    .filter((c) => c.match);
  return [...byName.map((c) => ({ ...c, match: null })), ...byItem];
}

// Fechas del juego: ticks de .NET (100 ns desde el año 1).
const fromTicks = (t) => t / 1e4 - 62135596800000;

// Bonos vigentes: [{ category, pct, end }]. [] si ningún jugador ha reportado los de hoy.
export async function fetchDailyBonuses(server, signal) {
  const r = await fetch(`${HOSTS[server]}/api/v2/stats/festivities`, { signal });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`festivities: ${r.status}`);
  const { Events } = await r.json();
  return (Events ?? [])
    .filter((e) => data.events[e.UniqueName])
    .map((e) => ({ category: data.events[e.UniqueName][0], pct: data.events[e.UniqueName][1], start: fromTicks(e.StartTime), end: fromTicks(e.EndTime) }));
}
