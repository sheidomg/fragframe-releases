const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
let cmds = [],
  handlers = [],
  frame;
const id = '76561198000000001';
const entities = { 4: { isPlayerController: () => true, getSteamId: () => BigInt(id) } };
let sandbox = {
  mirv: {
    getEntityFromIndex: (i) => entities[i] ?? null,
    isPlayingDemo: () => true,
    isDemoPaused: () => false,
    getDemoTick: () => 3011.4,
    exec: (s) => cmds.push(s),
    events: { clientFrameStageNotify: { on: (_, fn) => (frame = fn) } },
  },
  AdvancedfxConCommand: class {
    constructor(fn) {
      handlers.push(fn);
    }
    register() {}
    unregister() {}
  },
};
vm.runInNewContext(fs.readFileSync(__dirname + '/fragframe_spec.js', 'utf8'), sandbox);
const call = (h, ...a) => h({ argC: () => a.length, argV: (i) => a[i] });
const invoke = (...a) => call(handlers[0], ...a);
assert(cmds.includes('echo FRAGFRAME_SCRIPT_READY'));
invoke('fragframe_spec', id, 'FRAGFRAME_a');
assert(cmds.includes('spec_player 4'));
assert(!cmds.includes('echo FRAGFRAME_a_PLAYER'));
frame({ curStage: 0, isBefore: true });
invoke('fragframe_spec', '76561198000000002', 'FRAGFRAME_b');
for (let i = 0; i < 180; i++) frame({ curStage: 0, isBefore: true });
assert(cmds.includes('echo FRAGFRAME_b_PLAYER_NOT_FOUND'));
{
  // цель наблюдения уже верная → не трогаем; другая → одно переключение с меткой
  const obs = { mode: 2, target: 104 };
  entities[1] = { isPlayerController: () => true, getPlayerPawnHandle: () => 101, getSteamId: () => 1n };
  entities[101] = {
    isPlayerPawn: () => true,
    getObserverMode: () => obs.mode,
    getObserverTargetHandle: () => obs.target,
  };
  entities[104] = { isPlayerPawn: () => true, getPlayerControllerHandle: () => 4 };
  sandbox.mirv.getEntityFromSplitScreenPlayer = () => entities[1];
  sandbox.mirv.getHandleEntryIndex = (h) => h;
  invoke('fragframe_spec', id, 'FRAGFRAME_d');
  cmds.length = 0;
  for (let i = 0; i < 50; i++) frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => c.startsWith('spec_')).length, 0);
  assert.equal(cmds.filter((c) => c === 'echo FRAGFRAME_d_PLAYER').length, 1);
  call(handlers[1], 'fragframe_start', 'FRAGFRAME_d', '120', '3050', '76561198000000002');
  assert(cmds.includes('echo FRAGFRAME_d_NOT_READY'));
  assert(!cmds.some(c=>c.includes('record start')));
  call(handlers[1], 'fragframe_start', 'FRAGFRAME_d', '120', '3050', id);
  assert(cmds.includes('mirv_streams record start; echo FRAGFRAME_d_START'));
  // после смерти тело теряет игрока, камера остаётся на нём: ни команд, ни записи о потере камеры
  cmds.length = 0;
  entities[104].getPlayerControllerHandle = () => -1;
  for (let i = 0; i < 200; i++) frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => /spec_|POV_STATE|SPEC_FIX/.test(c)).length, 0);
  // камера на чужом теле без игрока: это уже потеря
  entities[105] = { isPlayerPawn: () => true, getPlayerControllerHandle: () => -1 };
  obs.target = 105;
  for (let i = 0; i < 70; i++) frame({ curStage: 0, isBefore: true });
  assert(cmds.some((c) => /POV_STATE .*target=-1 want=4/.test(c)) && cmds.includes('spec_player 4'));
  obs.target = 104;
  entities[104].getPlayerControllerHandle = () => 4;
  frame({ curStage: 0, isBefore: true });
  cmds.length = 0;
  const oldTick = sandbox.mirv.getDemoTick;
  call(handlers[1], 'fragframe_start', 'FRAGFRAME_d', '120', '3040');
  sandbox.mirv.isDemoPaused = () => true;
  for (let n = 0; n < 10; n++) frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => c === 'demo_resume').length, 1);
  sandbox.mirv.getDemoTick = () => 3040;
  frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => c === 'demo_resume').length, 1);
  sandbox.mirv.isDemoPaused = () => false;
  sandbox.mirv.getDemoTick = oldTick;
  obs.target = 105;
  entities[105] = { isPlayerPawn: () => true, getPlayerControllerHandle: () => 7 };
  for (let i = 0; i < 10; i++) frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => c === 'spec_player 4').length, 1);
  assert.ok(cmds.some((c) => c.startsWith('echo FRAGFRAME_d_SPEC_FIX')));
  call(handlers[1], 'fragframe_start', 'FRAGFRAME_d', '120');
  assert(cmds.includes('echo FRAGFRAME_d_NOT_READY'));
  obs.target = 104;
  cmds.length = 0;
  for (let i = 0; i < 40; i++) frame({ curStage: 0, isBefore: true });
  assert.equal(cmds.filter((c) => !c.includes('_POV_STATE')).length, 0);
  assert.equal(cmds.filter((c) => c.includes('_POV_STATE')).length, 1);
}
delete entities[4];
frame({ curStage: 0, isBefore: true });
assert.ok(cmds.some((c) => c.includes('_POV_STATE tick=3011.4 mode=-1 target=-1 want=0')));
call(handlers[2], 'fragframe_status', 'FRAGFRAME_c1');
assert(cmds.includes('echo FRAGFRAME_c1_STATUS 1 0 3011'));
const n = cmds.length;
call(handlers[2], 'fragframe_status', 'bad;quit');
assert.equal(cmds.length, n);
console.log('Spectator selection (mock HLAE API) PASS');
