'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {room,replayFolder,recent,STEAM}=require('./matches.cjs');
const {unpack}=require('./faceit.cjs');
const {create}=require('./account.cjs');

async function tmp(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ff-premier-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 return dir;
}
test('Premier: файлы CS2 и загрузки, без чужих архивов и незавершённых файлов',async t=>{
 const downloads=await tmp(t),game=path.join(downloads,'game','bin','win64','cs2.exe');
 const dir=replayFolder(game);
 assert.equal(dir,path.join(downloads,'game','csgo','replays'));
 await fs.mkdir(dir,{recursive:true});
 for(const name of ['test.dem.bz2','bad.bz2','test.dem.crdownload','1-abcdef03-demo.dem.zst'])await fs.writeFile(path.join(downloads,name),'x');
 await fs.writeFile(path.join(dir,'match730_123.dem'),'x');
 assert.deepEqual((await recent({downloads,game})).map(r=>r.name).sort(),['match730_123.dem','test.dem.bz2']);
});
test('Premier: многоблочная BZ2, контроль целостности и очистка неполного файла',async t=>{
 const dir=await tmp(t), file=path.join(dir,'match.dem.bz2');
 const archive=Buffer.from('QlpoOTFBWSZTWbHD+7oEk9pOAEAAEAAeAkgAIABQgyYgKVR6mj1OtFKoiNzFJVER579m7UlURH5igrJMprOAYhIyAAARHAAgABAAEABAAEFKaDMaOjR4u5IpwoSFHbfzYA==','base64');
 await fs.writeFile(file,archive);
 const [a,b]=await Promise.all([unpack(file,dir),unpack(file,dir)]);
 assert.equal(a,b);
 assert.deepEqual(await fs.readFile(a),Buffer.from('PBDEMS2\0'+'CS2'.repeat(300000)));
 await fs.writeFile(file,archive.subarray(0,40));
 await assert.rejects(unpack(file,dir),/распаковать/);
 assert.equal((await fs.readdir(dir)).some(f=>f.endsWith('.part')),false);
});
test('FACEIT: импорт комнаты по ID и ссылке без ключа',()=>{
 const id='1-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
 assert.equal(room(id),id);
 assert.equal(room('https://www.faceit.com/ru/cs2/room/'+id+'/scoreboard'),id);
 assert.throws(()=>room('https://other.invalid/cs2/room/'+id));
});
test('Steam: подтверждение, перезапуск, сбой сети, выход и истечение сессии',async t=>{
 const dir=await tmp(t);
 let mode='ok';
 const safeStorage={isEncryptionAvailable:()=>true,encryptString:t=>Buffer.from(t).reverse(),decryptString:b=>Buffer.from(b).reverse().toString()};
 class Window extends EventEmitter{
   constructor(opts){super();assert.equal(opts.webPreferences.partition,STEAM);this.webContents=new EventEmitter();this.webContents.setWindowOpenHandler=()=>{};}
   close(){this.emit('closed');} isDestroyed(){return false;}
   async loadURL(url){
     const u=new URL(url);
     this.webContents.emit('will-redirect',{preventDefault(){}},u.origin+'/auth/done?state='+u.searchParams.get('state')+'#token=sample.'+'b'.repeat(43));
     throw Error('ERR_ABORTED');
   }
 }
 const init=()=>create({dir,server:'https://test.invalid',electron:{BrowserWindow:Window,safeStorage},fetchImpl:async()=>{
   if(mode==='network')throw Error('offline');
   return new Response(JSON.stringify({steamid:'76561198000000001',name:'test'}),{status:mode==='expired'?401:200});
 }});
 assert.equal((await init().login()).user.name,'test');
 assert.equal((await fs.readFile(path.join(dir,'account.bin'),'utf8')).includes('sample.'),false);
 assert.equal((await init().get()).user.name,'test');
 mode='network';assert.equal((await init().get()).error,'offline');
 mode='ok';assert.equal((await init().get()).user.name,'test');
 mode='expired';assert.match((await init().get()).error,/истекла/);
 assert.equal((await init().get()).user,null);
 mode='ok';await init().login();init().logout();assert.equal((await init().get()).user,null);
});
