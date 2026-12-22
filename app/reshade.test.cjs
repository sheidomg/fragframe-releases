'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
const rs=require('./reshade.cjs'),cap=require('./capture.cjs');
test('reshade: когда нужен, валидация, пресет',()=>{
  assert.equal(rs.needed(cap.defaults),false);assert.equal(rs.needed({...cap.defaults,dof:'soft'}),true);assert.equal(rs.needed({...cap.defaults,rainEnabled:true}),true);
  assert.throws(()=>rs.validate({dof:'max'}));assert.throws(()=>rs.validate({fogEnabled:true,fogColor:'red',fogStart:1,fogEnd:2,fogOpacity:.5}));
  assert.throws(()=>rs.validate({fogEnabled:true,fogColor:'#ffffff',fogStart:500,fogEnd:100,fogOpacity:.5}));assert.throws(()=>cap.validateCapture({...cap.defaults,rainEnabled:true,rainIntensity:9}));
  const ini=rs.presetIni({...cap.defaults,wetEnabled:true,dof:'strong',dofNear:true,fogColor:'#ff0000'});
  assert.match(ini,/Techniques=FragFrame@FragFrame\.fx/);assert.match(ini,/FF_WetOn=1/);assert.match(ini,/FF_DofMode=3/);assert.match(ini,/FF_DofNear=1/);assert.match(ini,/FF_FogColor=1\.000000,0\.000000,0\.000000/);
  assert.match(rs.reshadeIni(),/DisabledAddons=Generic Depth/);assert.match(rs.reshadeIni(),/RESHADE_DEPTH_LINEARIZATION_FAR_PLANE=255/);
  for(const k of ['dof','rainEnabled','wetCoverage','lightningInterval','fogOpacity'])assert.ok(cap.keys.includes(k),k);});
test('reshade: папка готовится без изменения игры, аргументы HLAE',()=>{const st=rs.status();assert.ok(st.ok,st.error);
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'ffrs-'));const r=rs.prepare({...cap.defaults,rainEnabled:true},d);
  for(const f of ['dxgi.dll','ReShade_advancedfx.addon','ReShade.ini','FragFrame.ini','Shaders/FragFrame.fx','LICENSE-ReShade.txt'])assert.ok(fs.existsSync(path.join(d,f)),f);
  assert.deepEqual(r.args,['-hookDllPath',path.join(d,'dxgi.dll'),'-addEnv','RESHADE_BASE_PATH_OVERRIDE='+d]);
  const fx=fs.readFileSync(path.join(d,'Shaders','FragFrame.fx'),'utf8');for(const u of ['FF_RainOn','FF_WetCoverage','FF_LightningInterval','FF_FogEnd','FF_DofMode','FF_DofNear'])assert.ok(fx.includes(u),u);
  fs.rmSync(d,{recursive:true,force:true});});
