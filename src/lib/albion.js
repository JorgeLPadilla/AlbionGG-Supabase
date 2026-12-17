// Datos fijos del juego y URLs del servicio oficial de imágenes de Albion.

const RENDER = 'https://render.albiononline.com/v1';

export function itemImage(itemId, enchantment = 0, size = 128) {
  const ench = enchantment > 0 ? `@${enchantment}` : '';
  return `${RENDER}/item/${encodeURIComponent(itemId + ench)}.png?size=${size}&quality=1`;
}

export function spellImage(spellId, size = 64) {
  return `${RENDER}/spell/${encodeURIComponent(spellId)}.png?size=${size}`;
}

// Ranuras del personaje, en el orden de la cuadrícula del inventario del juego.
export const SLOTS = [
  { id: 'bag', label: 'Bolsa' },
  { id: 'head', label: 'Cabeza' },
  { id: 'cape', label: 'Capa' },
  { id: 'mainhand', label: 'Arma' },
  { id: 'armor', label: 'Pecho' },
  { id: 'offhand', label: 'Mano secundaria' },
  { id: 'potion', label: 'Poción' },
  { id: 'shoes', label: 'Zapatos' },
  { id: 'food', label: 'Comida' },
  { id: 'mount', label: 'Montura' },
];

export const SLOT_LABEL = Object.fromEntries(SLOTS.map((s) => [s.id, s.label]));

// Teclas de hechizo que tiene cada ranura (el resto de ranuras no tiene hechizos).
export const SLOT_SPELL_KEYS = {
  mainhand: ['Q', 'W', 'E', 'P'],
  armor: ['R', 'P', 'P2'],
  head: ['D', 'P'],
  shoes: ['F', 'P'],
  cape: ['P'],
  bag: ['P'],
  mount: ['P', 'P2'],
};

export const SPELL_KEY_LABEL = { P: 'Pasiva', P2: 'Pasiva 2' };

export const CONTENT_TYPES = [
  { id: 'general', label: 'General' },
  { id: 'zvz', label: 'ZvZ' },
  { id: 'smallscale', label: 'Small scale' },
  { id: 'ganking', label: 'Ganking' },
  { id: 'pve', label: 'PvE' },
  { id: 'hellgate', label: 'Hellgate' },
  { id: 'arena', label: 'Arena / Cristal' },
  { id: 'corrupted', label: 'Mazmorra corrupta' },
  { id: 'mists', label: 'Brumas' },
];

export const CONTENT_LABEL = Object.fromEntries(CONTENT_TYPES.map((c) => [c.id, c.label]));

// Las monturas y consumibles se eligen por tier exacto; el equipo por defecto en T8.
export const DEFAULT_TIER = {
  mount: 'all',
  food: 'all',
  potion: 'all',
};

// Nombres en español de las categorías del juego (shopsubcategory1).
const CATEGORY_ES = {
  arcanestaff: 'Bastones arcanos',
  axe: 'Hachas',
  bow: 'Arcos',
  crossbow: 'Ballestas',
  cursestaff: 'Bastones malditos',
  dagger: 'Dagas',
  firestaff: 'Bastones de fuego',
  froststaff: 'Bastones de hielo',
  hammer: 'Martillos',
  holystaff: 'Bastones sagrados',
  knuckles: 'Guanteletes de guerra',
  mace: 'Mazas',
  naturestaff: 'Bastones naturales',
  quarterstaff: 'Bastones de combate',
  spear: 'Lanzas',
  sword: 'Espadas',
  booktype: 'Libros',
  shieldtype: 'Escudos',
  torchtype: 'Antorchas y orbes',
  cloth_armor: 'Tela',
  leather_armor: 'Cuero',
  plate_armor: 'Placas',
  cloth_helmet: 'Tela',
  leather_helmet: 'Cuero',
  plate_helmet: 'Placas',
  cloth_shoes: 'Tela',
  leather_shoes: 'Cuero',
  plate_shoes: 'Placas',
  bags: 'Bolsas',
  satchels: 'Morrales',
  basemounts: 'Monturas básicas',
  battle_mount: 'Monturas de batalla',
  raremounts: 'Monturas raras',
  food: 'Comida',
  potions: 'Pociones',
  accessoires_capes_capes: 'Capas básicas',
  other: 'Otras',
};

// sword → Espadas; accessoires_capes_martlock → Capa de Martlock
export function prettyCategory(category) {
  if (!category) return 'Otros';
  if (CATEGORY_ES[category]) return CATEGORY_ES[category];
  const cape = /^accessoires_capes_(.+)$/.exec(category);
  const text = (cape ? `capa de ${cape[1]}` : category).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Busca la variante del mismo ítem en otro tier (T8_MAIN_SWORD → T6_MAIN_SWORD).
export function itemIdForTier(item, tier) {
  return `T${tier}_${item.base_id}`;
}
