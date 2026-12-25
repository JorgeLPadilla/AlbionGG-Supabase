// Genera src/data/cityBonuses.json: qué ciudad da bono a cada categoría y cuánto vale cada bono del día.
//   node scripts/build-city-bonuses.mjs --source <carpeta de ao-bin-dumps>
// Necesita craftingmodifiers.json, festivities.json, items.json y formatted_items.json (carpeta formatted).
import fs from 'node:fs';
import path from 'node:path';

const argi = process.argv.indexOf('--source');
if (argi < 0) {
  console.error('Uso: node scripts/build-city-bonuses.mjs --source <carpeta de ao-bin-dumps>');
  process.exit(1);
}
const dir = process.argv[argi + 1];
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const pct = (v) => Math.round(Number(v) * 100);

const CITIES = {
  '0000': 'Thetford', 1000: 'Lymhurst', 2000: 'Bridgewatch', 3004: 'Martlock', 4000: 'Fort Sterling',
  3003: 'Caerleon', 5000: 'Brecilien', 4300: "Arthur's Rest", 1012: "Merlyn's Rest", '0008': "Morgana's Rest",
};

const names = new Map(read('formatted_items.json').map((f) => [f.UniqueName, f.LocalizedNames?.['ES-ES'] ?? f.LocalizedNames?.['EN-US']]));

const cities = {};
const bonus = {}; // categoría -> { ciudad: % }
for (const loc of read('craftingmodifiers.json').craftingmodifiers.craftinglocation) {
  const city = CITIES[loc['@clusterid']];
  if (!city) continue; // escondites y territorios
  cities[city] = { craft: pct(loc.craftingbonus['@value']), refine: pct(loc.refiningbonus['@value']) };
  for (const m of [].concat(loc.craftingmodifier ?? [])) (bonus[m['@name']] ??= {})[city] = pct(m['@value']);
}

// Ítems de cada categoría, para poder buscar por nombre ("claymore" -> espadas). Un nombre por línea de ítem.
const items = {};
for (const list of Object.values(read('items.json').items)) {
  for (const it of [].concat(list)) {
    const cat = it?.['@craftingcategory'];
    const id = it?.['@uniquename'];
    if (!cat || !bonus[cat] || /_LEVEL\d|_NONTRADABLE|^UNIQUE|_SKIN/.test(id)) continue;
    const name = (names.get(id) ?? '').replace(/ del? (principiante|novato|aprendiz|obrero|iniciado|experto|maestro|gran maestro|anciano)$/i, '');
    if (!name) continue;
    const seen = (items[cat] ??= new Map());
    if (!seen.has(name)) seen.set(name, id);
  }
}

const events = {};
(function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (!o || typeof o !== 'object') return;
  for (const e of [].concat(o.craftbonusevent ?? [])) events[e['@uniquename']] = [e['@category'], pct(e['@value'])];
  Object.values(o).forEach(walk);
})(read('festivities.json'));

const categories = Object.fromEntries(
  Object.entries(bonus).map(([id, c]) => [id, { cities: c, items: [...(items[id] ?? [])].map(([name, itemId]) => [itemId, name]) }]),
);
fs.writeFileSync('src/data/cityBonuses.json', JSON.stringify({ cities, categories, events }));
for (const [id, c] of Object.entries(categories)) console.log(id, JSON.stringify(c.cities), c.items.length, c.items.slice(0, 4).map((x) => x.join('=')).join(' | '));
console.log(Object.keys(events).length, 'bonos diarios;', Object.keys(cities).length, 'ciudades');
