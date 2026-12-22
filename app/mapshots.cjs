'use strict';
// Скриншоты карт для окна «Настройка цветокора»: PNG из файлов установленной CS2. В саму программу они не входят.
const fs = require('node:fs'),
  path = require('node:path');
const { gamePak, vpkRead, vpkList } = require('./skytex.cjs');
const DIR = 'panorama/images/map_icons/screenshots/720p/';
const RE = /^((?:de|cs|ar)_[a-z0-9_]+?)(?:_(\d))?_png\.vtex_c$/;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
let cache = { pak: '', time: 0, maps: [] };
function group(names) {
  const maps = new Map();
  for (const name of names) {
    const m = RE.exec(name.startsWith(DIR) ? name.slice(DIR.length) : '');
    if (m) maps.set(m[1], [...(maps.get(m[1]) || []), { n: m[2] ? +m[2] : 0, name }]);
  }
  return [...maps]
    .map(([id, list]) => ({ id, files: list.sort((a, b) => a.n - b.n).map((x) => x.name) }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
function create({ game, dir }) {
  const pak = gamePak(game);
  const maps = () => {
    if (!pak) return [];
    const time = fs.statSync(pak).mtimeMs;
    if (cache.pak !== pak || cache.time !== time) cache = { pak, time, maps: group(vpkList(pak, DIR)) };
    return cache.maps;
  };
  return {
    list: () => maps().map((m) => ({ id: m.id, count: m.files.length })),
    file(id, i) {
      const m = maps().find((x) => x.id === id);
      if (!m) throw Error('Нет скриншотов карты ' + id);
      const name = m.files[((i % m.files.length) + m.files.length) % m.files.length],
        out = path.join(dir, path.posix.basename(name).replace(/_png\.vtex_c$/, '.png'));
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= cache.time) return out;
      const data = vpkRead(pak, name),
        at = data ? data.indexOf(PNG) : -1;
      if (at < 0) throw Error('Скриншот карты ' + id + ' не читается');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(out + '.part', data.subarray(at));
      fs.renameSync(out + '.part', out);
      return out;
    },
  };
}
module.exports = { create, group };
