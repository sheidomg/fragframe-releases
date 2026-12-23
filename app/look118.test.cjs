'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const cap=require('./capture.cjs'),radar=require('./radar.cjs'),quality=require('./quality.js'),mat=require('./materials.cjs');
test('Радар: свои масштаб и вид, профиль игрока важнее',()=>{
  const c=radar.commands({...cap.defaults,player:'0'});
  for(const x of ['cl_radar_scale 0.4','cl_hud_radar_scale 1','cl_radar_rotate 1','cl_radar_always_centered 0'])assert.ok(c.includes(x),x);
  assert.ok(radar.commands({...cap.defaults,radarMode:'square',radarScale:0.3}).includes('cl_radar_scale 0.3'));
  assert.deepEqual(radar.commands({...cap.defaults,radarMode:'off'})[0],'cl_drawhud_force_radar -1');
  assert.throws(()=>cap.validateCapture({...cap.defaults,radarScale:2}),/Радар/);
});
test('Видеокарта: потолок битрейта поднят, запасной набор без новых режимов',()=>{
  const a=['-y',...quality.args({encoder:'nvenc',crf:8}),...quality.COLOR,'out.mp4'],b=quality.fallback({encoder:'nvenc'},a);
  assert.equal(a[a.indexOf('-maxrate')+1],'240M');
  for(const x of ['-multipass','-tune','-spatial-aq','-maxrate','-bufsize'])assert.ok(!b.includes(x),x);
  assert.deepEqual([b[0],b.at(-1),b[b.indexOf('-cq')+1],b[b.indexOf('-colorspace')+1]],['-y','out.mp4','8','bt709']);
  assert.equal(quality.fallback({encoder:'cpu'},a),null);
});
test('Поверхности: команда только по надобности, скорость капель меняется',()=>{
  const scene=require('./scene.cjs'),on={...cap.defaults,weaponDrops:true,weaponWetness:0.6},rain=o=>cap.visualCommands(o).filter(c=>c.startsWith('mirv_fragframe_rain'));
  assert.deepEqual(rain(on),['mirv_fragframe_rain 0.6 0.417 0 1.25 0']);
  assert.deepEqual(rain({...on,weaponWetness:2,weaponDropSpeed:0}),['mirv_fragframe_rain 1 0 0 1.25 0']);
  assert.deepEqual(rain({...on,weaponDropSpeed:3,weaponDry:1,weaponRain:2.5,weaponFrost:true}),['mirv_fragframe_rain 0.6 1 1 2.5 1']);
  assert.deepEqual(rain({...cap.defaults,weaponFrost:true}),['mirv_fragframe_rain 0 0 0 0 1']);
  assert.deepEqual(rain(cap.defaults),[]);
  assert.deepEqual(rain({...cap.defaults,anySurfaces:true}),['mirv_fragframe_rain 0 0 0 0 0']);
  assert.deepEqual(scene.flags([cap.defaults,on]),{anySurfaces:true,anyFoliage:false,anyMotion:false,anySnow:false});
  assert.equal(mat.enabled(on),false);assert.deepEqual(mat.layers(on),[]);
  assert.throws(()=>cap.validateCapture({...on,weaponWetness:3}),/Влажность/);
  assert.throws(()=>cap.validateCapture({...on,weaponDropSpeed:4}),/капель/);
});
test('Листва и движение камеры: по умолчанию как в игре',()=>{
  const v=o=>cap.visualCommands({...cap.defaults,...o}),has=(o,re)=>v(o).filter(c=>re.test(c));
  assert.deepEqual(has({},/wind|motion/),[]);
  assert.deepEqual(has({foliageEnabled:true,foliageStrength:20},/wind/),['r_world_wind_strength 80']);
  assert.deepEqual(has({anyFoliage:true},/wind/),['r_world_wind_strength 40']);
  assert.deepEqual(has({smoothView:true},/motion/),['mirv_fragframe_motion 1 0.7 0 0 0 0 0 0 0']);
  assert.deepEqual(has({weaponRecoil:true,weaponRecoilStyle:'sharp'},/motion/),['mirv_fragframe_motion 0 0 0 0 0 0 2 1 0.2']);
  assert.deepEqual(has({anyMotion:true,anySnow:false},/motion/),['mirv_fragframe_motion 0 0 0 0 0 0 0 0 0']);
  assert.throws(()=>cap.validateCapture({...cap.defaults,weaponRecoilStyle:'x'}),/стиль/);
});
test('Снег: частицы CS2 вместо рисунка поверх кадра',()=>{
  const cap=require('./capture.cjs'),scene=require('./scene.cjs'),rs=require('./reshade.cjs');
  const o={...cap.defaults,rainEnabled:true,rainKind:'snow'},cmd=x=>cap.visualCommands(x).filter(c=>/fragframe_snow/.test(c));
  assert.deepEqual(cmd(o),['mirv_fragframe_snow 3']);
  assert.deepEqual(cmd(cap.defaults),[]);
  assert.deepEqual(cmd({...cap.defaults,anySnow:true}),['mirv_fragframe_snow 0']);
  assert.deepEqual(cmd({...o,rainKind:'rain'}),[]);
  assert.equal(scene.needed(o),true);assert.equal(rs.needed(o),false);assert.equal(rs.needed({...o,rainKind:'rain'}),true);
  assert.ok(!/snow/i.test(require('node:fs').readFileSync(require('node:path').join(__dirname,'reshade','FragFrame.fx'),'utf8')));
  assert.throws(()=>cap.validateCapture({...o,snowLayers:9}),/Слои/);
});
test('Окно настроек знает каждый новый ключ',()=>{
  const text=require('node:fs').readFileSync(require('node:path').join(__dirname,'fragment-settings.js'),'utf8');
  for(const k of [...Object.keys(require('./scene.cjs').defaults),'rainKind','worldColor','worldColorEnabled','worldColorIntensity'])assert.ok(text.match(RegExp('\\b'+k+'\\b','g'))?.length>1,k);
});
test('Аватарки игроков в муте: список только читается, берутся из кеша',()=>{
  const fs=require('node:fs'),path=require('node:path'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ff-mute-')),A='76561198386265483',B='76561198000000001';
  try{const ban=path.join(dir,'userdata','1','730','remote');fs.mkdirSync(ban,{recursive:true});fs.mkdirSync(path.join(dir,'ava'));
    const f=path.join(ban,'voice_ban.dt'),text='{ m = [ { steamid = '+A+' }, { steamid = '+B+' } ] }';fs.writeFileSync(f,text);fs.writeFileSync(path.join(dir,'ava',A+'.jpg'),'x');
    const {muted}=require('./avatars.cjs');
    assert.deepEqual(muted({dir:path.join(dir,'ava'),steam:dir}),[{id:A,file:path.join(dir,'ava',A+'.jpg')}]);
    assert.equal(fs.readFileSync(f,'utf8'),text);
    assert.deepEqual(muted({dir:path.join(dir,'ava'),steam:path.join(dir,'нет')}),[]);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Скриншоты карт: номера по порядку, чужие файлы не берутся',()=>{
  const D='panorama/images/map_icons/screenshots/720p/';
  assert.deepEqual(require('./mapshots.cjs').group([D+'de_nuke_2_png.vtex_c',D+'de_nuke_png.vtex_c',D+'lobby_mapveto_png.vtex_c','x/de_a_png.vtex_c',D+'de_ancient_night_1_png.vtex_c']),
    [{id:'de_ancient_night',files:[D+'de_ancient_night_1_png.vtex_c']},{id:'de_nuke',files:[D+'de_nuke_png.vtex_c',D+'de_nuke_2_png.vtex_c']}]);
});
test('Снег: свой эффект частиц кладётся в ресурсы HLAE и читается обратно',()=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),snow=require('./snow.cjs'),kv=require('./kv3.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ff-snow-'));try{
    const files=snow.install(path.join(dir,'HLAE.exe'));
    assert.deepEqual(files.map(f=>path.relative(dir,f).replaceAll('\\','/')),['snow','snow_far'].map(n=>'resources/AfxHookSource2/cs2/particles/fragframe/'+n+'.vpcf_c'));
    for(const f of files){const r=kv.readResource(fs.readFileSync(f));assert.deepEqual(r.blocks.map(b=>b.type),['RERL','DATA']);
      assert.equal(kv.readRERL(r.blocks[0].data)[0].name,snow.TEXTURE);assert.equal(kv.readKV3(r.blocks[1].data).root._class,'CParticleSystemDefinition');}
    const t=fs.statSync(files[0]).mtimeMs;snow.install(path.join(dir,'HLAE.exe'));assert.equal(fs.statSync(files[0]).mtimeMs,t);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
