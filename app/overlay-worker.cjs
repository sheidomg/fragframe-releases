'use strict';
// Нажатия игрока из демки через demoparser2.parseTicks.
const fs=require('node:fs'),path=require('node:path');
const {intervalsFromRows}=require('./overlay.cjs');
module.exports = function overlay(workerData) {
  const {file,steamid,ranges,props}=workerData;
  if(!/^\d{17}$/.test(String(steamid)))throw Error('SteamID игрока недоступен');
  if(!Array.isArray(ranges)||!ranges.length||ranges.some(([a,b])=>!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<=a||b-a>64000))throw Error('Некорректные границы фрагментов');
  const base=path.join(__dirname,'vendor','parser');
  const native=fs.readdirSync(base).find(x=>x.endsWith('.node'));
  if(!native)throw Error('Модуль анализа не установлен');
  const p=require(path.join(base,native));
  const ticks=[...new Set(ranges.flatMap(([a,b])=>Array.from({length:b-a+1},(_,i)=>a+i)))];
  const rows=p.parseTicks(file,props,ticks);
  return ranges.map(([a,b])=>intervalsFromRows(rows,steamid,a,b));
};
