'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const fss = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { sweep } = require('./leftovers.cjs');
const { pickEncoder, waitGameClosed, launchProblem } = require('./record.cjs');
const { createSession, rescue } = require('./export.cjs');
const tmp = async (t) => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'ff-162-'));
  t.after(() => fs.rm(d, { recursive: true, force: true }));
  return d;
};
test('Уборка трогает только исходники завершённых записей FragFrame', async (t) => {
  const out = await tmp(t), root = path.join(out, '.FragFrame', 'de_mirage');
  const make = async (name, job, summary, dir = root) => {
    const run = path.join(dir, name), cap = path.join(run, 'clip_001', 'capture', 'take0000');
    await fs.mkdir(cap, { recursive: true });
    await fs.writeFile(path.join(cap, '00000.tga'), Buffer.alloc(1000));
    await fs.writeFile(path.join(run, 'clip_001', 'FragFrame.mp4'), 'video');
    await fs.writeFile(path.join(run, 'render.log'), 'x');
    if (job) await fs.writeFile(path.join(run, 'job.json'), JSON.stringify(job));
    if (summary) await fs.writeFile(path.join(run, 'summary.json'), JSON.stringify(summary));
    return path.join(run, 'clip_001');
  };
  const no = { keepCapture: false };
  const stopped = await make('2026-12-20 10-00-00 aaaaaa', no, { status: 'STOPPED' });
  const keep = [
    await make('2026-12-20 10-00-01 aaaaab', { keepCapture: true }, { status: 'COMPLETED' }),
    await make('2026-12-20 10-00-02 aaaaac', null, { status: 'STOPPED' }),
    await make('2026-12-20 10-00-03 aaaaad', no, null), // идёт прямо сейчас
    await make('2026-12-20 10-00-04 aaaaae', no, { retainCapture: true }),
    await make('Мои файлы', no, { status: 'STOPPED' }),
    await make('2026-12-20 10-00-05 aaaaaf', no, { status: 'STOPPED' }, path.join(out, 'de_mirage')),
  ];
  assert.equal(await sweep(out), 1000);
  assert.ok(!fss.existsSync(path.join(stopped, 'capture')));
  assert.ok(fss.existsSync(path.join(stopped, 'FragFrame.mp4')));
  for (const k of keep) assert.ok(fss.existsSync(path.join(k, 'capture', 'take0000', '00000.tga')), k);
  // Сбой питания: итога нет, но журнал старый
  assert.equal(await sweep(out, { now: Date.now() + 2 * 864e5 }), 1000);
});
test('Видеокарта: лучшие настройки, затем простые, и только потом процессор', async () => {
  const go = async (fails) => {
    const j = { encoder: 'nvenc', crf: 8, qualityCpu: 10, resolution: '1920x1440', fps: 120 }, seen = [];
    await pickEncoder(j, () => {}, undefined, async (_f, a) => {
      seen.push(a.includes('p7') ? 'best' : 'plain');
      if (seen.length <= fails) throw Error('Invalid argument');
    });
    return { j, seen };
  };
  let r = await go(0);
  assert.deepEqual([r.seen, r.j.encoder, r.j.plainNvenc], [['best'], 'nvenc', undefined]);
  r = await go(1);
  assert.deepEqual([r.seen, r.j.encoder, r.j.plainNvenc], [['best', 'plain'], 'nvenc', true]);
  const args = require('./quality.js').args(r.j);
  assert.ok(args.includes('h264_nvenc') && args.includes('p5') && !args.includes('-multipass') && !args.includes('-maxrate'));
  r = await go(2);
  assert.deepEqual([r.j.encoder, r.j.crf], ['cpu', 10]);
});
test('Открытая CS2: запись ждёт её закрытия и не требует нажимать ещё раз', async () => {
  const phases = [], states = [true, true, false];
  const o = { report: (s) => phases.push(s.phase), log() {}, wait: async () => {}, running: async () => states.shift() ?? true };
  await waitGameClosed(o);
  assert.deepEqual(phases, ['Закрой CS2, запись начнётся сама', '']);
  await assert.rejects(waitGameClosed({ ...o, limit: 6000 }), /Закрой CS2 перед записью/);
});
test('Сообщение HLAE называет причину: Steam закрыт', () => {
  assert.match(launchProblem('"explorer.exe"', 1), /Steam не запущен/);
  assert.doesNotMatch(launchProblem('"steam.exe"', 1), /Steam не запущен/);
});
test('Остановка сохраняет готовые клипы, уже выложенные не повторяются', async (t) => {
  const out = await tmp(t), session = await createSession({ output: out, map: 'de_mirage' });
  const sources = [];
  for (let i = 1; i <= 3; i++) {
    const dir = path.join(session.work, 'clip_00' + i);
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'FragFrame.mp4'), 'v' + i);
    sources.push({ file: path.join(dir, 'FragFrame.mp4'), clip: { round: i, start: 0, end: 64 }, frames: 60 });
  }
  const first = path.join(session.folder, '0001 - R01 - Clip.mp4');
  await fs.writeFile(first, 'v1');
  const published = [first];
  assert.equal(await rescue(session, sources, published, 60), true);
  assert.deepEqual(published.map((f) => path.basename(f)), ['0001 - R01 - Clip.mp4', '0002 - R02 - Clip.mp4', '0003 - R03 - Clip.mp4']);
  assert.equal(await fs.readFile(published[2], 'utf8'), 'v3');
  assert.equal(await rescue(session, [], [], 60), false);
});
