// Запись на карте из Мастерской Steam: в копии демки меняется имя карты, а файл карты подключает хук (FRAGFRAME_ADDON).
const fs = require('fs'),
  path = require('path'),
  D = require('./demofile.cjs'),
  { vpkList, vpkRead } = require('./skytex.cjs');
const NET_SPAWN_GROUP = 8,
  SVC_SERVER_INFO = 40,
  SVC_CLEAR_TABLES = 51;

// Меняет строковое поле, если в нём имя старой карты
function rename(buf, n, from, to) {
  const list = D.fields(buf);
  const f = list.find((x) => x[0] === n && x[1] === 2);
  if (!f || f[2].toString('utf8') !== from) return null;
  return Buffer.concat([buf.subarray(0, f[3]), D.bytesField(n, Buffer.from(to)), buf.subarray(f[4])]);
}
const FIELD = { [NET_SPAWN_GROUP]: 1, [SVC_SERVER_INFO]: 15, [SVC_CLEAR_TABLES]: 1 };
function renamePacket(body, from, to) {
  const f = D.fields(body).find((x) => x[0] === 3 && x[1] === 2);
  if (!f) return null;
  const w = new D.BitWriter();
  let changed = 0;
  for (const m of D.messages(f[2])) {
    let data = m.data;
    if (FIELD[m.type]) {
      const next = rename(data, FIELD[m.type], from, to);
      if (next) {
        data = next;
        changed++;
      }
    }
    w.message(m.type, data);
  }
  return changed ? Buffer.concat([body.subarray(0, f[3]), D.bytesField(3, w.end()), body.subarray(f[4])]) : null;
}
// Копия демки, которая откроется на другой карте. Меняются только первые команды, остальное копируется как есть
async function remapDemo(src, dst, to, signal) {
  const patches = [];
  let from = '',
    server = false,
    world = false;
  for (const c of D.commands(src)) {
    if (c.tick > 64 && c.tick < 0xfffffff0) break;
    let body = null;
    if (c.cmd === D.CMD.fileHeader) {
      const b = c.body;
      from = D.field(D.fields(b), 5)?.toString('utf8') || '';
      if (!from) throw Error('В демке не указана карта');
      body = rename(b, 5, from, to);
    } else if (c.cmd === D.CMD.signon || c.cmd === D.CMD.packet) body = renamePacket(c.body, from, to);
    if (!body) continue;
    if (c.cmd === D.CMD.signon) server = true;
    if (c.cmd === D.CMD.packet) world = true;
    patches.push({
      start: c.start,
      end: c.end,
      data: Buffer.concat([D.writeVarint(c.cmd), D.writeVarint(c.tick), D.writeVarint(body.length), body]),
    });
  }
  if (from !== to && (!server || !world)) throw Error('Не удалось поменять карту в этой демке');
  const input = await fs.promises.open(src, 'r'),
    output = await fs.promises.open(dst, 'w');
  try {
    const size = (await input.stat()).size,
      buf = Buffer.allocUnsafe(8 << 20);
    const copy = async (at, end) => {
      while (at < end) {
        signal?.throwIfAborted();
        const { bytesRead } = await input.read(buf, 0, Math.min(buf.length, end - at), at);
        if (!bytesRead) throw Error('Демка обрывается');
        await output.write(buf, 0, bytesRead);
        at += bytesRead;
      }
    };
    let at = 16,
      shift = 0;
    const head = Buffer.alloc(16);
    await input.read(head, 0, 16, 0);
    for (const p of patches) shift += p.data.length - (p.end - p.start);
    // смещения сводки и групп частиц в конце файла
    for (const o of [8, 12]) {
      const v = head.readUInt32LE(o);
      if (v) head.writeUInt32LE((v + shift) >>> 0, o);
    }
    await output.write(head);
    for (const p of patches) {
      await copy(at, p.start);
      await output.write(p.data);
      at = p.end;
    }
    await copy(at, size);
  } finally {
    await input.close();
    await output.close();
  }
  return { from, to };
}

const ID_RE = /^\d{1,20}$/,
  MAP_RE = /^[a-z0-9_.-]{1,64}$/i;
const EMPTY = 1e6; // меньше мегабайта карта не весит: автор выложил пустую заготовку
const names = (vpk, prefix) => vpkList(vpk, prefix).map((x) => x.name || x);
// …/steamapps/common/Counter-Strike Global Offensive/game/bin/win64/cs2.exe
const csgoDir = (game) => path.join(path.dirname(game), '..', '..', 'csgo');
const workshopDir = (game) => path.join(csgoDir(game), '..', '..', '..', '..', 'workshop', 'content', '730');

function pack(dir) {
  const files = fs.readdirSync(dir).filter((f) => /\.vpk$/i.test(f));
  const main = files.find((f) => /_dir\.vpk$/i.test(f)) || files.find((f) => !/_\d{3}\.vpk$/i.test(f));
  return main ? { main: path.join(dir, main), files: files.map((f) => path.join(dir, f)) } : null;
}
// Карты, на которые человек подписан и которые Steam уже скачал
function list(game) {
  const root = workshopDir(game);
  let ids = [];
  try {
    ids = fs.readdirSync(root).filter((x) => ID_RE.test(x));
  } catch {
    return [];
  }
  const out = [];
  for (const id of ids) {
    try {
      const dir = path.join(root, id),
        p = pack(dir);
      if (!p) continue;
      const maps = names(p.main, 'maps/')
        .map((n) => /^maps\/([^/]+)\.vpk$/i.exec(n)?.[1])
        .filter((n) => n && MAP_RE.test(n) && !/_vanity$|^skybox_|_skybox$|^prefab/i.test(n));
      if (!maps.length) continue;
      const size = p.files.reduce((n, f) => n + fs.statSync(f).size, 0);
      let title = '';
      try {
        title = /"title"\s+"([^"]*)"/.exec(fs.readFileSync(path.join(dir, 'publish_data.txt'), 'utf8'))?.[1] || '';
      } catch {}
      for (const map of maps)
        out.push({ key: id + '/' + map, map, title: maps.length > 1 ? (title || id) + ' · ' + map : title || map, size, empty: size < EMPTY });
    } catch {}
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}
function valid(key) {
  const [id, map, ...rest] = String(key).split('/');
  return !rest.length && ID_RE.test(id) && MAP_RE.test(map || '') && !map.includes('..');
}
// Выбор хранится вместе с картой демки: переделка Dust 2 не должна попасть в запись Mirage
function parse(setting) {
  const at = String(setting).indexOf(':');
  const from = String(setting).slice(0, at),
    key = String(setting).slice(at + 1);
  return at > 0 && MAP_RE.test(from) && valid(key) ? { from, key } : null;
}
function forDemo(setting, map) {
  const x = setting ? parse(setting) : null;
  return x && x.from === map ? x.key : '';
}
async function link(from, to) {
  await fs.promises.rm(to, { force: true });
  try {
    await fs.promises.link(from, to); // то же место на диске, копия не нужна
  } catch {
    await fs.promises.copyFile(from, to);
  }
}
// Движок сам подключает pak01_dir.vpk из каждой своей папки, поэтому файлы карты получают это имя
async function mount(p, dir) {
  await fs.promises.mkdir(dir, { recursive: true });
  for (const f of p.files) {
    const part = /_(\d{3})\.vpk$/i.exec(f);
    if (f === p.main) await link(f, path.join(dir, 'pak01_dir.vpk'));
    else if (part) await link(f, path.join(dir, 'pak01_' + part[1] + '.vpk'));
  }
}
// Радар: у переделок карт он обычно не свой, берём от карты из демки
async function radar(csgo, p, dir, from, to) {
  const pak = path.join(csgo, 'pak01_dir.vpk');
  const own = new Set(names(p.main, 'panorama/images/overheadmaps/').concat(names(p.main, 'resource/overviews/')));
  if (from === to || own.has('panorama/images/overheadmaps/' + to + '_radar_psd.vtex_c')) return;
  for (const [folder, tail] of [
    ['panorama/images/overheadmaps/', '_radar_psd.vtex_c'],
    ['resource/overviews/', '.txt'],
  ]) {
    const data = vpkRead(pak, folder + from + tail);
    if (!data) continue;
    const file = path.join(dir, folder + to + tail);
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, data);
  }
}
// Готовит папку для записи. Возвращает копию демки и значение FRAGFRAME_ADDON для хука
async function prepare({ demo, game, key }, dir, signal) {
  if (!valid(key)) throw Error('Карта из Мастерской: неверное имя');
  const [id, map] = key.split('/');
  const p = fs.existsSync(path.join(workshopDir(game), id)) && pack(path.join(workshopDir(game), id));
  if (!p || !names(p.main, 'maps/').includes('maps/' + map + '.vpk'))
    throw Error('Карта из Мастерской не найдена: подпишись на неё в Steam и дождись загрузки');
  if (p.files.reduce((n, f) => n + fs.statSync(f).size, 0) < EMPTY)
    throw Error('Карта «' + map + '» в Мастерской пустая: автор выложил её без самой карты. Выбери другую');
  await clean(dir);
  await fs.promises.mkdir(dir, { recursive: true });
  const copy = path.join(dir, 'demo.dem'),
    // На другом диске ссылка на файлы карты невозможна, они копируются
    far = (await fs.promises.stat(dir)).dev !== (await fs.promises.stat(p.main)).dev,
    need = (await fs.promises.stat(demo)).size + (far ? p.files.reduce((n, f) => n + fs.statSync(f).size, 0) : 0),
    disk = await fs.promises.statfs(dir).catch(() => null);
  if (disk && need * 1.1 > disk.bavail * disk.bsize)
    throw Error('Для карты из Мастерской нужна копия демки: освободи ' + Math.max(0.1, (need * 1.1) / 2 ** 30).toFixed(1) + ' ГБ на диске');
  try {
    return await fill({ demo, copy, game, p, map }, dir, signal);
  } catch (e) {
    await clean(dir).catch(() => {});
    throw e;
  }
}
async function fill({ demo, copy, game, p, map }, dir, signal) {
  const { from } = await remapDemo(demo, copy, map, signal);
  const folders = [path.join(dir, 'map')];
  await mount(p, folders[0]);
  await radar(csgoDir(game), p, folders[0], from, map);
  // Двери, стёкла и прочие предметы из демки ссылаются на файлы исходной карты
  const base = path.join(csgoDir(game), 'maps', from + '.vpk');
  if (from !== map && fs.existsSync(base)) {
    folders.push(path.join(dir, 'base'));
    await mount({ main: base, files: [base] }, folders[1]);
  }
  return { demo: copy, from, map, addon: folders.join('|') };
}
const clean = (dir) => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
module.exports = { list, valid, parse, forDemo, prepare, clean, remapDemo };
