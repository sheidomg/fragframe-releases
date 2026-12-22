const a = require('node:assert/strict'),
  t = require('./timeline.cjs');
for (const fps of [60, 120, 900]) {
  let p = t.planClip({ start: 200, end: 600 }, '76561198000000000', 'FRAGFRAME_abc123', fps);
  a.equal(p.actions[0].tick, 40);
  a.equal(p.seek, 1);
  a.equal(p.actions[1].tick, 200);
  a.equal(p.actions[2].tick, 600);
  a.ok(t.schedule(p)[1].includes(`fragframe_start FRAGFRAME_abc123 ${fps}`));
}
a.throws(() => t.planClip({ start: 2, end: 1 }, 0, 'invalid', 900));
console.log('Tick scheduling PASS');
{
  const p = t.planClip({ start: 500, end: 900 }, '76561198000000000', 'FRAGFRAME_ab', 900, { pov: true });
  const s = t.schedule(p);
  a.equal(p.actions[0].tick, 308);
  a.equal(p.seek, 228);
  a.equal(p.warmup, 192);
  a.ok(s.some((x) => x.includes('addAtTick 324 "mirv_pov 1"')));
  a.ok(!s[2].includes('mirv_pov 0'));
  a.ok(
    t
      .schedule(t.planClip({ start: 500, end: 900 }, '76561198000000000', 'FRAGFRAME_ab', 60, { pov: true }))
      .some((x) => x.includes('"mirv_pov 1"')),
  );
  a.ok(
    !t
      .schedule(t.planClip({ start: 500, end: 900 }, '76561198000000000', 'FRAGFRAME_ab', 900))
      .some((x) => x.includes('mirv_pov')),
  );
}
{
  const fs = require('fs'),
    os = require('os'),
    path = require('path'),
    pov = require('./pov.cjs');
  if (pov.status().available) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ffpov-'));
    a.throws(() => pov.install(path.join(d, 'HLAE.exe')), /папка HLAE x64/);
    fs.mkdirSync(path.join(d, 'x64'));
    for (const n of [
      'OpenEXR-3_3.dll',
      'OpenEXRCore-3_3.dll',
      'Iex-3_3.dll',
      'IlmThread-3_3.dll',
      'Imath-3_1.dll',
      'msvcp140.dll',
      'vcruntime140.dll',
    ])
      fs.writeFileSync(path.join(d, 'x64', n), 'dll');
    a.throws(() => pov.install(path.join(d, 'HLAE.exe')), /vcruntime140_1\.dll/);
    fs.writeFileSync(path.join(d, 'x64', 'vcruntime140_1.dll'), 'dll');
    fs.writeFileSync(path.join(d, 'x64', 'AfxHookSource2.dll'), 'official');
    const f = pov.install(path.join(d, 'HLAE.exe'));
    a.equal(f, path.join(d, 'x64pov', 'AfxHookSource2.dll'));
    a.ok(fs.existsSync(path.join(d, 'x64pov', 'LICENSE-AGPL-3.0.txt')));
    a.ok(fs.existsSync(path.join(d, 'x64pov', 'OpenEXR-3_3.dll')));
    a.notEqual(fs.readFileSync(f, 'utf8').slice(0, 8), 'official');
    fs.rmSync(d, { recursive: true, force: true });
  }
}
{
  const p = t.planClip({ start: 5000, end: 5400 }, '76561198000000000', 'FRAGFRAME_ab', 900, { warmup: 64 });
  a.equal(p.actions[0].tick, 4936);
  a.throws(() => t.planClip({ start: 5000, end: 5400 }, '76561198000000000', 'FRAGFRAME_ab', 900, { warmup: 5 }));
}
{
  const p = t.planClip({ start: 5000, end: 5400 }, '76561198000000000', 'FRAGFRAME_ab', 900);
  a.ok(t.schedule(p).some((x) => x.includes('addAtTick 4997 "echo FRAGFRAME_ab_SETUP"')));
}
console.log('POV timeline PASS');

{
  const make = (preview) =>
    t.schedule(t.planClip({ start: 500, end: 900 }, '76561198000000000', 'FRAGFRAME_ab', 900, { pov: true, preview }));
  const styles = (preview) => make(preview).filter((x) => x.includes('panelStyle'));
  a.deepEqual(
    styles(false),
    ['MapOverview', 'HudDemoController'].map(
      (id) => 'mirv_cmd addAtTick 496 "mirv_panorama panelStyle panelId=' + id + ' opacity=0"',
    ),
  );
  a.deepEqual(styles(true), []);
}
