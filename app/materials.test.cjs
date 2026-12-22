'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const mat = require('./materials.cjs'),
  cap = require('./capture.cjs'),
  rs = require('./reshade.cjs');
const { clipOptions } = require('./record.cjs');
test('Оригиналы, маски, проверка и изоляция настроек', () => {
  const base = cap.defaults;
  const clip = clipOptions(base, {
    overrides: { matWeapon: 'neon', matWeaponGlow: 1.5, matKnife: 'shift', recordViewmodel: true },
  });
  assert.equal(clip.matWeaponGlow, 1.5);
  assert.deepEqual(mat.layers(base), []);
  assert.equal(clipOptions(base, {}).matWeapon, 'original');
  assert.equal(cap.captureCommands(clip).filter((x) => x.endsWith('add viewModelMatte ffviewmodel')).length, 1);
  assert.deepEqual(mat.layers(clip), ['ffviewmodel', 'ffhand', 'ffknife', 'ffpistol', 'ffblack', 'ffwhite']);
  for (const p of [{ matWeapon: 'metal;quit' }, { matKnifeGlow: Infinity }, { matGlovesColor: 'blue' }, { bloom: -1 }])
    assert.throws(() => cap.validateCapture({ ...base, ...p }));
});
test('Раздельные материалы с защитой непрозрачного HUD и фона', () => {
  function layer(channels, values) {
    const b = Buffer.alloc(18 + 5 * channels);
    b[2] = 2;
    b[12] = 5;
    b[14] = 1;
    b[16] = channels * 8;
    b[17] = 32;
    values.forEach((v, i) => b.fill(v, 18 + i * channels, 18 + (i + 1) * channels));
    return b;
  }
  const opts = {
    ...cap.defaults,
    resolution: '5x1',
    matWeapon: 'neon',
    matKnife: 'plasma',
    matGloves: 'metal',
    matWeaponGlow: 0,
  };
  const frame = layer(3, [10, 20, 30, 40, 50]);
  const masks = [
    layer(4, [100, 100, 100, 100, 0]),
    layer(4, [0, 0, 100, 0, 0]),
    layer(4, [100, 0, 100, 100, 0]),
    layer(4, [100, 100, 100, 100, 0]),
    layer(3, [0, 0, 0, 100, 0]),
    layer(3, [255, 255, 255, 100, 255]),
  ];
  assert.deepEqual(mat.paint(frame, masks, opts, 0), [1, 1, 1, 0]);
  assert.deepEqual([...frame.subarray(27)], [40, 40, 40, 50, 50, 50]);
  assert.throws(() => mat.paint(frame, masks, { ...opts, resolution: '10x10' }, 0));
});
test('ReShade: разные активные пресеты разделяются, отключение доступно внутри сеанса', () => {
  const off = cap.defaults,
    a = { ...off, bloom: 0.5 },
    b = { ...off, dof: 'strong' };
  const runs = rs.sessions([off, a, off, a, b, b, off]);
  assert.deepEqual(
    runs.map((x) => [x.first, x.end]),
    [
      [0, 4],
      [4, 7],
    ],
  );
  assert.match(runs[0].key, /FF_Bloom=0.500000/);
  assert.match(runs[1].key, /FF_Bloom=0.000000/);
  assert.equal(rs.sessions([off])[0].preset, null);
});
