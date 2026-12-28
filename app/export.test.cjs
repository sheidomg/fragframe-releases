'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const {plan}=require('./model.cjs');
const {mapFolder,createSession,slices,publish}=require('./export.cjs');
const ffmpeg=path.resolve(__dirname,'../.runtime-dev/tools/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe');

test('Папка ограничена именем карты, даже для недоверенного заголовка',()=>{
  assert.equal(mapFolder('workshop/123/de_mirage.vpk'),'de_mirage');
  assert.equal(mapFolder('..\\..\\CON'),'Unknown');
  assert.equal(mapFolder('../..'),'Unknown');
  assert.equal(mapFolder('de_ancient'),'de_ancient');
});
test('Серия выходит целиком, старые задания без признака серии сохраняют отдельные интервалы',()=>{
  const [clip]=plan([{round:2,tick:640},{round:2,tick:672}],{pre:1,post:1,merge:true,trackEvents:true});
  assert.deepEqual(clip.eventWindows,[[576,704],[608,736]]);
  assert.deepEqual(slices({clip,frames:105},60),[{tick:640,first:0,last:105}]);
  const legacy={...clip,continuous:undefined};
  assert.deepEqual(slices({clip:legacy,frames:105},60),[{tick:640,first:0,last:105},{tick:672,first:30,last:105}]);
  assert.throws(()=>slices({clip:legacy,frames:90},60),/событие/);
  assert.deepEqual(slices({clip:{},frames:45},60),[{first:0,last:45}]);
});
test('FFmpeg собирает один общий ролик и отдельные события, включая фрагмент без звука',async t=>{
  const output=await fs.mkdtemp(path.join(os.tmpdir(),'ff-export-'));
  t.after(()=>fs.rm(output,{recursive:true,force:true}));
  const job={output,map:'de_mirage',fps:60,resolution:'320x180',ffmpeg,combine:true,clips:[
    {round:2,start:0,end:128,eventTicks:[32,96],eventWindows:[[0,64],[64,128]]},
    {round:5,start:0,end:128,eventTicks:[32]}
  ]};
  const session=await createSession(job);
  assert.notEqual((await createSession(job)).folder,session.folder);
  const sources=[];
  for(const [i,clip] of job.clips.entries()){
    const file=path.join(session.work,'clip_00'+(i+1),'FragFrame.mp4');
    await fs.mkdir(path.dirname(file));
    execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=60:d=2',
      ...(i?[]:['-f','lavfi','-i','sine=sample_rate=48000:d=2','-ac','2','-c:a','aac']),
      '-c:v','libx264',file],{windowsHide:true});
    sources.push({file,clip,frames:120,audio:i===0});
  }
  const videos=await publish(job,session,sources);
  assert.deepEqual(videos.map(f=>path.basename(f)),['0000 - de_mirage - Full.mp4','0001 - R02 - T32.mp4',
    '0002 - R02 - T96.mp4','0003 - R05 - T32.mp4']);
  const partial=await publish(job,await createSession(job),[sources[1]]);
  assert.match(partial[0],/Partial\.mp4$/);
  const separate=await publish({...job,combine:false},await createSession(job),[sources[1]]);
  assert.equal(separate.length,1);
  assert.equal((await fs.stat(separate[0])).size,(await fs.stat(sources[1].file)).size);
  const series={...sources[0],clip:{...sources[0].clip,continuous:true}};
  const grouped=await publish({...job,combine:false},await createSession(job),[series]);
  assert.equal(grouped.length,1);
  assert.deepEqual(await fs.readFile(grouped[0]),await fs.readFile(series.file));
  await assert.rejects(publish(job,await createSession(job),sources,AbortSignal.abort()),{name:'AbortError'});
});
