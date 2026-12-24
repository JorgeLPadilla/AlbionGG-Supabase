// Datos fijos del juego y URLs del servicio oficial de imágenes de Albion.

const RENDER = 'https://render.albiononline.com/v1';

// Siempre en calidad 4 (Excelente): es el marco con el que se muestran los ítems en las builds.
export const ICON_QUALITY = 4;

export function itemImage(itemId, enchantment = 0, size = 128) {
  const ench = enchantment > 0 ? `@${enchantment}` : '';
  return `${RENDER}/item/${encodeURIComponent(itemId + ench)}.png?size=${size}&quality=${ICON_QUALITY}`;
}

export function spellImage(spellId, size = 64) {
  return `${RENDER}/spell/${encodeURIComponent(spellId)}.png?size=${size}`;
}

// Ranuras del personaje, en el orden del editor.
export const SLOTS = [
  { id: 'mainhand', label: 'Arma' },
  { id: 'offhand', label: 'Segunda Mano' },
  { id: 'head', label: 'Casco' },
  { id: 'armor', label: 'Armadura' },
  { id: 'shoes', label: 'Botas' },
  { id: 'cape', label: 'Capa' },
  { id: 'bag', label: 'Bolsa' },
  { id: 'mount', label: 'Montura' },
  { id: 'food', label: 'Comida' },
  { id: 'potion', label: 'Poción' },
];

export const SLOT_LABEL = Object.fromEntries(SLOTS.map((s) => [s.id, s.label]));

// Ranuras que admiten swaps (piezas alternativas) y cuántos, además de la principal.
export const SWAP_SLOTS = new Set(['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape', 'food', 'potion']);
export const MAX_SWAPS = 3;

// Teclas de hechizo que tiene cada ranura. Capa, bolsa, montura y consumibles no tienen
// hechizos que se elijan.
export const SLOT_SPELL_KEYS = {
  mainhand: ['Q', 'W', 'E', 'P'],
  head: ['D', 'P'],
  armor: ['R', 'P', 'P2'],
  shoes: ['F', 'P'],
};

// Ranuras con filtro de categoría en el selector, como en el AlbionGG original.
export const SLOTS_WITH_CATEGORY = new Set(['mainhand', 'offhand', 'head', 'armor', 'shoes', 'mount']);

// Orden y etiqueta corta de cada tecla, como en el AlbionGG original.
export const SPELL_KEY_ORDER = ['Q', 'W', 'E', 'D', 'F', 'R', 'P', 'P2'];
export const SPELL_KEY_SHORT = { P: 'Pas', P2: 'Sub' };

// Modos de contenido. "variants" = submodo que se elige al lado (Mists solo/dúo, Hellgate
// 1v1/2v2/5v5); "partySize" = se puede indicar la cantidad de jugadores (ZvZ).
// Si cambias los ids, cambia también la regla de la BD (builds_content_type_check).
export const CONTENT_TYPES = [
  { id: 'general', label: 'General' },
  {
    id: 'mists',
    label: 'Mists',
    variants: [
      { id: 'solo', label: 'Solo' },
      { id: 'duo', label: 'Dúo' },
    ],
  },
  { id: 'zvz', label: 'ZvZ', partySize: true },
  { id: 'avalon', label: 'Avalon' },
  { id: 'pve', label: 'PvE' },
  { id: 'arena', label: 'Arena / Crystal' },
  {
    id: 'hellgate',
    label: 'Hellgate',
    variants: [
      { id: '1v1', label: '1v1' },
      { id: '2v2', label: '2v2' },
      { id: '5v5', label: '5v5' },
    ],
  },
  { id: 'open_world', label: 'Open World' },
];

export const CONTENT_BY_ID = Object.fromEntries(CONTENT_TYPES.map((c) => [c.id, c]));

export const COMBATS = [
  { id: 'pvp', label: 'PvP', hint: 'Contra otros jugadores' },
  { id: 'pve', label: 'PvE', hint: 'Contra criaturas' },
];

// Contenidos que solo pueden ser una cosa. En los demás (Avalon, Mists…) se elige.
const FIXED_COMBAT = { zvz: 'pvp', arena: 'pvp', hellgate: 'pvp', pve: 'pve' };
export const fixedCombat = (contentType) => FIXED_COMBAT[contentType] ?? null;

// PvP o PvE de una build o composición; null si no se indicó.
export const combatOf = ({ content_type, combat }) => fixedCombat(content_type) ?? combat ?? null;

// "Hellgate 2v2", "Mists Solo", "ZvZ · 20 jugadores"
export function contentLabel({ content_type, content_variant, party_size }) {
  const type = CONTENT_BY_ID[content_type];
  if (!type) return content_type;
  const variant = type.variants?.find((v) => v.id === content_variant);
  let text = variant ? `${type.label} ${variant.label}` : type.label;
  if (party_size) text += ` · ${party_size} jugadores`;
  return text;
}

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

// Para buscar sin importar acentos ni mayúsculas.
export const norm = (str) =>
  (str ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
