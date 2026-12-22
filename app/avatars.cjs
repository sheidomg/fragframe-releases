'use strict';
// Аватарки игроков демки: открытая страница профиля Steam (?xml=1), ключ API не нужен. В Steam уходит только SteamID64 из демки.
// Картинки хранятся на диске неделю и отдаются в окно как data:-URL (CSP окна не открываем).
const fs = require('node:fs'),
  path = require('node:path');
const WEEK = 7 * 864e5,
  isSteamId = (x) => /^\d{17}$/.test(x) && BigInt(x) > 76561197960265728n && BigInt(x) <= 76561202255233023n,
  URL_RE = /^https:\/\/avatars\.(?:[a-z]+\.)?steamstatic\.com\/[a-f0-9]{40}(?:_medium|_full)?\.jpg$/;
function parseProfile(xml) {
  const m = /<avatarMedium>\s*<!\[CDATA\[([^\]]+)\]\]>/.exec(String(xml));
  return m && URL_RE.test(m[1]) ? m[1] : '';
}
const jpeg = (b) => b.length > 100 && b.length < 300000 && b[0] === 0xff && b[1] === 0xd8;
function create({ dir, fetch: get = globalThis.fetch, now = Date.now }) {
  const busy = new Map(),
    retry = new Map();
  const file = (id) => path.join(dir, id + '.jpg');
  const read = (id) => {
    try {
      const b = fs.readFileSync(file(id));
      return jpeg(b) ? { b, age: now() - fs.statSync(file(id)).mtimeMs } : null;
    } catch {
      return null;
    }
  };
  const url = (b) => 'data:image/jpeg;base64,' + b.toString('base64');
  async function load(id) {
    const c = read(id);
    if (c && c.age < WEEK) return url(c.b);
    if (retry.get(id) > now()) return c ? url(c.b) : '';
    retry.delete(id);
    try {
      const r = await get('https://steamcommunity.com/profiles/' + id + '/?xml=1', {
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw Error('Steam ' + r.status);
      const u = parseProfile(await r.text());
      if (!u) throw Error('нет аватара');
      const i = await get(u, { redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!i.ok) throw Error('Steam ' + i.status);
      const b = Buffer.from(await i.arrayBuffer());
      if (!jpeg(b)) throw Error('не JPEG');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file(id) + '.part', b);
      fs.renameSync(file(id) + '.part', file(id));
      return url(b);
    } catch {
      retry.set(id, now() + 300000);
      return c ? url(c.b) : '';
    }
  }
  const one = (id) => {
    if (!busy.has(id))
      busy.set(
        id,
        load(id).finally(() => busy.delete(id)),
      );
    return busy.get(id);
  };
  // не больше 3 запросов одновременно; нет сети или профиля — просто нет картинки (нейтральная заглушка)
  return {
    async list(ids) {
      const q = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(isSteamId).slice(0, 64),
        out = {};
      await Promise.all(
        [0, 1, 2].map(async () => {
          for (let id; (id = q.shift()); ) {
            const u = await one(id);
            if (u) out[id] = u;
          }
        }),
      );
      return out;
    },
  };
}
// Игроков, которых владелец Steam замьютил, CS2 показывает без аватарки. Список мутов только читаем, он не меняется.
// Возвращает аватарки таких игроков из кеша FragFrame: хук подставляет их при записи.
let cache = '';
const use = (dir) => (cache = dir);
function muted({ dir = cache, steam = require('./steam.cjs').root(), limit = 64 } = {}) {
  if (!dir) return [];
  const ids = new Set();
  let users = [];
  try {
    users = fs.readdirSync(path.join(steam, 'userdata'));
  } catch {}
  for (const user of users)
    try {
      const text = fs.readFileSync(path.join(steam, 'userdata', user, '730', 'remote', 'voice_ban.dt'), 'utf8');
      for (const m of text.matchAll(/steamid\s*=\s*(\d{17})\b/g)) ids.add(m[1]);
    } catch {}
  return [...ids]
    .map((id) => ({ id, file: path.join(dir, id + '.jpg') }))
    .filter((x) => isSteamId(x.id) && fs.existsSync(x.file))
    .slice(0, limit);
}
module.exports = { create, parseProfile, use, muted };
