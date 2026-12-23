'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {normalize,fullRounds,clipWindow}=require('./model.cjs'),an=require('./analysis.cjs'),cap=require('./capture.cjs'),stream=require('./stream.cjs');
const A='76561198000000001',B='76561198000000002';
const demo=()=>{const d=normalize({map_name:'de_mirage'},[
  {tick:3000,attacker_steamid:A,attacker_name:'a',user_steamid:B,user_name:'b',total_rounds_played:0},
  {tick:4000,attacker_steamid:B,attacker_name:'b',user_steamid:A,user_name:'a',total_rounds_played:0},
  // гибель от бомбы: убийцы нет, но раунд для игрока закончился
  {tick:15000,attacker_steamid:null,user_steamid:A,user_name:'a',total_rounds_played:2}]);
  d.maxTick=30000;d.roundList=[{n:1,start:1000,freeze:2000,end:6000},{n:2,start:6400,freeze:7600,end:11000},{n:3,start:11300,freeze:12500,end:14900},{n:4,start:15100,freeze:16300,end:29950}];return d;};
test('весь матч: раунд от закупки до смерти, выживший до конца раунда',()=>{
  const r=fullRounds(demo(),A,{lead:5});
  assert.deepStrictEqual(r.map(c=>[c.round,c.start,c.end,c.kills,c.survived]),[[1,1680,4128,1,false],[2,7280,11192,0,true],[3,12180,15100,0,false],[4,15980,30000,0,true]]);
  assert.ok(r.every(c=>c.stream&&c.full&&c.pov===A));
  for(const c of r)assert.strictEqual(clipWindow(c,demo(),A),c);});
test('весь матч: выбор раундов, начало не раньше раунда, проверка ввода',()=>{
  assert.deepStrictEqual(fullRounds(demo(),A,{lead:20,rounds:[2]}).map(c=>c.start),[6400]);
  assert.throws(()=>fullRounds(demo(),A,{lead:21}));assert.throws(()=>fullRounds(demo(),'76561198000000009'));
  const d=demo();d.roundList[0].end=1500;assert.strictEqual(fullRounds(d,A)[0].round,2);});
test('раунды: рестарт после разминки не даёт конец раньше начала',()=>{
  const r=an.rounds([{event_name:'round_start',tick:100},{event_name:'round_freeze_end',tick:200,total_rounds_played:0},{event_name:'round_end',tick:900,total_rounds_played:0},
    {event_name:'round_start',tick:1000},{event_name:'round_freeze_end',tick:2000,total_rounds_played:0},{event_name:'round_end',tick:5000,total_rounds_played:1,winner:'T'}],9000);
  assert.deepStrictEqual(r.map(x=>[x.n,x.start,x.freeze,x.end,x.winner]),[[1,1000,2000,5000,'T']]);});
test('длинный клип: кадры идут в FFmpeg, короткий пишется как раньше',()=>{
  const o={...cap.defaults,resolution:'1440x1080',fps:60,captureFps:240,encoder:'nvenc'};
  const live=cap.captureCommands({...o,stream:true}),plain=cap.captureCommands(o);
  assert.ok(live.some(c=>c.startsWith('mirv_streams settings add ffmpeg FragFrameStream "')&&c.includes('h264_nvenc')));
  assert.ok(live.includes('mirv_streams settings edit FragFrameSampler settings FragFrameStream'));
  assert.ok(live.every(c=>!c.slice(c.indexOf('"')+1,-1).includes(';')));
  assert.ok(plain.includes('mirv_streams settings edit FragFrameSampler settings afxClassic')&&!plain.some(c=>/ffmpeg/.test(c)));
  assert.ok(cap.captureCommands({...o,stream:true,captureFps:60}).includes('mirv_streams settings edit afxDefault settings FragFrameStream'));
  assert.ok(cap.captureCommands({...o,stream:true,streamEngine:'cpu'}).some(c=>c.includes('libx264')));
  assert.strictEqual(stream.active({...o,stream:true,recordViewmodel:true}),false);
  // Консоль CS2 обрезает строку на 255 символах: команда FFmpeg теряла имя файла
  for(const e of ['nvenc','cpu'])for(const c of cap.captureCommands({...o,stream:true,encoder:e}).filter(c=>/FragFrame(Stream|Sampler)/.test(c)))assert.ok(c.length<240,c.length+' '+c);
  assert.ok(stream.estimate(o,{start:0,end:64*60})<3e9);});
test('ffmpeg.ini: путь с кириллицей, чужая рабочая настройка не меняется',()=>{
  const t=fs.mkdtempSync(path.join(os.tmpdir(),'ff-ini-'));try{
    const hl=path.join(t,'HLAE.exe'),ff=path.join(t,'Иван','ffmpeg.exe');fs.mkdirSync(path.dirname(ff));fs.writeFileSync(ff,'x');
    assert.strictEqual(stream.link(hl,ff),ff);const b=fs.readFileSync(path.join(t,'ffmpeg','ffmpeg.ini'));assert.deepStrictEqual([...b.subarray(0,2)],[255,254]);assert.ok(b.toString('utf16le').includes('Path='+ff));
    const other=path.join(t,'other.exe');fs.writeFileSync(other,'x');assert.strictEqual(stream.link(hl,other),ff);
    fs.rmSync(ff);assert.strictEqual(stream.link(hl,other),other);
  }finally{fs.rmSync(t,{recursive:true,force:true});}});
test('окно больше экрана: ждём подтверждения размера от игры',async()=>{
  const {gameWindow}=require('./record.cjs'),wait=()=>new Promise(r=>setTimeout(r,1));
  const run=async(reply,ms=200)=>{const out=['mirv_fragframe_window 1920 1440'],sent=[],logs=[];
    const ok=await gameWindow({send:c=>{sent.push(c);if(reply)out.push(reply);},lines:()=>out,resolution:'1920x1440',log:l=>logs.push(l),wait,ms});return {ok,sent,logs};};
  const good=await run('mirv_fragframe_window 1920 1440');assert.strictEqual(good.ok,true);assert.deepStrictEqual(good.sent,['mirv_fragframe_window 1920 1440']);
  // Старый ответ из журнала не считается подтверждением
  assert.strictEqual((await run('')).ok,false);
  const bad=await run('mirv_fragframe_window 1440 1080');assert.strictEqual(bad.ok,false);assert.match(bad.logs.at(-1),/1440x1080/);});
test('влажность не остаётся в общих настройках',()=>{
  const old={...cap.defaults,wetEnabled:true,weaponDrops:true,weaponFrost:true,wetCoverage:0.4,rainEnabled:true};const m=cap.migrateSurfaces(old);
  assert.deepStrictEqual([m.wetEnabled,m.weaponDrops,m.weaponFrost,m.wetCoverage,m.rainEnabled],[false,false,false,0.4,true]);
  assert.deepStrictEqual([cap.defaults.wetEnabled,cap.defaults.weaponDrops,cap.defaults.weaponFrost],[false,false,false]);
  const ui=fs.readFileSync(path.join(__dirname,'fragment-settings.js'),'utf8');
  assert.match(ui,/SURFACE_SWITCHES=\['wetEnabled','weaponDrops','weaponFrost'\]/);assert.match(ui,/!SURFACE_SWITCHES\.includes\(k\)/);});
