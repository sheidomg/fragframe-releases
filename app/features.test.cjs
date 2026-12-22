'use strict';
// Ассисты, Panorama, viewmodel отдельно, камера гранат: команды, проверка входных данных, кодирование слоя viewmodel.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process');
const cap=require('./capture.cjs'),{planClip}=require('./timeline.cjs'),R=require('./record.cjs');
const ff=path.join(__dirname,'..','.runtime-dev','tools','ffmpeg-master-latest-win64-gpl-shared','bin','ffmpeg.exe');
const base={...cap.defaults,resolution:'1920x1440',fps:60,captureFps:60};
test('команды: ассисты и Panorama',()=>{let c=cap.visualCommands({...base});assert.ok(c.includes('mp_display_kill_assists 1'));assert.ok(!c.some(x=>/panorama_/.test(x)));
  c=cap.visualCommands({...base,showAssists:false,panoramaNoBlur:true});assert.ok(c.includes('mp_display_kill_assists 0'));assert.ok(c.indexOf('mirv_cvar_unhide_all')<c.indexOf('panorama_disable_blur 1'));assert.ok(c.includes('panorama_disable_draw_text_shadow 0'));
  // другой клип того же задания без опции — значения возвращаются
  c=cap.visualCommands({...base,anyPanorama:true});assert.ok(c.includes('panorama_disable_blur 0'));
  assert.throws(()=>cap.visualCommands({...base,showAssists:'1; quit'}),/флаг/);assert.throws(()=>cap.visualCommands({...base,nadeCamDistance:5}),/Камера гранат/);});
test('команды: viewmodel отдельным потоком',()=>{const c=cap.captureCommands?cap.captureCommands({...base,recordViewmodel:true,anyViewmodel:true}):null;if(!c)return;
  assert.ok(c.includes('mirv_streams remove ffviewmodel'));assert.ok(c.includes('mirv_streams add viewModelMatte ffviewmodel'));});
test('таймлайн: камера гранат',()=>{const c={start:5000,end:5600,nades:[{t:5100,d:5200},{t:5590,d:5700},{t:'x',d:1}]};
  const p=planClip(c,'76561198000000003','FRAGFRAME_ab',60,{nadeCam:{distance:120,height:25,smooth:0.3,fov:90}});const at=t=>p.actions.filter(a=>a.tick===t).map(a=>a.cmd).join(' | ');
  assert.match(at(5104),/dt2_cam enabled 1/);assert.match(at(5232),/dt2_cam enabled 0/);assert.match(at(5594),/dt2_cam enabled 1/);assert.match(at(5599),/dt2_cam enabled 0/);
  assert.ok(p.actions.some(a=>/dt2_calc handle add ff_p player 76561198000000003/.test(a.cmd)&&/follow ff_nade 120 25/.test(a.cmd)));assert.match(at(5600),/dt2_cam enabled 0/);
  assert.ok(!planClip(c,'76561198000000003','FRAGFRAME_ab',60).actions.some(a=>/dt2_/.test(a.cmd)));
  assert.throws(()=>planClip(c,'76561198000000003','FRAGFRAME_ab',60,{nadeCam:{distance:'1;quit',height:1,smooth:0,fov:90}}),/grenade/);});
test('viewmodel: TGA с альфой → ProRes 4444 с тем же числом кадров',async()=>{if(!fs.existsSync(ff))return;const d=fs.mkdtempSync(path.join(os.tmpdir(),'vm-'));const vm=path.join(d,'take0000','ffviewmodel');fs.mkdirSync(vm,{recursive:true});
  cp.execFileSync(ff,['-loglevel','error','-f','lavfi','-i','testsrc2=s=320x240:r=60:d=1,format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=if(gt(X\\,160)\\,255\\,0)',path.join(vm,'%05d.tga')]);
  const logs=[];await assert.rejects(R.encodeViewmodel({ffmpeg:ff,fps:60,resolution:'640x480'},d,()=>{},undefined,60),/320x240 вместо 640x480/);
  const out=await R.encodeViewmodel({ffmpeg:ff,fps:60,resolution:'320x240'},d,m=>logs.push(m),undefined,60);
  const v=await R.probe({ffmpeg:ff},out);assert.equal(v.frames,60);assert.equal(v.width,320);assert.ok(v.alpha,'альфа-канал сохранён');assert.ok(!logs.some(l=>/Предупреждение/.test(l)),logs.join('\n'));fs.rmSync(d,{recursive:true,force:true});});
test('цвет POV HUD: команды и проверка',()=>{const pov=o=>cap.povCommands({...base,...o});const vis=o=>cap.visualCommands({...base,...o});
  assert.ok(pov({}).includes('mirv_pov_hud_color setting'));assert.ok(vis({}).includes('cl_hud_color 8'));{const old={...base};delete old.povHudColor;assert.ok(cap.visualCommands(old).includes('cl_hud_color 8'));assert.ok(cap.povCommands(old).includes('mirv_pov_hud_color setting'));}
  assert.ok(pov({povHudColor:0}).includes('mirv_pov_hud_color player'));assert.ok(vis({povHudColor:0}).includes('cl_hud_color 0'));
  assert.ok(vis({povHudColor:6}).includes('cl_hud_color 6'));assert.ok(!vis({hudMode:'deathnotices'}).some(x=>/cl_hud_color/.test(x)));
  assert.throws(()=>vis({povHudColor:'1; quit'}),/Цвет HUD/);assert.throws(()=>vis({povHudColor:11}),/Цвет HUD/);});
