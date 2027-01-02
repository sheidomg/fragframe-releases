'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {planPicks,clipWindow}=require('./model.cjs');
const {clipOptions,encode,verifyOutput}=require('./record.cjs');
const {createSession,publish}=require('./export.cjs');
const {defaults,validateCapture}=require('./capture.cjs');
const {outputSize}=require('./quality.js');
const [a,b,c]=['76561197960265729','76561197960265730','76561197960265731'];
const options={merge:true,pre:2,post:2};
const demo={players:[a,b,c].map((id,i)=>({id,name:'ABC'[i]})),events:[
  {tick:1024,round:1,attacker:a,victim:b},{tick:1024,round:1,attacker:a,victim:c},
  {tick:4000,round:2,attacker:a,victim:b}
]};
test('Victim POV tracks each victim separately, even at the same tick',()=>{
  const clips=planPicks(demo,[...demo.events,demo.events[0]],'kill','enemy',options);
  assert.deepEqual(clips.map(c=>[c.povName,c.killerName,c.start,c.end]),[
    ['B','A',896,1184],['C','A',896,1184],['B','A',3872,4160]]);
  for (const clip of clips) {
    assert(clip.victimView);
    assert.equal(clipOptions({...defaults,player:a},clip).player,clip.pov);
    assert.deepEqual(clipWindow(clip,demo,a),clip);
  }
  assert.deepEqual(planPicks(demo,[demo.events[1]],'kill','enemy',options),[clips[1]]);
  assert.deepEqual(planPicks(demo,demo.events,'death','player',options),clips);
  const normal=planPicks(demo,demo.events,'kill','player',options);
  assert.equal(normal.length,2);
  assert(normal[0].continuous);
  assert.equal(normal[0].pov,a);
  assert.equal(normal[0].end,1152);
  assert.equal(planPicks(demo,demo.events,'death','enemy',options)[0].pov,a);
});
test('Stretch is opt-in, leaves 16:9 and ultrawide alone, and keeps even dimensions',()=>{
  assert.equal(defaults.stretch169,false);
  assert.equal(outputSize({resolution:'1280x960'}),'1280x960');
  for(const [resolution,size] of [['1280x960','1920x1080'],['1920x1440','2560x1440'],
    ['1920x1080','1920x1080'],['2560x1080','2560x1080'],['960x720','1280x720']])
    assert.equal(outputSize({resolution,stretch169:true}),size);
  assert.throws(()=>validateCapture({...defaults,stretch169:'false'}));
});
const ffmpeg=path.resolve(__dirname,'../.runtime-dev/tools/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe');
test('1280x960 capture to square-pixel 16:9 clips and combined MP4, with audio',
  {skip:!fs.existsSync(ffmpeg)},async t=>{
  const output=fs.mkdtempSync(path.join(os.tmpdir(),'ff-wide-'));
  t.after(()=>fs.rmSync(output,{recursive:true,force:true}));
  const clips=[{start:256,end:288,round:1},{start:512,end:544,round:2,victimView:true,povName:'../Игрок:42?'}];
  const job={...defaults,output,ffmpeg,clips,map:'de_test',resolution:'1280x960',stretch169:true,
    encoder:'cpu',fps:30,captureFps:30,recordAudio:true};
  const session=await createSession(job), sources=[];
  for(const [i,clip] of clips.entries()){
    const dir=path.join(session.work,'clip_00'+(i+1));
    fs.mkdirSync(dir);
    execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=s=1280x960:r=30:d=0.5',
      '-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=0.5','-c:v','libx264','-preset','ultrafast','-c:a','aac',
      path.join(dir,'source.mp4')],{windowsHide:true});
    const partial=await encode({...job,watermark:i===0},dir,()=>{});
    const vr=await verifyOutput(job,partial,clip);
    const file=path.join(dir,'FragFrame.mp4');
    fs.renameSync(partial,file);
    sources.push({file,clip,frames:vr.frames,audio:true});
  }
  const videos=await publish(job,session,sources);
  assert.equal(videos.length,3);
  assert.equal(path.basename(videos[2]),'0002 - R02 - Clip - Victim POV - Игрок_42.mp4');
  for(const [i,file] of videos.entries()){
    const v=JSON.parse(execFileSync(path.join(path.dirname(ffmpeg),'ffprobe.exe'),[
      '-v','error','-show_streams','-of','json',file],{windowsHide:true})).streams;
    assert.deepEqual([v[0].width,v[0].height,v[0].sample_aspect_ratio,v[0].display_aspect_ratio,
      +v[0].nb_frames,v[1].codec_type],[1920,1080,'1:1','16:9',i?15:30,'audio']);
  }
  assert.equal(job.resolution,'1280x960');
});
