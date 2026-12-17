// Importa el catálogo oficial de Albion Online (ítems, hechizos y qué hechizos
// lleva cada ítem) desde github.com/ao-data/ao-bin-dumps.
//
// Uso:
//   npm run import                      → sube el catálogo a Supabase (necesita .env)
//   npm run import -- --sql salida.sql  → solo genera un archivo SQL con los INSERT
//   npm run import -- --refresh         → vuelve a descargar los datos (tras un parche)
//   npm run import -- --source <dir>    → usa archivos ya descargados en <dir>
//
// Variables de entorno (en .env) para subir a Supabase:
//   VITE_SUPABASE_URL     URL del proyecto
//   SUPABASE_SECRET_KEY   llave secreta (service_role o sb_secret_…). Nunca la pongas en el frontend.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master';
// [archivo en el repositorio, nombre local]
const FILES = [
  ['items.json', 'items.json'],
  ['spells.json', 'spells.json'],
  ['formatted/items.json', 'formatted_items.json'],
  ['localization.json', 'localization.json'],
];

// shopcategory que se acepta en cada ranura
const SLOT_CATEGORY = {
  mainhand: 'weapons',
  offhand: 'offhands',
  head: 'head',
  armor: 'armors',
  shoes: 'shoes',
  cape: 'capes',
  bag: 'bags',
  mount: 'mounts',
  food: 'consumables',
  potion: 'consumables',
};
const WEAPON_KEYS = { 1: 'Q', 2: 'W', 3: 'E' };
const ARMOR_ACTIVE_KEY = { armor: 'R', head: 'D', shoes: 'F' };
// Solo estas ranuras tienen hechizos que se eligen; capa, bolsa y montura no.
const SPELL_SLOTS = new Set(['mainhand', 'head', 'armor', 'shoes']);

// ---------------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
const sourceDir = args.source ? path.resolve(args.source) : path.join(ROOT, '.cache', 'aodata');

await ensureFiles(sourceDir, Boolean(args.refresh) && !args.source);
const catalog = buildCatalog(sourceDir);

console.log(
  `Catálogo: ${catalog.items.length} ítems, ${catalog.spells.length} hechizos, ` +
    `${catalog.itemSpells.length} relaciones ítem-hechizo.`,
);

if (args.sql) {
  writeSql(path.resolve(args.sql), catalog);
} else {
  await uploadToSupabase(catalog);
}

// ---------------------------------------------------------------------------

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = list[i + 1];
    if (next && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

async function ensureFiles(dir, refresh) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [remote, name] of FILES) {
    const local = path.join(dir, name);
    if (!refresh && fs.existsSync(local) && fs.statSync(local).size > 0) continue;
    if (args.source) throw new Error(`Falta ${local} en --source`);
    process.stdout.write(`Descargando ${remote}… `);
    const res = await fetch(`${RAW}/${remote}`);
    if (!res.ok) throw new Error(`No se pudo descargar ${remote}: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(local, buf);
    console.log(`${(buf.length / 1024 / 1024).toFixed(1)} MB`);
  }
}

function readJson(dir, name) {
  return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
}

function asArray(v) {
  return v == null ? [] : Array.isArray(v) ? v : [v];
}

function buildCatalog(dir) {
  const raw = readJson(dir, 'items.json').items;
  const rawSpells = readJson(dir, 'spells.json').spells;
  const formatted = readJson(dir, 'formatted_items.json');

  // Nombres de ítems y niveles de encantamiento que existen
  const itemNames = new Map();
  const maxEnchant = new Map();
  for (const f of formatted) {
    const [id, ench] = f.UniqueName.split('@');
    if (ench) {
      maxEnchant.set(id, Math.max(maxEnchant.get(id) ?? 0, Number(ench)));
    } else if (f.LocalizedNames) {
      itemNames.set(id, { es: f.LocalizedNames['ES-ES'] ?? null, en: f.LocalizedNames['EN-US'] ?? null });
    }
  }

  // Todos los ítems con lista de hechizos (para resolver las referencias)
  const allRaw = [
    ...asArray(raw.weapon),
    ...asArray(raw.equipmentitem),
    ...asArray(raw.mount),
    ...asArray(raw.consumableitem),
    ...asArray(raw.transformationweapon),
  ];
  const byId = new Map(allRaw.map((it) => [it['@uniquename'], it]));

  const spellIndex = new Map();
  for (const s of asArray(rawSpells.passivespell)) spellIndex.set(s['@uniquename'], { raw: s, passive: true });
  for (const group of ['activespell', 'togglespell']) {
    for (const s of asArray(rawSpells[group])) spellIndex.set(s['@uniquename'], { raw: s, passive: false });
  }

  function craftSpells(id, depth = 0) {
    const it = byId.get(id);
    const list = it?.craftingspelllist;
    if (!list || depth > 5) return [];
    if (list['@reference']) return craftSpells(list['@reference'], depth + 1);
    return asArray(list.craftspell);
  }

  // Ítems del catálogo
  const items = [];
  for (const it of [...asArray(raw.weapon), ...asArray(raw.equipmentitem), ...asArray(raw.mount), ...asArray(raw.consumableitem)]) {
    const id = it['@uniquename'];
    const slot = it['@slottype'];
    const tierMatch = /^T(\d)_/.exec(id);
    if (!tierMatch || SLOT_CATEGORY[slot] !== it['@shopcategory']) continue;
    if (slot === 'food' && it['@shopsubcategory1'] !== 'food') continue;
    if (slot === 'potion' && it['@shopsubcategory1'] !== 'potions') continue;
    // Capas decorativas y estandartes (categoría "other"): son apariencias, no tienen imagen
    if (slot === 'cape' && it['@shopsubcategory1'] === 'other') continue;

    // Sin nombre traducido = ítem de depuración, prototipo o no publicado
    const names = itemNames.get(id);
    if (!names?.es) continue;
    items.push({
      id,
      base_id: id.slice(tierMatch[0].length),
      tier: Number(tierMatch[1]),
      slot,
      category: it['@shopsubcategory1'] ?? null,
      subcategory: it['@shopsubcategory2'] ?? null,
      two_handed: it['@twohanded'] === 'true',
      max_enchantment: Math.min(maxEnchant.get(id) ?? 0, 4),
      item_power: it['@itempower'] ? Number(it['@itempower']) : null,
      name_es: names.es,
      name_en: names.en,
    });
  }

  // Hechizos por base_id: se toma la lista del tier más alto que tenga
  const bestByBase = new Map();
  for (const it of items) {
    const prev = bestByBase.get(it.base_id);
    if (!prev || it.tier > prev.tier) bestByBase.set(it.base_id, it);
  }

  const itemSpells = [];
  const usedSpells = new Set();
  for (const [baseId, it] of bestByBase) {
    if (!SPELL_SLOTS.has(it.slot)) continue;
    let order = 0;
    const seen = new Set();
    for (const cs of craftSpells(it.id)) {
      const spellId = cs['@uniquename'];
      const info = spellIndex.get(spellId);
      if (!info) continue;
      const key = spellKey(it.slot, cs['@slots'], info.passive);
      if (!key || seen.has(`${key}|${spellId}`)) continue;
      seen.add(`${key}|${spellId}`);
      itemSpells.push({ base_id: baseId, spell_key: key, spell_id: spellId, sort_order: order++ });
      usedSpells.add(spellId);
    }
  }

  // Nombres de los hechizos usados. Se prueban, en orden: su @namelocatag,
  // @SPELLS_<ID> y luego el ID sin sufijos (PASSIVE_ENERGYCHANCE_BOW →
  // @SPELLS_PASSIVE_ENERGYCHANCE), que es como el juego comparte textos.
  const candidates = new Map();
  const wantedTags = new Set();
  for (const id of usedSpells) {
    const list = [];
    const own = spellIndex.get(id).raw['@namelocatag'];
    if (own) list.push(own);
    const parts = id.split('_');
    for (let n = parts.length; n >= 1; n--) list.push(`@SPELLS_${parts.slice(0, n).join('_')}`);
    candidates.set(id, list);
    list.forEach((t) => wantedTags.add(t));
  }
  const texts = new Map();
  const loc = readJson(dir, 'localization.json');
  for (const tu of asArray(loc.tmx.body.tu)) {
    if (!wantedTags.has(tu['@tuid'])) continue;
    const segs = Object.fromEntries(asArray(tu.tuv).map((v) => [v['@xml:lang'], v.seg]));
    texts.set(tu['@tuid'], { es: segs['ES-ES'] ?? null, en: segs['EN-US'] ?? null });
  }

  const spells = [...usedSpells].sort().map((id) => {
    const tag = candidates.get(id).find((t) => texts.get(t)?.es);
    return {
      id,
      is_passive: spellIndex.get(id).passive,
      name_es: tag ? texts.get(tag).es : null,
      name_en: tag ? texts.get(tag).en : null,
    };
  });

  items.sort((a, b) => a.id.localeCompare(b.id));
  return { items, spells, itemSpells };
}

function spellKey(slot, slots, passive) {
  if (passive) return slots === '2' ? 'P2' : 'P';
  if (slot === 'mainhand') return WEAPON_KEYS[slots] ?? null;
  return ARMOR_ACTIVE_KEY[slot] ?? null;
}

// ---------------------------------------------------------------------------
// Salida: archivo SQL

function sqlValue(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

function insertSql(table, rows, conflict) {
  if (rows.length === 0) return '';
  const cols = Object.keys(rows[0]);
  const updates = cols.filter((c) => !conflict.includes(c)).map((c) => `${c} = excluded.${c}`);
  const chunks = [];
  for (let i = 0; i < rows.length; i += 500) {
    const values = rows.slice(i, i + 500).map((r) => `(${cols.map((c) => sqlValue(r[c])).join(', ')})`);
    chunks.push(
      `insert into public.${table} (${cols.join(', ')}) values\n${values.join(',\n')}\n` +
        `on conflict (${conflict.join(', ')}) do ${updates.length ? `update set ${updates.join(', ')}` : 'nothing'};\n`,
    );
  }
  return chunks.join('\n');
}

function writeSql(file, { items, spells, itemSpells }) {
  const sql = [
    '-- Catálogo generado por scripts/import-catalog.mjs desde ao-data/ao-bin-dumps',
    'begin;',
    insertSql('spells', spells, ['id']),
    insertSql('items', items, ['id']),
    'delete from public.item_spells;',
    insertSql('item_spells', itemSpells, ['base_id', 'spell_key', 'spell_id']),
    'commit;',
    '',
  ].join('\n');
  fs.writeFileSync(file, sql);
  console.log(`SQL escrito en ${file} (${(sql.length / 1024 / 1024).toFixed(1)} MB).`);
}

// ---------------------------------------------------------------------------
// Salida: Supabase

async function uploadToSupabase({ items, spells, itemSpells }) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error('Faltan VITE_SUPABASE_URL o SUPABASE_SECRET_KEY en .env (o usa --sql archivo.sql).');
  }
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, key, { auth: { persistSession: false } });

  async function upsert(table, rows, onConflict) {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
    console.log(`  ${table}: ${rows.length} filas`);
  }

  console.log('Subiendo a Supabase…');
  await upsert('spells', spells, 'id');
  await upsert('items', items, 'id');
  const { error } = await db.from('item_spells').delete().neq('base_id', '');
  if (error) throw new Error(`item_spells (borrado): ${error.message}`);
  await upsert('item_spells', itemSpells, 'base_id,spell_key,spell_id');

  // Ítems que ya no están en el catálogo (por ejemplo, capas decorativas de importaciones
  // anteriores). Los que use alguna build se conservan para no romperla.
  const keep = new Set(items.map((i) => i.id));
  const stale = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db.from('items').select('id').range(from, from + 999);
    if (e) throw new Error(`items (lectura): ${e.message}`);
    stale.push(...data.map((r) => r.id).filter((id) => !keep.has(id)));
    if (data.length < 1000) break;
  }
  let removed = 0;
  for (const id of stale) {
    const { error: e } = await db.from('items').delete().eq('id', id);
    if (e) console.warn(`  ${id}: se conserva porque lo usa una build`);
    else removed++;
  }
  console.log(`  items retirados: ${removed}`);
  console.log('Listo.');
}
