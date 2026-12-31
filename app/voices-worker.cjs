'use strict';
// Команды игроков на начало каждого клипа и сборка дорожек.
const fs = require('node:fs'),
  path = require('node:path');
module.exports = function voices(workerData) {
  const base = path.join(__dirname, 'vendor', 'parser'),
    native = fs.readdirSync(base).find((x) => x.endsWith('.node'));
  if (!native) throw Error('Модуль анализа не установлен');
  const p = require(path.join(base, native)),
    teams = {};
  // Команда на начало клипа. Кто в этот момент ещё не определён, берётся по концу клипа
  const ticks = workerData.clips.flatMap((c) => [c.start, c.end - 1]);
  for (const r of p.parseTicks(workerData.demo, ['team_num'], [...new Set(ticks)])) (teams[r.tick] ||= {})[String(r.steamid)] = r.team_num;
  for (const c of workerData.clips) {
    const last = teams[c.end - 1] || {},
      now = (teams[c.start] ||= {});
    for (const id in last) if (![2, 3].includes(now[id])) now[id] = last[id];
  }
  return require('./voices.cjs').build({ ...workerData, teams });
};
