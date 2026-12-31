'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('./parser-process.cjs');

test('Аварийный выход парсера до ответа не завершает приложение',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ff-process-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const entry=path.join(dir,'parser-process.cjs');
  fs.copyFileSync(require.resolve('./parser-process.cjs'),entry);
  fs.writeFileSync(path.join(dir,'parser.cjs'),'module.exports = () => process.exit(37);');
  await assert.rejects(require(entry).run('demo','test.dem'),/37/);
});

test('Изолированный парсер передаёт ошибку из дочернего процесса',async()=>{
  await assert.rejects(run('replay',{start:0,end:-1,step:4}),/диапазон/);
  await assert.rejects(run('overlay',{steamid:'x'}),/SteamID/);
  await assert.rejects(run('unknown',{}),/Unknown parser task/);
});

test('Изолированный процесс завершается по отмене или тайм-ауту',async()=>{
  const controller=new AbortController();
  const task=run('demo','missing.dem',{signal:controller.signal});
  controller.abort();
  await assert.rejects(task,/Остановлено/);
  await assert.rejects(run('demo','missing.dem',{timeout:1,timeoutMessage:'deadline'}),/deadline/);
});
