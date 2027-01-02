'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {defaults,visualCommands,pickFragment}=require('./capture.cjs');
const {scriptReady,killerFilter,clipOptions}=require('./record.cjs');
const {verify,digest}=require('./integrity.cjs');
const {loginUrl}=require('./account.cjs');

test('Compact HUD is opt-in and resets between different clips',()=>{
  const compact=pickFragment({compactHud:true});
  assert.equal(compact.compactHud,true);
  assert(visualCommands({...defaults,...compact}).includes('hud_scaling 0.75'));
  assert(visualCommands({...defaults,anyCompactHud:true}).includes('hud_scaling 1'));
  assert(!visualCommands(defaults).some(c=>c.startsWith('hud_scaling ')));
});
test('Script ready accepts a log prefix and ignores a printed command',()=>{
  assert(scriptReady(['[Console] FRAGFRAME_SCRIPT_READY']));
  assert(!scriptReady(['echo FRAGFRAME_SCRIPT_READY']));
});
test('Steam login requires HTTPS and exact trusted origins and callbacks',()=>{
  const base='https://app.example';
  for(const url of ['https://steamcommunity.com/openid/login',base+'/auth/steam/callback?state=test',base+'/auth/done#ok'])
    assert(loginUrl(url,base));
  for(const url of ['http://steamcommunity.com','https://steamcommunity.com.example','https://user@steamcommunity.com','https://steamcommunity.com:444/',base+'/other','file:///test','invalid'])
    assert(!loginUrl(url,base));
  assert(!require('./matches.cjs').STEAM.startsWith('persist:'));
});
const victim={pov:'76561198000000001',killer:'76561198000000002',killerName:'Иван',victimView:true,eventTicks:[192],start:64,end:352};
test('Killer caption respects hidden HUD, POV and player name overrides',()=>{
  const opt=o=>clipOptions({...defaults,hudMode:'deathnotices',...o},victim);
  assert.equal(clipOptions({...defaults,povHud:true,hudMode:'demo'},victim).killerCard,undefined);
  assert.deepEqual(opt({playerNames:{[victim.killer]:'Имя'}}).killerCard,{death:2,tail:2.5,name:'Имя'});
  assert.equal(opt({povDeathFeedback:false}).killerCard,undefined);
  assert.equal(opt({hudMode:'none'}).killerCard,undefined);
  assert.equal(clipOptions(defaults,{...victim,victimView:false}).killerCard,undefined);
  assert.equal(killerFilter({killerCard:{name:"';%[]:",death:1,tail:1}}),'');
});
const ff=path.resolve(__dirname,'../.runtime-dev/tools/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe');
test('FFmpeg displays the killer only after death and until the last frame',{skip:!fs.existsSync(ff)},()=>{
  const filter=killerFilter(clipOptions({...defaults,hudMode:'deathnotices'},victim));
  const buf=require('node:child_process').execFileSync(ff,['-v','error','-f','lavfi','-i','color=c=black:s=640x360:r=10:d=4.5','-vf',filter,'-pix_fmt','gray','-f','rawvideo','pipe:1'],{windowsHide:true,maxBuffer:16000000});
  const size=640*360;
  assert.equal(buf.length,45*size);
  assert(!buf.subarray(0,25*size).some(p=>p>200));
  assert(buf.subarray(27*size,28*size).some(p=>p>200));
  assert(buf.subarray(-size).some(p=>p>200));
});
test('Signed file list rejects modified files, fake signature and copied installation',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ff-guard-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const root=path.join(tmp,'studio'),res=path.join(root,'resources'),install=path.join(tmp,'FragFrameStudio','installations');
  fs.mkdirSync(path.join(res,'app'),{recursive:true});fs.mkdirSync(install,{recursive:true});
  const files={},id='a'.repeat(32);
  for(const name of ['app/package.json','app/main.cjs','app/preload.cjs','app/account.cjs','app/license.cjs']){
    const file=path.join(res,name);fs.writeFileSync(file,'original');files[name]=digest(file);
  }
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const key=publicKey.export({format:'der',type:'spki'}).toString('base64');
  const signature=crypto.sign(null,Buffer.from(JSON.stringify(files)),privateKey).toString('base64');
  const manifest=path.join(res,'integrity.json');
  fs.writeFileSync(manifest,JSON.stringify({files,signature}));
  fs.writeFileSync(path.join(res,'install.id'),id);
  fs.writeFileSync(path.join(install,id),root);
  assert(verify(root,tmp,key));
  fs.writeFileSync(path.join(install,id),tmp);
  assert.throws(()=>verify(root,tmp,key),/moved/);
  fs.writeFileSync(path.join(install,id),root);
  fs.writeFileSync(path.join(res,'app/main.cjs'),'modified');
  assert.throws(()=>verify(root,tmp,key),/integrity/);
  fs.writeFileSync(manifest,JSON.stringify({files,signature:''}));
  assert.throws(()=>verify(root,tmp,key),/signature/);
});
