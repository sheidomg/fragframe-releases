'use strict';
// Исходники захвата (около 1 ГБ на секунду клипа в 1080p120) нужны только до готового MP4.
// Здесь убирается то, что осталось от прерванных записей. Готовые видео, журналы и чужие папки не трогаются.
const fs = require('node:fs/promises'),
  path = require('node:path');
const RUN = /^\d{4}-\d\d-\d\d \d\d-\d\d-\d\d [\da-f]{6}$/,
  CLIP = /^clip_\d{3,}$/;
const list = (d) => fs.readdir(d, { withFileTypes: true }).catch(() => []);
const json = async (f) => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return null; } };
async function size(dir) {
  let n = 0;
  for (const e of await list(dir)) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += await size(p);
    else if (e.isFile()) n += (await fs.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return n;
}
// Удаляет capture одного клипа. Ссылки и переходы на другие папки не открываются.
async function dropCapture(clipDir) {
  const dir = path.join(clipDir, 'capture');
  const st = await fs.lstat(dir).catch(() => null);
  if (!st?.isDirectory() || st.isSymbolicLink()) return 0;
  const n = await size(dir);
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 400 });
  return n;
}
async function dropRun(run) {
  let n = 0;
  for (const c of await list(run)) if (c.isDirectory() && CLIP.test(c.name)) n += await dropCapture(path.join(run, c.name)).catch(() => 0);
  return n;
}
async function sweep(output, { now = Date.now() } = {}) {
  let freed = 0;
  const root = path.join(output, '.FragFrame');
  for (const map of await list(root)) {
    if (!map.isDirectory()) continue;
    for (const r of await list(path.join(root, map.name))) {
      if (!r.isDirectory() || !RUN.test(r.name)) continue;
      const run = path.join(root, map.name, r.name);
      const job = await json(path.join(run, 'job.json'));
      // Без описания задания неизвестно, просил ли человек сохранить исходники
      if (!job || job.keepCapture !== false) continue;
      const done = await json(path.join(run, 'summary.json'));
      if (done?.retainCapture) continue;
      if (!done) {
        const t = (await fs.stat(path.join(run, 'render.log')).catch(() => null))?.mtimeMs;
        if (!t || now - t < 864e5) continue;
      }
      freed += await dropRun(run);
    }
  }
  return freed;
}
module.exports = { sweep, dropRun, dropCapture };
