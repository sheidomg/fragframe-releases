'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { writeAtomic } = require('./store.cjs');
const demotools = require('./demotools.cjs');
const { catalog } = require('./skin-catalog.cjs');

function config(players, models) {
  const index = new Map(models.map(model => [model.id, model]));
  const lines = [];
  for (const [id, sides] of Object.entries(players || {})) {
    if (!/^\d{17}$/.test(id)) throw Error('Некорректный SteamID в наборе скинов');
    const items = [];
    for (const side of ['t', 'ct']) {
      for (const [slot, value] of Object.entries(sides?.[side] || {})) {
        const model = index.get(value?.id);
        if (!model || slot !== (model.kind === 'gun' ? model.key : model.kind))
          throw Error('Предмет отсутствует в каталоге CS2');
        if (model.kind === 'agent') {
          if (model.side !== side || !/^agents\/models\/[\w/]+\.vmdl$/.test(model.path))
            throw Error('Агент не подходит для выбранной стороны');
          items.push(side + '.agent ' + model.path);
          continue;
        }
        const { paint, seed, wear, stattrak } = value;
        const kit = model.finishes.find(k => k.paint === paint);
        const vanilla = model.kind === 'knife' && paint === 0;
        if ((!kit && !vanilla) || !Number.isInteger(seed) || seed < 0 || seed > 1000 ||
            !Number.isFinite(wear) || wear < (kit?.min ?? 0) || wear > (kit?.max ?? 1) ||
            !Number.isInteger(stattrak) || stattrak < -1 || stattrak > 999999)
          throw Error('Проверь скин, износ, паттерн и StatTrak');
        items.push(side + '.' + model.kind + ' ' + model.id + ' paint=' + paint +
          ' wear=' + wear.toFixed(6) + ' seed=' + seed + ' stattrak=' + (model.kind === 'gloves' ? -1 : stattrak));
      }
    }
    if (items.length) lines.push('player ' + id + ' FragFrame', ...items);
  }
  return lines.join('\n') + '\n';
}

// Only include participants of this demo. Queue entries keep their own snapshot.
function snapshot(settings, demo) {
  // An empty editor on upgrade must not mask the old Insert profile.
  if (!Object.keys(settings.skinPlayers || {}).length)
    return { skinPlayers:undefined, skinPresets:undefined };
  const skinPlayers = {};
  for (const { id } of demo.players) {
    if (settings.skinPlayers[id]) skinPlayers[id] = settings.skinPlayers[id];
  }
  return { skinPlayers, skinPresets:undefined };
}

function prepare(options) {
  // Jobs saved before the editor was added still use the original DemoTools2 profile.
  if (options.skins && !options.skinPlayers) return demotools.install();
  const dir = path.join(demotools.home(), 'studio');
  const dll = demotools.install(dir);
  const target = path.join(dir, 'DemoTools2.cfg');
  const rules = options.skins ? config(options.skinPlayers, catalog(options.game, options.language).models) : '';
  // Keep the plugin's learned compatibility settings across sessions.
  const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  const header = old.split(/^player\s/m, 1)[0].trimEnd();
  writeAtomic(target, header + '\n' + rules);
  return dll;
}
module.exports = { prepare, config, snapshot };
