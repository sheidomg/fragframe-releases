'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');const T=require('./telemetry.cjs');
test('telemetry: анонимно, без путей/SteamID/ключей, выключается',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fft-'));const sent=[];let on=true;
  const t=T.create({dir,server:'https://x.example',version:'1.0.0',enabled:()=>on,fetchImpl:async(u,o)=>{sent.push([u,JSON.parse(o.body)]);return {ok:true};}});
  assert.ok(await t.send('render.failed',{clips:3,ok:1,failed:2,stage:'seek.begin',error:'Нет файла C:\\Users\\Вася\\demo.dem игрок 76561198000000001 FF1.abc.def a@b.ru',res:'1920x1440',fps:60}));
  const [u,b]=sent[0];assert.equal(u,'https://x.example/t');assert.match(b.install,/^[0-9a-f]{32}$/);assert.equal(b.error,'Нет файла <path> игрок <steamid> <key> <email>');assert.equal(b.ok,1);
  assert.equal(T.create({dir,server:'https://x.example',version:'1'}).installId(),b.install);
  on=false;assert.equal(await t.send('app.start'),false);assert.equal(sent.length,1);
  assert.equal(await T.create({dir,server:'',version:'1',fetchImpl:()=>{throw 1}}).send('app.start'),false);assert.throws(()=>t.build('evil'));fs.rmSync(dir,{recursive:true,force:true});});
