'use strict';
const test = require('node:test'),
  assert = require('node:assert'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const A = require('./avatars.cjs');
const img = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(200)]),
  u = 'https://avatars.fastly.steamstatic.com/' + 'a'.repeat(40) + '_medium.jpg',
  id = '76561198000000003';
test('аватарки: загрузка, кэш, чужие адреса и нет сети', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffav-'));
  let n = 0;
  const fetch = async (x) => {
    n++;
    return x.includes('?xml=1')
      ? { ok: true, text: async () => '<avatarMedium><![CDATA[' + u + ']]></avatarMedium>' }
      : { ok: true, arrayBuffer: async () => img };
  };
  const a = A.create({ dir, fetch });
  const r = await a.list([id, id, '../x', '0']);
  assert.deepEqual(Object.keys(r), [id]);
  assert.match(r[id], /^data:image\/jpeg;base64,/);
  assert.equal(n, 2);
  await a.list([id]);
  assert.equal(n, 2, 'второй раз из кэша');
  assert.equal(A.parseProfile('<avatarMedium><![CDATA[https://evil.example/' + 'a'.repeat(40) + '.jpg]]>'), '');
  assert.deepEqual(
    await A.create({
      dir: path.join(dir, 'b'),
      fetch: async () => {
        throw Error('offline');
      },
    }).list([id]),
    {},
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('аватарки: неверный SteamID и повторный запрос без сети', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffav-'));
  let n = 0,
    now = 0;
  try {
    const cache = A.create({
      dir,
      now: () => now,
      fetch: async () => {
        n++;
        throw Error('offline');
      },
    });
    await cache.list(['76561197960265728', '99999999999999999', '7656119800000000']);
    assert.equal(n, 0);
    await Promise.all([cache.list([id]), cache.list([id])]);
    await cache.list([id]);
    assert.equal(n, 1);
    now += 300001;
    await cache.list([id]);
    assert.equal(n, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
