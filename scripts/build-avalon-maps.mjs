// Limpia el catálogo de mapas de Ávalon copiado del AlbionGG original:
// une duplicados, corrige rutas de imagen y normaliza los íconos.
// Uso: node scripts/build-avalon-maps.mjs <avalonianMaps.json original>
import fs from 'node:fs';

const src = JSON.parse(fs.readFileSync(process.argv[2] || 'src/data/avalonianMaps.json', 'utf8'));
const files = fs.readdirSync('public/img_avalonmap');
const key = (s) => s.toLowerCase().replace(/[\s_]+/g, ' ');
const fixAlt = (a) => (a === 'HIRE' ? 'HIDE' : a);

function findImage(map) {
  const wanted = map.img?.replace(/^img\//, '').replace(/\.png$/i, '.webp');
  if (wanted && files.includes(wanted)) return wanted;
  const k = key(`${map.name} t${map.tier}`);
  return files.find((f) => key(f).startsWith(k)) || files.find((f) => key(f).startsWith(key(map.name))) || null;
}

const byName = new Map();
for (const m of src) {
  const id = `${m.name.toLowerCase()}|${m.tier}`;
  const cur = byName.get(id) || { name: m.name, tier: m.tier, img: null, icons: {} };
  cur.img ||= findImage(m);
  for (const ic of m.icons || []) {
    const a = fixAlt(ic.alt);
    cur.icons[a] = Math.max(cur.icons[a] || 0, ic.badge || 1);
  }
  byName.set(id, cur);
}
const maps = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync('src/data/avalonMaps.json', JSON.stringify(maps));
console.log('mapas', maps.length, 'sin imagen', maps.filter((m) => !m.img).map((m) => m.name));
