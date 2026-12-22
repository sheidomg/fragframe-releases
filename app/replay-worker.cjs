'use strict';
// Поток 2D-повтора: позиции, взгляд, HP и ослепление всех игроков в диапазоне тиков раунда.
const {parentPort,workerData}=require('node:worker_threads');const fs=require('node:fs'),path=require('node:path');const an=require('./analysis.cjs');
try{const {file,start,end,step}=workerData;
  if(![2,4,8].includes(step)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>64*60*5)throw Error('Некорректный диапазон раунда');
  const base=path.join(__dirname,'vendor','parser');const native=fs.readdirSync(base).find(x=>x.endsWith('.node'));if(!native)throw Error('Модуль анализа не установлен');
  const p=require(path.join(base,native));const ticks=[];for(let t=start;t<=end;t+=step)ticks.push(t);
  parentPort.postMessage({result:an.replayFrames(p.parseTicks(file,an.REPLAY_PROPS,ticks),start,end,step)});
}catch(e){parentPort.postMessage({error:String(e.message||e)});}
