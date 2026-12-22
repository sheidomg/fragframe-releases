const a=require('node:assert/strict');
const c=require('./capture.cjs');
const {clipOptions}=require('./record.cjs');

// HUD: '' follows legacy boolean, explicit modes win
a.equal(c.hudModeOf({hudMode:'',hud:true}),'demo');
a.equal(c.hudModeOf({hudMode:'',hud:false}),'deathnotices');
const none=c.visualCommands({...c.defaults,hudMode:'none'});
a.ok(none.includes('cl_drawhud 0'));a.ok(none.includes('cl_draw_only_deathnotices 0'));
const dn=c.visualCommands({...c.defaults,hud:false});
a.ok(dn.includes('cl_drawhud 1'));a.ok(dn.includes('cl_draw_only_deathnotices 1'));

// Interface / record / visual commands
const v=c.visualCommands({...c.defaults,showXray:true,deathNoticeEnabled:true,deathNoticeSeconds:8.5,recordVoices:true,fov:100});
for(const x of ['spec_show_xray 1','mirv_deathmsg lifetime 8.5','tv_listen_voice_indices -1','tv_listen_voice_indices_h -1','mirv_fov 100'])a.ok(v.includes(x),x);
a.ok(c.visualCommands(c.defaults).includes('mirv_fov default'));
a.throws(()=>c.validateCapture({...c.defaults,fov:20}));
a.throws(()=>c.validateCapture({...c.defaults,deathNoticeSeconds:0}));
a.throws(()=>c.validateCapture({...c.defaults,hudMode:'bad'}));

// Override CFG: only "command value" lines, dangerous commands rejected
const cfg=c.visualCommands({...c.defaults,overrideCfgEnabled:true,overrideCfg:'// comment\ncl_showfps 0\r\n\nviewmodel_offset_x -2.5'});
a.deepEqual(cfg.slice(-2),['cl_showfps 0','viewmodel_offset_x -2.5']);
for(const bad of ['quit','cl_showfps 0; quit','exec evil','say "hi"','bind k kill','mirv_streams record end','demo_gototick 1','host_framerate 0','Playdemo x'])
  a.throws(()=>c.validateCapture({...c.defaults,overrideCfg:bad}),bad);
a.ok(!c.visualCommands({...c.defaults,overrideCfg:'cl_showfps 1'}).includes('cl_showfps 1'),'disabled cfg is not sent');

// Per-fragment overrides incl. motion blur capture fps
const o=clipOptions(c.defaults,{overrides:{captureFps:480,showXray:true,fps:120,game:'x'}});
a.equal(o.captureFps,480);a.equal(o.showXray,true);a.equal(o.fps,c.defaults.fps);a.equal(o.game,undefined);
a.throws(()=>clipOptions({...c.defaults,fps:120},{overrides:{captureFps:60}}));
a.equal(clipOptions(c.defaults,{overrides:{hud:false}}).hudMode,'');

// Presets
const p=c.sanitizePresets({' Мой пресет ':{showXray:true,fov:95,resolution:'640x480',game:'x'}});
a.deepEqual(p,{'Мой пресет':{showXray:true,fov:95}});
a.throws(()=>c.sanitizePresets({'x':{overrideCfg:'quit'}}));
a.throws(()=>c.sanitizePresets({'':{}}));
console.log('Fragment settings: HUD, X-Ray, death notices, voices, FOV, Override CFG, presets PASS');
