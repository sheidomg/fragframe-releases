// Демки прошлых версий CS2. Номер версии лежит в начале файла: 14126 — это CS2 1.41.2.6.
const fs = require('fs'),
  path = require('path'),
  cp = require('child_process'),
  crypto = require('crypto'),
  D = require('./demofile.cjs');
// client.dll открывает демки от 1.41.5.0 («Network version … is incompatible»): весной 2026 сменился формат анимаций.
// Более ранние переводит в новый формат cs2-demo-upgrade (ChetdeJong, GPL-3.0), отдельная программа
const OPENS = 14150,
  UPGRADE_FROM = 13948,
  UPGRADE_TO = 14141;
const EXE = 'cs2-demo-upgrade.exe',
  EXE_SHA256 = '23ecb3f5e79c53d73e0403e261f6aa145811e99bcab1e17a6e6594f0ad7ac33d';
// Июльское обновление 2026 убрало сообщение «стереть следы со стен»: на нём игра обрывает просмотр
// («Failed to parse message»). Для записи оно не нужно
const DROP = 138,
  DROP_UNTIL = 14171;

function protocol(file) {
  for (const c of D.commands(file)) return c.cmd === D.CMD.fileHeader ? Number(D.field(D.fields(c.body), 2)) || 0 : 0;
  return 0;
}
const label = (v) => String(v).replace(/^(\d)(\d\d)(\d)(\d)$/, '$1.$2.$3.$4');
// native — игра откроет сама, upgrade — нужна переделанная копия, unsupported — не открыть
const kind = (v) => (!v || v >= OPENS ? 'native' : v >= UPGRADE_FROM && v <= UPGRADE_TO ? 'upgrade' : 'unsupported');
function assertPlayable(file) {
  const v = protocol(file);
  if (kind(v) === 'unsupported') throw Error('Демку версии CS2 ' + label(v) + ' новая CS2 не открывает. Возьми другую демку');
  return v;
}

function strip(data) {
  // Сначала только ищем: пересборка пакета стоит в десять раз дороже
  let found = false;
  for (const m of D.messages(data)) if (m.type === DROP) found = true;
  if (!found) return null;
  const w = new D.BitWriter();
  for (const m of D.messages(data)) if (m.type !== DROP) w.message(m.type, m.data);
  return w.end();
}
const swap = (b, f, data) => Buffer.concat([b.subarray(0, f[3]), D.bytesField(f[0], data), b.subarray(f[4])]);
const part = (b, n) => D.fields(b).find((f) => f[0] === n && f[1] === 2);
function cleanPacket(b) {
  const f = part(b, 3),
    data = f && strip(f[2]);
  return data ? swap(b, f, data) : null;
}
function cleanBody(cmd, b) {
  if (cmd !== D.CMD.fullPacket) return cleanPacket(b);
  const f = part(b, 2),
    body = f && cleanPacket(f[2]);
  return body ? swap(b, f, body) : null;
}
async function findPatches(demo, signal) {
  const patches = [];
  let n = 0;
  for (const c of D.commands(demo)) {
    // Файл в сотни мегабайт: отдаём управление, чтобы окно не зависало
    if (!(++n % 500)) {
      signal?.throwIfAborted();
      await new Promise(setImmediate);
    }
    if (c.cmd !== D.CMD.signon && c.cmd !== D.CMD.packet && c.cmd !== D.CMD.fullPacket) continue;
    const body = cleanBody(c.cmd, c.body);
    if (body) patches.push(D.patch(c, body));
  }
  return patches;
}

function converter() {
  const file = [
    process.resourcesPath && path.join(process.resourcesPath, 'cs2-demo-upgrade', EXE),
    path.join(__dirname, '..', 'third_party', 'cs2-demo-upgrade', EXE),
  ].find((f) => f && fs.existsSync(f));
  if (!file || crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== EXE_SHA256)
    throw Error('Не найден модуль для старых демок. Переустанови FragFrame');
  return file;
}
// Программа пишет по строке JSON на каждый шаг: start, progress, done, error
function upgrade(exe, demo, copy, { signal, progress } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const child = cp.spawn(exe, ['--json', '--force', '-o', copy, demo], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '',
      done = false,
      problem = '',
      shown = 0;
    const stop = () => child.kill();
    signal?.addEventListener('abort', stop, { once: true });
    child.stderr.on('data', (b) => (problem = (problem + b).slice(-600)));
    child.stdout.setEncoding('utf8').on('data', (s) => {
      const lines = (tail + s).split('\n');
      tail = lines.pop();
      for (const l of lines) {
        let e;
        try {
          e = JSON.parse(l);
        } catch {
          continue;
        }
        if (e.event === 'done') done = true;
        if (e.event === 'error') problem = String(e.message || '');
        const p = e.event === 'progress' && e.total ? Math.floor((e.done / e.total) * 4) * 25 : 0;
        if (p > shown && p < 100) progress?.((shown = p));
      }
    });
    child.once('error', (e) => reject(Error('Не удалось переделать старую демку: ' + e.message)));
    child.once('close', (code) => {
      signal?.removeEventListener('abort', stop);
      if (signal?.aborted) return reject(Error('Остановлено пользователем'));
      if (code || !done) return reject(Error('Не удалось переделать старую демку: ' + (problem.trim() || 'код ' + code)));
      resolve();
    });
  });
}
async function space(demo, dir) {
  const need = (await fs.promises.stat(demo)).size * 1.1,
    disk = await fs.promises.statfs(dir).catch(() => null);
  if (disk && need > disk.bavail * disk.bsize)
    throw Error('Для старой демки нужна её копия: освободи ' + Math.max(0.1, need / 2 ** 30).toFixed(1) + ' ГБ на диске');
}
// Возвращает путь к демке, которую откроет игра: исходную, если менять нечего, или копию в dir. Исходный файл не меняется
async function prepare(demo, dir, { signal, progress } = {}) {
  const v = assertPlayable(demo);
  await clean(dir);
  if (!v || v > DROP_UNTIL) return { demo };
  try {
    let play = demo;
    if (kind(v) === 'upgrade') {
      const exe = converter();
      await fs.promises.mkdir(dir, { recursive: true });
      await space(demo, dir);
      progress?.(0);
      play = path.join(dir, 'demo.dem');
      await upgrade(exe, demo, play, { signal, progress });
    }
    const patches = await findPatches(play, signal);
    if (patches.length) {
      await fs.promises.mkdir(dir, { recursive: true });
      await space(play, dir);
      const copy = path.join(dir, 'clean.dem');
      await D.writePatched(play, copy, patches, signal);
      if (play !== demo) await fs.promises.rm(play, { force: true });
      play = copy;
    }
    return play === demo ? { demo } : { demo: play, version: label(v) };
  } catch (e) {
    await clean(dir).catch(() => {});
    throw e;
  }
}
const clean = (dir) => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
module.exports = { protocol, label, kind, assertPlayable, prepare, clean };
