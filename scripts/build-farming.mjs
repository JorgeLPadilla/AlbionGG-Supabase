// Genera src/data/farming.json con las semillas y animales de las islas a partir
// de los datos oficiales del juego (ao-data/ao-bin-dumps).
//   node scripts/build-farming.mjs --source <carpeta con items.json y formatted_items.json>
import fs from 'node:fs';
import path from 'node:path';

const argi = process.argv.indexOf('--source');
if (argi < 0) {
  console.error('Uso: node scripts/build-farming.mjs --source <carpeta de ao-bin-dumps>');
  process.exit(1);
}
const dir = process.argv[argi + 1];
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

const names = new Map();
for (const f of read('formatted_items.json')) {
  if (f.UniqueName && f.LocalizedNames) names.set(f.UniqueName, f.LocalizedNames['ES-ES'] ?? f.LocalizedNames['EN-US']);
}
const name = (id) => names.get(id) ?? id;

const farmables = read('items.json').items.farmableitem;
const byId = new Map(farmables.map((f) => [f['@uniquename'], f]));
const num = (v, d = 0) => (v == null ? d : Number(v));
const HOURS = (s) => Math.round(num(s) / 60); // segundos -> minutos

// Lo que producen los animales adultos (huevos y leche), por especie.
const PRODUCT_ITEM = { chicken: 'T3_EGG', goose: 'T5_EGG', goat: 'T4_MILK', sheep: 'T6_MILK', cow: 'T8_MILK' };

const crops = [];
const animals = [];
for (const f of farmables) {
  const id = f['@uniquename'];
  const sub = f['@shopsubcategory1'];
  const tier = num(f['@tier']);
  const focus = {
    cost: num(f['@activefarmfocuscost']),
    maxCycles: num(f['@activefarmmaxcycles'], 1),
    cycleMins: HOURS(f['@activefarmcyclelengthseconds'] ?? 79200),
    bonusPct: Math.round(num(f['@activefarmbonus']) * 1000) / 10,
  };

  if (f['@kind'] === 'plant' && f.harvest) {
    const product = id.replace('_FARM_', '_').replace(/_SEED$/, '');
    crops.push({
      id,
      product,
      name: name(product),
      seedName: name(id),
      tier,
      parcel: sub === 'herbgarden' ? 'GARDEN' : 'FARM',
      growMins: HOURS(f.harvest['@growtime']),
      seedChancePct: Math.round(num(f.harvest.seed?.['@chance']) * 1000) / 10,
      focus,
    });
  }

  // Crías: crecen hasta adultas (fase de crianza).
  if (f['@kind'] === 'animal' && f.grownitem && f['@shopsubcategory2'] === 'babys') {
    const grownId = f.grownitem['@uniquename'];
    const grown = byId.get(grownId);
    const species = f['@shopsubcategory3'];
    const productTime = grown?.products?.product?.['@productiontime'];
    animals.push({
      id,
      grownId,
      name: name(grownId),
      babyName: name(id),
      tier,
      species,
      parcel: sub === 'kennel' ? 'CAGE' : 'PASTURE',
      growMins: HOURS(f.grownitem['@growtime']),
      offspringChancePct: Math.round(num(f.grownitem.offspring?.['@chance']) * 1000) / 10,
      // Adultos que dan producto (huevos o leche) cada ciclo.
      product: productTime && PRODUCT_ITEM[species] ? PRODUCT_ITEM[species] : null,
      productName: productTime && PRODUCT_ITEM[species] ? name(PRODUCT_ITEM[species]) : null,
      productMins: productTime ? HOURS(productTime) : null,
      focus,
    });
  }
}

crops.sort((a, b) => a.parcel.localeCompare(b.parcel) || a.tier - b.tier);
animals.sort((a, b) => a.parcel.localeCompare(b.parcel) || a.tier - b.tier || a.name.localeCompare(b.name));
const out = path.resolve('src/data/farming.json');
fs.writeFileSync(out, JSON.stringify({ crops, animals }, null, 1));
console.log(`farming.json: ${crops.length} cultivos, ${animals.length} animales`);
