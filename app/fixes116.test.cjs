'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'ff116-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const put=(f,s='x')=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s);return f;};

test('Steam находится по реестру вне Program Files, включая русские пути',t=>{
  const S=require('./steam.cjs'),d=tmp(t),steam=path.join(d,'Игры','Steam');
  put(path.join(steam,'steamapps','libraryfolders.vdf'),'"path"\t\t"'+d.replace(/\\/g,'\\\\')+'"\n"path" "'+steam.replace(/\\/g,'\\\\')+'"');
  const cp866=s=>Buffer.from([...s].map(c=>{const n=c.charCodeAt(0);return n<128?n:n>=0x410&&n<=0x43f?n-0x410+0x80:n>=0x440&&n<=0x44f?n-0x440+0xe0:63;}));
  const line='\r\n    SteamPath    REG_SZ    '+steam.replace(/\\/g,'/')+'\r\n\r\n';
  for(const out of [Buffer.from(line),cp866(line)])assert.equal(S.root({fresh:true,reg:()=>out}),steam);
  assert.deepEqual(S.libraries(steam),[steam,d]);
  assert.match(S.root({fresh:true,reg:()=>{throw Error('нет ключа');}}),/Steam$/);
});
test('Повреждённые значения настроек заменяются стандартными, файл пишется целиком',t=>{
  const {repair,writeAtomic}=require('./store.cjs'),d=tmp(t),f=path.join(d,'a','settings.json');
  const def={fps:60,name:'x',presets:{},on:true};
  assert.deepEqual(repair({fps:'60',name:null,presets:[],on:false,extra:1},def),{fps:60,name:'x',presets:{},on:false,extra:1});
  writeAtomic(f,'1');writeAtomic(f,'2');
  assert.equal(fs.readFileSync(f,'utf8'),'2');assert.deepEqual(fs.readdirSync(path.dirname(f)),['settings.json']);
});
test('Предпросмотр цвета берёт последний ролик из новой раскладки папок',t=>{
  const {latestVideo}=require('./export.cjs'),d=tmp(t);
  assert.equal(latestVideo(d),null);assert.equal(latestVideo(path.join(d,'нет')),null);
  const old=put(path.join(d,'FragFrame_2026','clip_001','FragFrame.mp4'));fs.utimesSync(old,1,1);
  assert.equal(latestVideo(d).file,old);
  const cur=put(path.join(d,'de_mirage','2026-12-18 01-26-05 b24046','0000 - de_mirage - Full.mp4'));
  put(path.join(d,'.FragFrame','de_mirage','x','FragFrame.mp4'));put(path.join(d,'Отпуск','личное','0001 - a.mp4'));
  assert.equal(latestVideo(d).file,cur);
});
test('Input Overlay: у каждого фрагмента нажатия своего POV',async()=>{
  const {extractForClips}=require('./overlay.cjs'),calls=[];
  const out=await extractForClips('f','A',[{start:1,end:2},{start:3,end:4,pov:'B'},{start:5,end:6}],async(f,id,r)=>{calls.push(id);return r.map(x=>id+x[0]);});
  assert.deepEqual(out,['A1','B3','A5']);assert.deepEqual(calls,['A','B']);
});
test('Небо переносится в HLAE новой версии программы',t=>{
  const d=tmp(t),hl=v=>path.join(d,v,'tools','hlae','HLAE.exe'),rel=['resources','AfxHookSource2','cs2','materials','fragframe_sky','a.vmat_c'];
  const src=put(path.join(path.dirname(hl('1.1.5')),...rel),'sky');
  put(path.join(d,'skies','library.json'),JSON.stringify({v:1,fav:[],items:{a:{id:'a',name:'a',files:[src],material:'m'},gone:{id:'gone',name:'g',files:[src+'x'],material:'m'}}}));
  const lib=require('./sky.cjs').create(path.join(d,'skies')),dst=path.join(path.dirname(hl('1.1.6')),...rel);
  assert.equal(lib.relocate(hl('1.1.6')),1);assert.equal(fs.readFileSync(dst,'utf8'),'sky');assert.ok(fs.existsSync(src));
  assert.equal(lib.relocate(hl('1.1.6')),0);
  const saved=JSON.parse(fs.readFileSync(path.join(d,'skies','library.json'),'utf8')).items;
  assert.deepEqual(saved.a.files,[dst]);assert.deepEqual(saved.gone.files,[src+'x']);
});
test('Создание фрагментов работает без списка раундов',()=>{
  const code=fs.readFileSync(path.join(__dirname,'create-clips.js'),'utf8'),w={};
  new Function('window','React',code)(w,{createElement(){},Component:class{}});
  const {roundsOf}=w.FFCreateClips;
  assert.deepEqual(roundsOf({events:[{round:3},{round:1},{round:3}]}),[1,3]);
  assert.deepEqual(roundsOf({roundList:[{n:2}],events:[{round:1}]}),[1,2]);
});
test('Обновление: ошибка диска и сбой запуска установщика не закрывают программу',async t=>{
  const U=require('./updater.cjs'),crypto=require('node:crypto'),d=tmp(t),data=crypto.randomBytes(1200000);
  const man={version:'9.9.9',url:'https://x.invalid/a.exe',size:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};
  const orig=global.fetch;t.after(()=>{global.fetch=orig;});global.fetch=async()=>new Response(data);
  let quit=0,child;
  const make=dir=>U.create({current:'1.0.0',tmpDir:dir,spawn:()=>(child=new EventEmitter()),quit:()=>quit++,busy:()=>false,initial:{status:'available',manifest:man,version:man.version}});
  const blocked=path.join(d,'blocked');fs.mkdirSync(path.join(blocked,'FragFrame-Setup-9.9.9.exe.part'),{recursive:true});
  const bad=await make(blocked).download();assert.equal(bad.status,'available');assert.ok(bad.error);
  const u=make(path.join(d,'ok'));assert.equal((await u.download()).status,'ready');
  const fail=u.install();child.emit('error',Error('EACCES'));await assert.rejects(fail,/EACCES/);assert.equal(quit,0);
  const ok=u.install();child.emit('spawn');assert.equal(await ok,true);assert.equal(quit,1);
});
test('установщик обновления запускается один раз, даже если его вызвали дважды',async()=>{
  const {EventEmitter}=require('node:events'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
  const U=require('./updater.cjs'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ff-once-')),data=Buffer.from('setup');
  const srv=http.createServer((_q,r)=>r.end(data));await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  try{
    let runs=0;const child=new EventEmitter();child.unref=()=>{};
    const manifest={version:'9.9.9',url:'http://127.0.0.1:'+srv.address().port+'/x',size:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')};
    const u=U.create({current:'1.0.0',tmpDir:tmp,spawn:()=>{runs++;return child;},quit:()=>{},busy:()=>false,initial:{status:'available',manifest,version:'9.9.9'}});
    assert.equal((await u.download()).status,'ready');
    const a=u.install(),b=u.install();child.emit('spawn');assert.equal(await a,true);assert.equal(await b,true);await u.install();assert.equal(runs,1);
  }finally{srv.close();fs.rmSync(tmp,{recursive:true,force:true});}
});
