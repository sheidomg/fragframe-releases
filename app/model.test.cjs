const assert = require('node:assert/strict');
const { normalize, plan } = require('./model.cjs');
const player = '76561197960265729',
  victim = '76561197960265730';
const demo = normalize({ map_name: 'de_mirage' }, [
  {
    tick: 6400,
    total_rounds_played: 0,
    attacker_steamid: player,
    attacker_name: 'A',
    user_steamid: victim,
    user_name: 'B',
    weapon: 'ak47',
    headshot: true,
    attacker_X: 1,
    attacker_Y: 2,
  },
  {
    tick: 6500,
    total_rounds_played: 0,
    attacker_steamid: player,
    attacker_name: 'A',
    user_steamid: victim,
    user_name: 'B',
  },
  {
    tick: 6550,
    total_rounds_played: 1,
    attacker_steamid: player,
    attacker_name: 'A',
    user_steamid: victim,
    user_name: 'B',
  },
]);
assert.equal(demo.players[0].k, 3);
assert.equal(demo.events[0].hs, true);
assert.equal(demo.players[1].d, 3);
assert.equal(demo.rounds, 2);
assert.deepEqual(plan(demo.events, { merge: true, pre: 4, post: 3 }), [
  { start: 6144, end: 6692, round: 1, kills: 2 },
  { start: 6294, end: 6742, round: 2, kills: 1 },
]);
assert.equal(plan(demo.events, { merge: false }).length, 3);
console.log('normalize / plan PASS');

const test = require('node:test'),
  { clipWindow } = require('./model.cjs');
test('Смерть игрока и POV врага включают кадры после события', () => {
  const [clip] = plan([demo.events[0]], { trackEvents: true, pre: 2, post: 2, roundList: [{ n: 1, start: 6320 }] });
  assert.equal(clip.start, 6320);
  assert.deepEqual(clip.eventTicks, [6400]);
  assert.equal(clipWindow({ ...clip, pov: victim }, demo, player).end, 6416);
  assert.equal(clipWindow(clip, demo, player).end, 6528);
  assert.throws(() => clipWindow({ ...clip, end: 6400 }, demo, player), /границами/);
  assert.throws(() => clipWindow({ ...clip, pov: '0' }, demo, player), /POV/);
});
test('Объединённый момент сохраняет все тики и не захватывает следующий раунд', () => {
  const [clip] = plan(demo.events, { trackEvents: true, merge: true });
  assert.deepEqual(clip.eventTicks, [6400, 6500]);
  assert.throws(() => clipWindow(clip, demo, victim), /погиб/);
  assert.equal(clipWindow(clip, demo, player).end, 6692);
});
