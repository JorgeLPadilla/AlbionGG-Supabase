// Nombres en español de todos los ítems del juego, para los tooltips del killboard.
// Uso: node scripts/build-item-names.mjs <carpeta con formatted_items.json de ao-bin-dumps>
import fs from 'node:fs';
import path from 'node:path';

const items = JSON.parse(fs.readFileSync(path.join(process.argv[2], 'formatted_items.json'), 'utf8'));
const names = {};
for (const it of items) {
  const id = it.UniqueName;
  const name = it.LocalizedNames?.['ES-ES'] || it.LocalizedNames?.['EN-US'];
  if (!id || !name) continue;
  // Las versiones encantadas (@1…@4) se llaman igual que la base, y algunas monturas solo existen encantadas.
  const base = id.split('@')[0];
  if (base === id || !names[base]) names[base] = name;
}
fs.writeFileSync('public/item-names.json', JSON.stringify(names));
console.log('ítems', Object.keys(names).length);
