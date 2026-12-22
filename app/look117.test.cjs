'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cap=require('./capture.cjs'),kv=require('./kv3.cjs'),sky=require('./skytex.cjs'),gfx=require('./graphics.cjs'),{planClip}=require('./timeline.cjs');
const id='76561198386265483';
test('Чат скрыт, в килл-фиде только записываемый игрок',()=>{
  const on=cap.visualCommands({...cap.defaults,player:id});
  for(const c of ['tv_nochat 1','mirv_panorama panelStyle panelId=HudChat opacity=0','mirv_panorama panelStyle panelId=Status opacity=0','mirv_pov_killfeed_only '+id])assert.ok(on.includes(c),c);
  const off=cap.visualCommands({...cap.defaults,player:id,clearChat:false,killfeedOnlyPlayer:false});
  for(const c of ['tv_nochat 0','mirv_panorama panelStyle panelId=Status opacity=1','mirv_pov_killfeed_only 0','mirv_deathmsg filter clear'])assert.ok(off.includes(c),c);
  assert.ok(!off.some(c=>c.startsWith('mirv_deathmsg filter add')));
  const plan=planClip({start:1000,end:1100},id,'FRAGFRAME_ab',900,{pov:true,hideChat:true});
  assert.ok(plan.actions.some(a=>a.tick===996&&a.cmd==='mirv_panorama panelStyle panelId=Status opacity=0'));
});
test('Размытие не оставляет следа прошлых кадров',()=>{
  const cmd=e=>cap.captureCommands({...cap.defaults,fps:60,captureFps:900,exposure:e});
  assert.ok(cmd(0.5).some(c=>c.endsWith('exposure 0.5'))&&cmd(0.5).some(c=>c.endsWith('strength 1')));
  assert.ok(cmd(2).some(c=>c.endsWith('exposure 1'))&&cmd(2).some(c=>c.endsWith('strength 1')));
});
test('Старые настройки и очередь получают новые значения, своя экспозиция остаётся',()=>{
  const j=cap.migrateJob({exposure:0.7,clearChat:false,clips:[{overrides:{exposure:0.4,clearChat:false}},{start:1}]});
  assert.deepEqual([j.exposure,j.clearChat,j.killfeedOnlyPlayer],[cap.defaults.exposure,true,true]);
  assert.deepEqual(j.clips,[{overrides:{exposure:0.4,clearChat:true,killfeedOnlyPlayer:true}},{start:1}]);
  const own={killfeedOnlyPlayer:false,clearChat:false,exposure:1.5,crf:12,qualityNvenc:10};const next=cap.migrateJob(own);
  assert.deepEqual([next.killfeedOnlyPlayer,next.clearChat,next.exposure,next.crf,next.qualityNvenc],[false,false,1,cap.defaults.crf,10]);
  assert.equal(cap.migrateJob(next),next);
});
test('Материал неба ссылается на текстуру как на ресурс, старый файл чинится один раз',t=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'ff-sky-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
  const good=sky.buildVmat('materials/fragframe_sky/a.vmat','materials/fragframe_sky/a_env.vtex'),f=path.join(d,'a.vmat_c');
  const plain=kv.resource;kv.resource=v=>v;let old;try{old=sky.buildVmat('materials/fragframe_sky/a.vmat','materials/fragframe_sky/a_env.vtex');}finally{kv.resource=plain;}
  assert.ok(!old.equals(good));fs.writeFileSync(f,old);
  assert.equal(sky.repairVmat(f),true);assert.ok(fs.readFileSync(f).equals(good));assert.equal(sky.repairVmat(f),false);
});
test('Графика для записи: видеокарта пользователя, высокое качество, размер ролика',t=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'ff-gfx-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
  assert.equal(gfx.prepare(path.join(d,'empty'),'1440x1080',path.join(d,'steam')),false);
  const src=path.join(d,'steam','userdata','1','730','local','cfg');fs.mkdirSync(src,{recursive:true});
  fs.writeFileSync(path.join(src,'cs2_video.txt'),'"video.cfg"\n{\n\t"DeviceID"\t\t"10401"\n\t"Autoconfig"\t\t"2"\n\t"setting.msaa_samples"\t\t"0"\n\t"setting.defaultres"\t\t"1280"\n}\n');
  assert.equal(gfx.prepare(path.join(d,'usr'),'1440x1080',path.join(d,'steam')),true);
  const out=fs.readFileSync(path.join(d,'usr','cfg','cs2_video.txt'),'utf8');
  for(const s of ['"DeviceID"\t\t"10401"','"Autoconfig"\t\t"0"','msaa_samples"\t\t"8"','defaultres"\t\t"1440"'])assert.ok(out.includes(s),s);
});
