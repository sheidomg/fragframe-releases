'use strict';
// Поток для voices.cjs: команды игроков на начало каждого клипа и сборка дорожек.
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs'),
  path = require('node:path');
try {
  const base = path.join(__dirname, 'vendor', 'parser'),
    native = fs.readdirSync(base).find((x) => x.endsWith('.node'));
  if (!native) throw Error('Модуль анализа не установлен');
  const p = require(path.join(base, native)),
    teams = {};
  for (const r of p.parseTicks(workerData.demo, ['team_num'], [...new Set(workerData.clips.map((c) => c.start))]))
    (teams[r.tick] ||= {})[String(r.steamid)] = r.team_num;
  parentPort.postMessage({ result: require('./voices.cjs').build({ ...workerData, teams }) });
} catch (e) {
  parentPort.postMessage({ error: String(e.message || e) });
}
