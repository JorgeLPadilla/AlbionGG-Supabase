// Genera src/data/crafting.json con las recetas de cocina, alquimia e ingredientes
// a partir de los datos oficiales del juego (ao-data/ao-bin-dumps).
//   node scripts/build-crafting.mjs --source <carpeta con items.json y formatted_items.json>
import fs from 'node:fs';
import path from 'node:path';

const argi = process.argv.indexOf('--source');
if (argi < 0) {
  console.error('Uso: node scripts/build-crafting.mjs --source <carpeta de ao-bin-dumps>');
  process.exit(1);
}
const dir = process.argv[argi + 1];
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

const names = new Map();
for (const f of read('formatted_items.json')) {
  if (f.UniqueName && f.LocalizedNames) names.set(f.UniqueName, f.LocalizedNames['ES-ES'] ?? f.LocalizedNames['EN-US']);
}
const name = (id) => names.get(id) ?? id;
const items = read('items.json').items;
const all = new Map();
for (const list of Object.values(items)) if (Array.isArray(list)) for (const it of list) all.set(it['@uniquename'], it);

const tierOf = (id) => Number(/^T(\d)/.exec(id)?.[1] ?? 1);
const resources = (req) =>
  [].concat(req?.craftresource ?? []).map((r) => ({
    id: r['@uniquename'],
    name: name(r['@uniquename']),
    count: Number(r['@count']),
    // Algunos recursos (fichas de Ávalon, etc.) no se devuelven con el retorno de recursos.
    ...(r['@maxreturnamount'] != null ? { noReturn: Number(r['@maxreturnamount']) === 0 } : {}),
  }));

function recipe(id, category, req, enchantments = []) {
  return {
    id,
    name: name(id),
    tier: tierOf(id),
    category,
    amount: Number(req['@amountcrafted'] ?? 1),
    focus: Number(req['@craftingfocus'] ?? 0),
    ingredients: resources(req),
    enchants: enchantments.map((e) => {
      const r = [].concat(e.craftingrequirements)[0];
      return { level: Number(e['@enchantmentlevel']), amount: Number(r['@amountcrafted'] ?? 1), focus: Number(r['@craftingfocus'] ?? 0), ingredients: resources(r) };
    }),
  };
}

const recipes = [];
for (const c of items.consumableitem) {
  const id = c['@uniquename'];
  const category = /_POTION_/.test(id) ? 'POTION' : /_MEAL_/.test(id) ? 'FOOD' : null;
  const req = [].concat(c.craftingrequirements ?? [])[0];
  if (!category || !req || id.startsWith('UNIQUE')) continue;
  recipes.push(recipe(id, category, req, [].concat(c.enchantments?.enchantment ?? [])));
}

// Ingredientes intermedios que se fabrican: harina, pan, mantequilla, alcohol, carne,
// salsa de pescado y extracto alquímico.
const INTERMEDIATE = /^T\d_(FLOUR|BREAD|BUTTER|ALCOHOL|MEAT)$|^T1_(FISHSAUCE|ALCHEMY_EXTRACT)_LEVEL\d$/;
for (const [id, it] of all) {
  if (!INTERMEDIATE.test(id)) continue;
  const req = [].concat(it.craftingrequirements ?? [])[0];
  if (req) recipes.push(recipe(id, 'INGREDIENT', req));
}

const order = { FOOD: 0, POTION: 1, INGREDIENT: 2 };
recipes.sort((a, b) => order[a.category] - order[b.category] || a.name.localeCompare(b.name) || a.tier - b.tier);
fs.writeFileSync(path.resolve('src/data/crafting.json'), JSON.stringify({ recipes }));
const count = (c) => recipes.filter((r) => r.category === c).length;
console.log(`crafting.json: ${count('FOOD')} comidas, ${count('POTION')} pociones, ${count('INGREDIENT')} ingredientes`);
