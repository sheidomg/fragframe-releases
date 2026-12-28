'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { config, snapshot } = require('./skin-loadout.cjs');
const { sessions } = require('./reshade.cjs');
const { defaults } = require('./capture.cjs');

const id = '76561197960265729';
const models = [
  { id:507, kind:'knife', finishes:[{paint:576,min:0,max:0.85}] },
  { id:7, kind:'gun', key:'weapon_ak47', finishes:[{paint:44,min:0,max:1}] },
  { id:5030, kind:'gloves', finishes:[{paint:10038,min:0.06,max:0.8}] },
  { id:4757, kind:'agent', side:'ct', path:'agents/models/ctm_diver/ctm_diver_varianta.vmdl' }
];
const knife = { id:507, paint:576, wear:0.01, seed:42, stattrak:3 };

test('Для готовности нужен сам DemoTools2, окно Insert необязательно', async () => {
  const { waitForSkins } = require('./record.cjs');
  await waitForSkins(['[DemoTools2] ready - play a demo'], () => assert.fail());
  await assert.rejects(waitForSkins(['[DemoTools2] menu window ready'], async () => {}), /DemoTools2/);
});

test('Старый профиль сохраняется до настройки, а чужие наборы не попадают в очередь', () => {
  const demo = { players:[{id}] };
  const settings = { skinPlayers:{}, skinPresets:{ saved:{ t:{ knife } } } };
  const old = { ...settings, ...snapshot(settings,demo) };
  assert.equal(old.skinPlayers,undefined);
  assert.equal(old.skinPresets,undefined);
  settings.skinPlayers['76561197960265730'] = settings.skinPresets.saved;
  assert.deepEqual(snapshot(settings,demo).skinPlayers,{});
  settings.skinPlayers[id] = { t:{} };
  assert.deepEqual(snapshot(settings,demo).skinPlayers,{[id]:{t:{}}});
});

test('Набор DemoTools2 привязан к SteamID, стороне и модели', () => {
  const skins = { t:{ knife, weapon_ak47:{...knife,id:7,paint:44} },
    ct:{ agent:{id:4757}, gloves:{...knife,id:5030,paint:10038,wear:0.2} } };
  const saved = { skinPlayers:{[id]:skins, '76561197960265730':skins} };
  const job = snapshot(saved, { players:[{id}] });
  assert.deepEqual(Object.keys(job.skinPlayers), [id]);
  assert.equal(config(job.skinPlayers,models), [
    'player ' + id + ' FragFrame',
    't.knife 507 paint=576 wear=0.010000 seed=42 stattrak=3',
    't.gun 7 paint=44 wear=0.010000 seed=42 stattrak=3',
    'ct.agent agents/models/ctm_diver/ctm_diver_varianta.vmdl',
    'ct.gloves 5030 paint=10038 wear=0.200000 seed=42 stattrak=-1',''
  ].join('\n'));
  assert.throws(()=>config({[id]:{t:{agent:{id:4757}}}},models),/Агент/);
  for (const change of [{paint:44},{wear:1},{seed:-1},{stattrak:'0\nplayer 1'}])
    assert.throws(()=>config({[id]:{t:{knife:{...knife,...change}}}},models),/Проверь/);
});

test('Для клипов без подмены скинов запускается отдельная сессия', () => {
  const list = sessions([true,true,false,true].map(skins=>({...defaults,skins})));
  assert.deepEqual(list.map(s=>[s.first,s.end]),[[0,2],[2,3],[3,4]]);
});
