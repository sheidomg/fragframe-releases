'use strict';
const test = require('node:test'),
  assert = require('node:assert'),
  fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process');
const R = require('./record.cjs');
const ff = path.join(
  __dirname,
  '..',
  '.runtime-dev',
  'tools',
  'ffmpeg-master-latest-win64-gpl-shared',
  'bin',
  'ffmpeg.exe',
);
const mk = (out, sec, fps, aSec) =>
  cp.execFileSync(ff, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=s=320x240:r=${fps}:d=${sec}`,
    ...(aSec ? ['-f', 'lavfi', '-i', `sine=f=440:sample_rate=44100:d=${aSec}`, '-c:a', 'aac'] : []),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    out,
  ]);
test(
  'record: FFprobe проверяет кадры и синхронизацию звука',
  { skip: !fs.existsSync(ff) && 'нет ffmpeg' },
  async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ffrec-'));
    const j = { ffmpeg: ff, resolution: '320x240', fps: 60, recordAudio: true };
    const c = { start: 1000, end: 1256 };
    const logs = [];
    const ok = path.join(d, 'ok.mp4');
    mk(ok, 4, 60, 4);
    const v = await R.verifyOutput(j, ok, c, undefined, (m) => logs.push(m));
    assert.equal(v.frames, 240);
    assert.match(logs.join('\n'), /240\/240 кадров/);
    const short = path.join(d, 'short.mp4');
    mk(short, 3, 60, 3);
    await assert.rejects(R.verifyOutput(j, short, c), /Кадров 180, ожидалось 240/);
    const desync = path.join(d, 'desync.mp4');
    mk(desync, 4, 60, 3.2);
    await assert.rejects(R.verifyOutput(j, desync, c), /расходятся/);
    const noaudio = path.join(d, 'na.mp4');
    mk(noaudio, 4, 60, 0);
    await assert.rejects(R.verifyOutput(j, noaudio, c), /аудиопоток не найден/);
    assert.equal((await R.verifyOutput({ ...j, recordAudio: false }, noaudio, c)).frames, 240);
    fs.rmSync(d, { recursive: true, force: true });
  },
);
test('record: ожидание закрытия файлов захвата', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ffcl-'));
  const f = path.join(d, 'capture.wav');
  fs.writeFileSync(f, 'a');
  let n = 0;
  const t = setInterval(() => {
    if (n++ < 4) fs.appendFileSync(f, 'more');
  }, 300);
  const logs = [];
  const st = Date.now();
  await R.waitClosed(d, undefined, (m) => logs.push(m), 20000);
  clearInterval(t);
  assert.ok(Date.now() - st >= 1500);
  assert.match(logs[0], /файлы закрыты/);
  const e = fs.mkdtempSync(path.join(os.tmpdir(), 'ffcl-'));
  await assert.rejects(
    R.waitClosed(e, undefined, () => {}, 2000),
    /не закрылись/,
  );
  fs.rmSync(d, { recursive: true, force: true });
  fs.rmSync(e, { recursive: true, force: true });
});

test('record: пауза после перемотки (CS2 1.42 сама снимается с паузы)', async () => {
  const mk = (seq) => {
    let n = 0;
    const sent = [];
    return {
      sent,
      o: {
        tick: 26935,
        limit: 26964,
        send: (x) => sent.push(x),
        status: async () => seq[Math.min(n++, seq.length - 1)],
        wait: async () => {},
        waitSeek: async () => ({}),
      },
    };
  };
  const P = (paused, tick) => ({ playing: true, paused, tick });
  let a = mk([P(true, 26935), P(false, 26934), P(false, 26940), P(true, 26944)]);
  assert.equal((await R.holdSeek(a.o)).tick, 26944);
  a = mk([P(false, 1), P(false, 26954), P(true, 26961)]);
  assert.equal((await R.holdSeek(a.o)).tick, 26961);
  assert.equal(a.sent.filter((x) => x === 'demo_pause').length, 2);
  // ушла дальше выбора игрока — новая перемотка
  a = mk([P(false, 26950), P(false, 26990), P(true, 27010), P(true, 26935)]);
  assert.equal((await R.holdSeek(a.o)).tick, 26935);
  assert.equal(a.sent.filter((x) => x.startsWith('demo_gototick')).length, 2);
  await assert.rejects(R.holdSeek(mk([P(false, 27100)]).o), /не удержала паузу/);
});
test('record: запись не начинается без игрока и POV-HUD', () => {
  const m = 'FRAGFRAME_ab',
    on = 'mirv_pov enabled. Git: x';
  assert.match(R.startProblem([m + '_START'], m, true), /Игрок не был выбран/);
  assert.match(R.startProblem([on, m + '_PLAYER', m + '_START'], m, true), /HUD от первого лица/);
  assert.equal(R.startProblem([m + '_PLAYER', on, m + '_START'], m, true), '');
  assert.match(
    R.startProblem(
      [m + '_PLAYER', on, m + '_START', m + '_POV_STATE tick=277 mode=2 target=2 want=8', m + '_END'],
      m,
      true,
    ),
    /потеряла/,
  );
  assert.equal(R.startProblem([m + '_PLAYER', m + '_START'], m, false), '');
});

test('POV сохраняется при повторном выборе и перемотке', () => {
  const commands = [],
    player = '76561198000000003';
  for (let i = 0; i < 2; i++) R.lockDemo((x) => commands.push(x), { ...require('./capture.cjs').defaults, player });
  assert.equal(commands.filter((x) => x === 'fragframe_spec ' + player).length, 2);
  assert.ok(commands.includes('mirv_pov 1'));
  assert.ok(!commands.includes('mirv_pov 0'));
});
test('Контроль паузы и зависания учитывает прогресс, а не длительность рендера', () => {
  const watch = R.watchPlayback(0),
    frame = (tick, paused = true) => ({ playing: true, tick, paused });
  assert.equal(watch(frame(3), 1000, 10), true);
  assert.equal(watch(frame(3), 2000, 10), true);
  assert.throws(() => watch(frame(3), 3000, 10), /остановка/);
  assert.equal(watch(frame(4, false), 4000, 10), false);
  assert.throws(() => watch(frame(4, false), 65000, 10), /продвижения/);
  assert.equal(watch(frame(10), 66000, 10), false);
  assert.throws(() => watch(frame(22), 67000, 10), /Пропущен/);
});

test('HLAE: не путать отказ запуска и ожидание консоли уже работающей игры', () => {
  assert.equal(R.launchProblem('"cs2.exe","1200"', 0), '');
  assert.match(R.launchProblem('"faceitclient.exe","3000"', null), /FACEIT/);
  assert.match(R.launchProblem('steam.exe', 2), /Код выхода 2/);
});

test('DemoTools2 ждёт активной демки и не загружается на стартовой паузе',async()=>{
 const ticks=[1,1,1,68,96],cmds=[];
 await R.waitForDemoFrames(c=>cmds.push(c),async()=>{const tick=ticks.shift();return {tick,playing:true,paused:tick===1}},async()=>{});
 assert.deepEqual(cmds,['demo_resume']);
 assert.equal(ticks.length,0);
});
