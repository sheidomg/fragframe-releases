'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto');
const U=require('./updater.cjs');const privF=path.join(__dirname,'..','server','secrets','sign-private.b64');const priv=fs.existsSync(privF)?fs.readFileSync(privF,'utf8'):null;
test('updater: подпись манифеста и сравнение версий',{skip:!priv&&'нет server/secrets'},()=>{
  const m=U.signManifest({version:'1.0.1',url:'https://example.com/a.exe',size:2e6,sha256:'a'.repeat(64),notes:'fix'},priv);assert.equal(U.verifyManifest(m).version,'1.0.1');
  assert.throws(()=>U.verifyManifest({...m,url:'https://evil.example/a.exe'}),/Подпись/);assert.throws(()=>U.verifyManifest({...m,size:3e6}),/Подпись/);
  assert.throws(()=>U.verifyManifest({...m,url:'http://example.com/a.exe'}),/HTTPS/);assert.throws(()=>U.verifyManifest({...m,version:'1.0'}),/версия/);
  const fake=crypto.generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'der'}).toString('base64');assert.throws(()=>U.verifyManifest(U.signManifest({version:'9.0.0',url:'https://x.y/a.exe',size:2e6,sha256:'b'.repeat(64)},fake)),/Подпись/);
  assert.ok(U.cmp('1.0.10','1.0.9')>0);assert.ok(U.cmp('1.0.0','1.0.0')===0);assert.ok(U.cmp('0.9.9','1.0.0')<0);});
test('updater: загрузка, проверка SHA-256, установка только после проверки',{skip:!priv&&'нет server/secrets'},async()=>{
  const data=crypto.randomBytes(1500000),sha=crypto.createHash('sha256').update(data).digest('hex');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ffupd-'));
  let spawned=null,quitted=false,serve=data;const man=U.signManifest({version:'1.0.1',url:'https://dl.example/FragFrame-Setup-1.0.1.exe',size:data.length,sha256:sha},priv);const orig=global.fetch;
  if(!U.CONFIGURED)assert.equal((await U.create({current:'1.0.0',tmpDir:tmp,spawn:()=>{},quit:()=>{},busy:()=>false}).check()).status,'off');
  global.fetch=async()=>new Response(serve);
  try{
    const y=U.create({current:'1.0.0',tmpDir:tmp,spawn:f=>spawned=f,quit:()=>quitted=true,busy:()=>false,initial:{status:'available',manifest:man,version:'1.0.1'}});
    let r=await y.download();assert.equal(r.status,'ready',r.error);y.install();assert.ok(spawned.endsWith('FragFrame-Setup-1.0.1.exe'));assert.equal(quitted,true);
    serve=Buffer.concat([data.subarray(0,1000),Buffer.alloc(data.length-1000)]);const z=U.create({current:'1.0.0',tmpDir:tmp,spawn:()=>{},quit:()=>{},busy:()=>false,initial:{status:'available',manifest:man,version:'1.0.1'}});
    r=await z.download();assert.equal(r.status,'available');assert.match(r.error,/Контрольная сумма/);assert.throws(()=>z.install(),/не скачано/);
    const busy=U.create({current:'1.0.0',tmpDir:tmp,spawn:()=>{},quit:()=>{},busy:()=>true,initial:{status:'available',manifest:man,version:'1.0.1'}});serve=data;await busy.download();assert.throws(()=>busy.install(),/записи/);
  }finally{global.fetch=orig;fs.rmSync(tmp,{recursive:true,force:true});}});
