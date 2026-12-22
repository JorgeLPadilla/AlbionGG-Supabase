// Calculadora de crafteo: recetas oficiales de cocina, alquimia e ingredientes.
import crafting from '@/data/crafting.json';

export const RECIPES = crafting.recipes;
export const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

export const CATEGORIES = [
  { id: 'FOOD', label: 'Comida' },
  { id: 'POTION', label: 'Poción' },
  { id: 'INGREDIENT', label: 'Ingrediente' },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

// Bonificación de producción → retorno de recursos: RRR = 1 − 1 / (1 + bono).
// Valores estándar del juego: 18 % en ciudad real, +15 % con el bono de la ciudad
// para esa categoría y +59 % al usar foco.
export const PRODUCTION_BONUS = { base: 18, city: 15, focus: 59 };
export const returnRate = (bonusPct) => 1 - 1 / (1 + bonusPct / 100);

// Impuestos al vender en el mercado: impuesto de venta + tarifa de publicación.
export const TAXES = [
  { id: 'premium', label: 'Premium (4 % + 2.5 %)', rate: 0.065 },
  { id: 'free', label: 'Sin premium (8 % + 2.5 %)', rate: 0.105 },
  { id: 'none', label: 'Sin impuestos', rate: 0 },
];

// Receta efectiva con el nivel de encantamiento elegido.
export function recipeAt(recipe, level) {
  if (!level) return { ...recipe, level: 0, outputId: recipe.id };
  const e = recipe.enchants.find((x) => x.level === level);
  if (!e) return { ...recipe, level: 0, outputId: recipe.id };
  return { ...recipe, level, amount: e.amount, focus: e.focus, ingredients: e.ingredients, outputId: `${recipe.id}@${level}` };
}

// Cuántos crafteos:
//  - mode 'qty': quieres `value` unidades → crafteos para llegar
//  - mode 'have': tienes `value` del ingrediente `ingId` → crafteos que alcanzan
// Con retorno de recursos cada crafteo gasta en promedio count × (1 − RRR) de lo que se devuelve.
export function craftsFor(r, { mode, value, ingId, rrr }) {
  const v = Number(value);
  if (!(v > 0)) return 1;
  if (mode === 'have') {
    const ing = r.ingredients.find((i) => i.id === ingId);
    if (!ing) return 1;
    const perCraft = ing.noReturn ? ing.count : ing.count * (1 - rrr);
    return Math.max(0, Math.floor(v / perCraft));
  }
  return Math.ceil(v / r.amount);
}

// Tabla de ingredientes para `crafts` crafteos.
export function ingredientRows(r, crafts, rrr) {
  return r.ingredients.map((i) => {
    const total = i.count * crafts;
    const real = i.noReturn ? total : Math.ceil(total * (1 - rrr));
    return { ...i, total, real, returned: total - real };
  });
}
