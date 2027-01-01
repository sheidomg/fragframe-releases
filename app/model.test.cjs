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
test('Разминка не создаёт серию, убийство между раундами относится к закончившемуся раунду', () => {
  const { matchDeaths } = require('./model.cjs');
  const rounds = [{n:1,start:1024,end:4000},{n:2,start:4400,end:7000}];
  const raw = [66,310,2500,4030,5000].map(tick=>({tick,total_rounds_played:Number(tick>4000)}));
  const filtered = matchDeaths(raw,rounds);
  assert.deepEqual(filtered.map(e=>[e.tick,e.total_rounds_played]),[[2500,0],[4030,0],[5000,1]]);
  assert.deepEqual(matchDeaths(raw,rounds.slice(1)),raw);
  assert.equal(matchDeaths(raw,[]),raw);
  const events = [66,2500,4030].map(tick=>({tick,round:1,attacker:player}));
  assert.equal(plan(events,{merge:true,trackEvents:true}).length,2);
});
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

test('Серии одного игрока сохраняются непрерывно и при экспорте', () => {
  const { slices } = require('./export.cjs');
  const options = { merge:true, mergeMode:'round', trackEvents:true, pre:1, post:1 };
  const kill = (tick, round=1, attacker=player) => ({ tick, round, attacker });
  const pair = [kill(1000),kill(1384)];
  const [bounded] = plan(pair, {...options,roundList:[{n:1,start:800},{n:2,start:1410}]});
  assert.equal(bounded.end,1410);
  assert.deepEqual(bounded.eventTicks,[1000,1384]);
  assert.equal(plan(pair, options).length, 1);
  assert.equal(plan([kill(1000),kill(1385)], options).length, 2);
  assert.equal(plan([kill(1000),kill(1385)], {...options,pre:5,post:5}).length, 2);
  assert.equal(plan([kill(1000),kill(1001,2)], options).length, 2);
  assert.equal(plan([kill(1000),kill(1001,1,victim)], options).length, 2);
  for (const n of [3,4,5]) {
    const events = Array.from({length:n}, (_,i)=>kill(1000+i*1200));
    const clips = plan(events, options);
    assert.equal(clips.length,1);
    const [clip] = clips;
    assert.equal(clip.start,936);
    assert.equal(clip.end,events.at(-1).tick+64);
    assert.equal(clip.kills,n);
    assert.deepEqual(clip.eventTicks,events.map(e=>e.tick));
    const frames = clip.end-clip.start;
    assert.deepEqual(slices({clip,frames},64),[{first:0,last:frames,tick:1000}]);
    assert.throws(()=>slices({clip,frames:frames-70},64),/серии/);
    assert.equal(plan(events,{...options,merge:false}).length,n);
  }
});
