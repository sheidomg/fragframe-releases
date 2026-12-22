const a=require('node:assert/strict'),c=require('./capture.cjs');const j=c.importPreset(require('./preset.test.json'));a.equal(j.resolution,'1920x1440');a.equal(j.captureFps,900);a.equal(j.fps,60);a.equal(j.skyColor,'#85cfff');a.equal(j.smokeColorEnabled,false);a.equal(j.encoder,'nvenc');for(const fps of [60,120]){const k={...j,fps};const cmd=c.captureCommands(k);a.ok(cmd.includes('mirv_streams record fps 900'));a.ok(cmd.includes('mirv_streams settings edit FragFrameSampler fps '+fps));a.ok(cmd.includes('mirv_streams settings edit afxDefault settings FragFrameSampler'));}a.ok(c.visualCommands({...j,smokeColorEnabled:true}).includes('mirv_colors smokes t 167 161 154'));a.throws(()=>c.validateCapture({...j,skyMaterial:'materials/a;quit.vmat_c'}));a.throws(()=>c.validateCapture({...j,captureFps:30}));console.log('Real preset mapping; 900 -> 60/120 commands; smoke color; validation PASS');
{// радар demo HUD: круглый по умолчанию, квадратный, выключен; без плеера демки
  const r=m=>c.visualCommands({...c.defaults,radarMode:m});
  a.ok(r('round').includes('cl_radar_square_when_spectating 0'));a.ok(r('round').includes('demo_ui_mode 0'));
  a.ok(r('square').includes('cl_radar_square_always 1'));a.ok(r('off').includes('cl_drawhud_force_radar -1'));
  a.throws(()=>r('round; quit'));}
{// mirv_pov: переключатели и голоса
  const p=c.povCommands({...c.defaults,povRadio:false,povBuymenu:true,recordVoices:true,povVoice:'all'});
  a.equal(p[0],'mirv_pov 0');a.ok(p.includes('mirv_pov_debug_feature radio 0'));a.ok(p.includes('mirv_pov_buymenu 1'));a.ok(p.includes('mirv_pov_voice all'));
  a.ok(c.povCommands({...c.defaults,recordVoices:false}).includes('mirv_pov_voice off'));
  const old={...c.defaults};for(const k of Object.keys(old))if(k.startsWith('pov'))delete old[k];c.validateCapture(old);a.ok(c.povCommands(old).includes('mirv_pov_voice off'));
  a.throws(()=>c.validateCapture({...c.defaults,povRadio:'1'}));}
