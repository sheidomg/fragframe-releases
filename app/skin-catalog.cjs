'use strict';
const fs = require('node:fs');
const { gamePak, vpkRead, vpkList, vtexInfo } = require('./skytex.cjs');
const { lz4Decode } = require('./kv3.cjs');
const root = 'panorama/images/econ/';

// Valve splits items and paint kits across many blocks in items_game.txt.
function sections(text) {
  const result = { items: {}, prefabs: {}, paint_kits: {}, paint_kits_rarity: {} };
  for (const [, section, body] of text.matchAll(/^\t"(items|prefabs|paint_kits|paint_kits_rarity)"\s*\{([\s\S]*?)^\t\}/gm)) {
    if (section === 'paint_kits_rarity') {
      for (const [, key, value] of body.matchAll(/"([^"]+)"\s+"([^"]+)"/g))
        result[section][key.toLowerCase()] = value;
      continue;
    }
    for (const [, key, block] of body.matchAll(/^\t\t"([^"]+)"\s*\{([\s\S]*?)^\t\t\}/gm)) {
      const row = Object.create(null);
      for (const [, field, value] of block.matchAll(/^\t\t\t"([^"]+)"[ \t]+"([^"]*)"/gm)) row[field] = value;
      result[section][key] = row;
    }
  }
  return result;
}

function readCatalog(pak, language) {
  const files = new Map();
  const names = vpkList(pak, root, files);
  const data = sections(vpkRead(pak, 'scripts/items/items_game.txt').toString());
  const tokens = new Map();
  const locale = language === 'en' ? 'english' : 'russian';
  const translation = vpkRead(pak, 'resource/csgo_' + locale + '.txt').toString();
  for (const [, name, value] of translation.matchAll(/^[ \t]*"([^"\r\n]+)"\s+"((?:\\.|[^"\\])*)"/gm))
    tokens.set(name.toLowerCase(), value.replace(/\\"/g, '"'));
  const label = (key, fallback) => tokens.get(key?.replace(/^#/, '').toLowerCase()) || fallback;
  const kits = new Map();
  for (const [id, kit] of Object.entries(data.paint_kits)) {
    if (!kit.name || !Number.isInteger(+id)) continue;
    const name = kit.name.toLowerCase();
    kits.set(name, { paint: +id, title: label(kit.description_tag, kit.name),
      min: Number(kit.wear_remap_min || 0), max: Number(kit.wear_remap_max || 1),
      rarity: data.paint_kits_rarity[name] || 'common' });
  }
  const models = [];
  for (const [id, item] of Object.entries(data.items)) {
    if (!item.name || !Number.isInteger(+id)) continue;
    const prefab = data.prefabs[item.prefab];
    const key = item.name.toLowerCase();
    let kind;
    if (item.prefab === 'hands_paintable') kind = 'gloves';
    else if (item.prefab === 'melee_unusual') kind = 'knife';
    else if (key.startsWith('weapon_') && +id < 100) kind = 'gun';
    else if (/^customplayer_(ctm|tm)_/.test(key) && item.model_player) kind = 'agent';
    else continue;
    const inventory = item.image_inventory || prefab?.image_inventory || 'econ/weapons/base_weapons/' + key;
    const image = 'panorama/images/' + inventory.toLowerCase() + '_png.vtex_c';
    const model = { id: +id, key, kind, title: label(item.item_name || prefab?.item_name, key.replace(/^weapon_/, '')),
      image: files.has(image) ? image : '', finishes: [] };
    if (kind === 'agent') {
      model.side = key.startsWith('customplayer_ctm_') ? 'ct' : 't';
      model.path = item.model_player;
    }
    models.push(model);
  }
  const byKey = new Map(models.map(m => [m.key, m]));
  const prefix = root + 'default_generated/';
  for (const image of names) {
    if (!image.startsWith(prefix) || !image.endsWith('_light_png.vtex_c')) continue;
    const stem = image.slice(prefix.length, -'_light_png.vtex_c'.length);
    for (let split = stem.lastIndexOf('_'); split > 0; split = stem.lastIndexOf('_', split - 1)) {
      const model = byKey.get(stem.slice(0, split));
      const kit = kits.get(stem.slice(split + 1));
      if (!model || !kit) continue;
      model.finishes.push({ ...kit, image });
      break;
    }
  }
  const result = models.filter(m => m.kind === 'agent' || m.finishes.length);
  for (const m of result) {
    m.finishes.sort((a,b) => a.title.localeCompare(b.title, language) || a.paint - b.paint);
    if (!m.image) m.image = m.finishes[0]?.image || '';
  }
  if (!result.some(m => m.kind === 'knife') || !result.some(m => m.kind === 'gun'))
    throw Error('Не удалось прочитать каталог предметов CS2');
  return { models: result.sort((a,b) => a.title.localeCompare(b.title, language)), files, pak };
}

let cached;
function catalog(game, language) {
  const pak = gamePak(game);
  if (!pak) throw Error('Укажи путь к установленной CS2 в настройках');
  const stamp = fs.statSync(pak).mtimeMs;
  const locale = language === 'en' ? 'en' : 'ru';
  if (!cached || cached.pak !== pak || cached.stamp !== stamp || cached.locale !== locale)
    cached = { ...readCatalog(pak, locale), stamp, locale };
  return cached;
}

function picture({ files, pak }, name) {
  const entry = files.get(name);
  if (!entry || !name.endsWith('_png.vtex_c') || entry.size > 16 * 1024 * 1024) return null;
  let buf;
  if (entry.preload || entry.archive === 0x7fff) buf = vpkRead(pak, name);
  else {
    const file = pak.replace(/_dir\.vpk$/, '_' + String(entry.archive).padStart(3, '0') + '.vpk');
    const fd = fs.openSync(file, 'r');
    try {
      buf = Buffer.alloc(entry.size);
      if (fs.readSync(fd, buf, 0, buf.length, entry.offset) !== buf.length) return null;
    } finally { fs.closeSync(fd); }
  }
  const info = vtexInfo(buf);
  if (![4,28].includes(info.fmt) || info.w > 2048 || info.h > 2048) return null;
  const level = Math.min(info.mips - 1, 1);
  const width = info.w >> level, height = info.h >> level;
  const size = width * height * 4;
  const sizes = info.compressed?.sizes || Array.from({ length: info.mips }, (_, i) => (info.w >> i) * (info.h >> i) * 4);
  const offset = sizes.slice(level + 1).reduce((a,b) => a + b, 0);
  const chunk = info.tail.subarray(offset, offset + sizes[level]);
  const pixels = chunk.length === size ? chunk : lz4Decode(chunk, size);
  if (info.fmt === 28) {
    for (let i = 0; i < pixels.length; i += 4) {
      const blue = pixels[i];
      pixels[i] = pixels[i+2];
      pixels[i+2] = blue;
    }
  }
  return { width, height, pixels: new Uint8Array(pixels) };
}
module.exports = { catalog, picture };
