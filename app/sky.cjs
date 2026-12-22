'use strict';
// Небеса FRAGFRAME: каталог из 146 вариантов (названия и порядок — как в каталоге CS.CHRONO) + локальная библиотека.
// Источники: оригинальные скайбоксы авторов на GameBanana (sky-catalog.json: мод, файл, md5, лицензия). Изображения
// в приложение НЕ входят: пользователь скачивает их сам (кнопкой) для личного использования или импортирует уже
// скачанные файлы. Все такие ресурсы помечаются dist:false («личное») и не попадают в сборку релиза.
// Выход: кубмапа BC6H 1024×1024, 6 граней, 1 mip (~6 МБ) + материал sky.vfx — в HLAE resources\AfxHookSource2\cs2\materials\...
// Готовые .vmat_c/.vtex_c (например, из CS.CHRONO\skyboxes) копируются как есть, без перекодирования.
const fs=require('fs'),fsp=require('fs/promises'),path=require('path'),crypto=require('crypto'),os=require('os');
const {execFile}=require('child_process');const {Readable,Transform}=require('stream');const {pipeline}=require('stream/promises');
const skytex=require('./skytex.cjs'),vtf=require('./vtf.cjs'),kv=require('./kv3.cjs');
const CATALOG=require('./sky-catalog.json');
const UA='FRAGFRAME-Studio',ID_RE=/^[a-z0-9_]{1,80}$/,SUB='fragframe_sky',LIB_VER=1,SIZE=1024;
const GB_HOSTS=['gamebanana.com','files.gamebanana.com'];
const FACE_RE=/^(.*?)(ft|bk|lf|rt|up|dn)\.(vtf|tga|png|jpe?g|bmp|webp)$/i,IMG_RE=/\.(hdr|exr|png|jpe?g|webp|tif|tiff|bmp|tga)$/i,ARC_RE=/\.(7z|zip|rar)$/i;
const texconvPath=()=>[process.resourcesPath&&path.join(process.resourcesPath,'directxtex','texconv.exe'),path.join(__dirname,'..','third_party','directxtex','texconv.exe')].find(f=>f&&fs.existsSync(f))||'';
const tarPath=()=>path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe');
const byId=Object.fromEntries(CATALOG.skies.map(x=>[x.id,x]));
const norm=s=>String(s).toLowerCase().replace(/_+$/,'').replace(/[^a-z0-9]/g,'');
// сопоставление импортированных наборов с каталогом: сначала точный ID, затем имя набора граней в архиве
const byNorm=Object.fromEntries(CATALOG.skies.map(x=>[norm(x.id),x]));for(const x of CATALOG.skies)byNorm[norm(x.base||x.id)]??=x;
const checkId=id=>{if(!ID_RE.test(String(id)))throw Error('Некорректный ID неба');return String(id);};
const run=(exe,args,opt={})=>new Promise((res,rej)=>execFile(exe,args,{windowsHide:true,maxBuffer:64e6,timeout:20*60e3,...opt},(e,so,se)=>e?rej(Error(String(se||so||e.message).trim().slice(0,400))):res(so)));
const md5File=f=>new Promise((res,rej)=>{const h=crypto.createHash('md5');fs.createReadStream(f).on('data',d=>h.update(d)).on('error',rej).on('end',()=>res(h.digest('hex')));});
const okHost=u=>{try{const x=new URL(u);return x.protocol==='https:'&&(GB_HOSTS.includes(x.hostname)||/^filecache\d{1,3}\.gamebanana\.com$/.test(x.hostname));}catch{return false;}};
function walk(dir,{max=40000,depth=12}={}){const out=[];const go=(d,l)=>{if(l>depth||out.length>=max)return;let es;try{es=fs.readdirSync(d,{withFileTypes:true});}catch{return;}
  for(const e of es){const f=path.join(d,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory())go(f,l+1);else if(e.isFile())out.push(f);if(out.length>=max)return;}};go(dir,0);return out;}

function create(root){
  const dir=(...p)=>path.join(root,...p);for(const d of ['previews','cache','tmp'])fs.mkdirSync(dir(d),{recursive:true});
  const libFile=dir('library.json');let lib;try{lib=JSON.parse(fs.readFileSync(libFile,'utf8'));if(lib.v!==LIB_VER)throw 0;}catch{lib={v:LIB_VER,items:{},fav:[]};}
  const save=()=>{fs.writeFileSync(libFile+'.part',JSON.stringify(lib,null,1));fs.renameSync(libFile+'.part',libFile);};
  const cs2=hlae=>path.join(path.dirname(hlae),'resources','AfxHookSource2','cs2');
  const need=(s,keys)=>{for(const k of keys){if(!s?.[k]||!fs.existsSync(s[k]))throw Error({hlae:'Укажи HLAE в настройках',ffmpeg:'Укажи ffmpeg.exe в настройках'}[k]||k);}};
  // одна тяжёлая операция за раз (скачивание/распаковка/сборка)
  let chain=Promise.resolve(),cancel=false;const serial=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p;};
  const installed=it=>!!it&&(it.files||[]).every(f=>fs.existsSync(f));

  function list(){const out=CATALOG.skies.map(c=>{const it=lib.items[c.id];return {id:c.id,name:c.name,cat:c.cat,author:c.author,license:c.license,page:c.page,pack:c.pack||'',size:c.file.size,
      installed:installed(it),material:it?.material||'',origin:it?.origin||'',dist:false,preview:fs.existsSync(dir('previews',c.id+'.jpg'))||!!c.img,fav:lib.fav.includes(c.id),catalog:true};});
    for(const it of Object.values(lib.items))if(!byId[it.id])out.push({id:it.id,name:it.name,cat:'user',author:'',license:'',page:'',pack:'',size:0,installed:installed(it),material:it.material,origin:it.origin,
      dist:!!it.dist,preview:fs.existsSync(dir('previews',it.id+'.jpg')),fav:lib.fav.includes(it.id),catalog:false});
    return {categories:[...CATALOG.categories,{id:'user',name:'Мои импорты'}],skies:out,cschrono:!!cschronoDir()};}
  function preview(id){id=checkId(id);return previewAsync(id);}
async function previewAsync(id){const f=dir('previews',id+'.jpg');if(fs.existsSync(f))return 'data:image/jpeg;base64,'+fs.readFileSync(f).toString('base64');
  // превью-скриншот автора с GameBanana: загружается при просмотре и кэшируется у пользователя
  const c=CATALOG.skies.find(x=>x.id===id);if(!c?.img)return '';const g=dir('previews','gb',id+'.jpg');
  if(fs.existsSync(g))return 'data:image/jpeg;base64,'+fs.readFileSync(g).toString('base64');
  const u=new URL(c.img);if(u.protocol!=='https:'||u.hostname!=='images.gamebanana.com')return '';
  const r=await fetch(u,{headers:{'user-agent':'FRAGFRAME-Studio'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok||!/^image\/(jpeg|png|webp)/.test(r.headers.get('content-type')||''))return '';const b=Buffer.from(await r.arrayBuffer());if(b.length>4e6||b.length<200)return '';
  fs.mkdirSync(path.dirname(g),{recursive:true});fs.writeFileSync(g,b);return 'data:'+r.headers.get('content-type').split(';')[0]+';base64,'+b.toString('base64');}
  function fav(id,on){id=checkId(id);lib.fav=lib.fav.filter(x=>x!==id);if(on)lib.fav.push(id);save();return true;}

  // ── скачивание архива GameBanana (с докачкой и проверкой md5) ──
  async function fetchArchive(file,progress){const d=dir('cache',String(file.id));await fsp.mkdir(d,{recursive:true});const out=path.join(d,path.basename(file.name));
    if(fs.existsSync(out)&&fs.statSync(out).size===file.size)return out;if(!(file.size>0&&file.size<700e6))throw Error('Неожиданный размер архива');
    const part=out+'.part';let last=0;
    for(let attempt=1;attempt<=5;attempt++){if(cancel)throw Error('Отменено');let have=fs.existsSync(part)?fs.statSync(part).size:0;if(have>file.size){fs.rmSync(part);have=0;}
      try{// /dl/<id> перенаправляет на files.gamebanana.com: адрес проверяем сами, переходы не дальше разрешённых хостов
        let url='https://gamebanana.com/dl/'+Number(file.id),r;for(let hop=0;;hop++){r=await fetch(url,{headers:{'User-Agent':UA,...(have?{Range:'bytes='+have+'-'}:{})},redirect:'manual',signal:AbortSignal.timeout(30*60e3)});
          if(r.status<300||r.status>=400)break;const loc=r.headers.get('location');const next=loc?new URL(loc,url).href:'';if(!okHost(next)||hop>4)throw Error('Неожиданный адрес загрузки');url=next;}if(!(r.status===200||r.status===206)||!r.body)throw Error('ответ '+r.status);
        const ct=String(r.headers.get('content-type')||'');if(/text\/html/i.test(ct))throw Error('сервер вернул страницу вместо архива');
        if(r.status===200&&have){fs.rmSync(part,{force:true});have=0;}let got=have;
        const meter=new Transform({transform(c,_e,cb){got+=c.length;if(got>file.size)return cb(Error('Файл больше ожидаемого'));if(cancel)return cb(Error('Отменено'));const n=Date.now();if(n-last>300){last=n;progress?.({stage:'download',got,total:file.size});}cb(null,c);}});
        await pipeline(Readable.fromWeb(r.body),meter,fs.createWriteStream(part,{flags:have?'a':'w'}));
        if(fs.statSync(part).size!==file.size)throw Error('загружено не полностью');
        if(file.md5&&await md5File(part)!==file.md5){fs.rmSync(part,{force:true});throw Error('контрольная сумма не совпала');}
        fs.renameSync(part,out);return out;}
      catch(e){if(cancel||/Отменено|адрес/.test(e.message))throw e;if(attempt===5)throw Error('GameBanana: '+e.message);progress?.({stage:'retry',attempt});await new Promise(r=>setTimeout(r,2000*attempt));}}}
  // ── распаковка через tar.exe Windows (bsdtar: 7z/zip/rar; пути с .. и абсолютные отбрасываются) ──
  async function extract(archive,dest,members=[]){await fsp.mkdir(dest,{recursive:true});await run(tarPath(),['-xf',archive,'-C',dest,...members]);
    for(const f of walk(dest)){const rel=path.relative(dest,f);if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('Архив с недопустимыми путями');}}
  async function unpacked(archive,inner){const key=path.basename(archive)+(inner?'__'+inner:'');const d=path.join(path.dirname(archive),'x_'+key.replace(/[^a-zA-Z0-9_.-]/g,'_'));
    if(fs.existsSync(path.join(d,'.done')))return d;await fsp.rm(d,{recursive:true,force:true});
    if(inner){const o=d+'_outer';await fsp.rm(o,{recursive:true,force:true});await extract(archive,o,[inner]);const ia=walk(o).find(f=>path.basename(f).toLowerCase()===inner.toLowerCase());
      if(!ia)throw Error('В паке нет '+inner);await extract(ia,d);await fsp.rm(o,{recursive:true,force:true});}
    else{await extract(archive,d);for(const ia of walk(d).filter(f=>ARC_RE.test(f)))await extract(ia,ia+'_x').catch(()=>{});}
    fs.writeFileSync(path.join(d,'.done'),'1');return d;}

  // ── поиск наборов граней *ft/bk/lf/rt/up/dn ──
  function faceSets(files){const g={};for(const f of files){const m=path.basename(f).match(FACE_RE);if(!m||/_hdr$/i.test(m[1]))continue;const k=path.dirname(f).toLowerCase()+'|'+m[1].toLowerCase();
      const s=g[k]||(g[k]={base:m[1],dir:path.dirname(f),faces:{}});const side=m[2].toLowerCase();if(!s.faces[side]||/\.vtf$/i.test(f))s.faces[side]=f;}
    return Object.values(g).filter(s=>['ft','bk','lf','rt','up'].every(x=>s.faces[x]));}
  async function decodeImage(ffmpeg,file,maxSide=2048){const probe=await run(ffmpeg.replace(/ffmpeg(\.exe)?$/i,'ffprobe$1'),['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0','-i',file],{timeout:60e3});
    let [w,h]=String(probe).trim().split(',').map(Number);if(!(w>0&&h>0))throw Error('Не удалось прочитать '+path.basename(file));const k=Math.min(1,maxSide/Math.max(w,h));w=Math.max(1,Math.round(w*k));h=Math.max(1,Math.round(h*k));
    const buf=await new Promise((res,rej)=>execFile(ffmpeg,['-v','error','-i',file,'-frames:v','1','-vf','scale='+w+':'+h,'-f','rawvideo','-pix_fmt','rgb24','-'],{encoding:'buffer',maxBuffer:200e6,windowsHide:true,timeout:120e3},(e,o)=>e?rej(e):res(o)));
    if(buf.length!==w*h*3)throw Error('Неожиданный размер '+path.basename(file));const rgb=new Float32Array(w*h*3);for(let i=0;i<rgb.length;i++)rgb[i]=buf[i]/255;return {w,h,rgb};}
  async function loadFaces(set,ffmpeg){const F={};for(const [side,f] of Object.entries(set.faces))F[side]=/\.vtf$/i.test(f)?vtf.decode(fs.readFileSync(f)):await decodeImage(ffmpeg,f);
    if(!F.dn){const n=64,rgb=new Float32Array(n*n*3);const avg=[0,0,0];let c=0;for(const s of ['ft','bk','lf','rt']){const im=F[s];const y=im.h-1;for(let x=0;x<im.w;x+=8){for(let k=0;k<3;k++)avg[k]+=im.rgb[(y*im.w+x)*3+k];c++;}}
      for(let i=0;i<n*n;i++)for(let k=0;k<3;k++)rgb[i*3+k]=avg[k]/c;F.dn={w:n,h:n,rgb};}
    return F;}

  async function finish(id,meta,sample,s,log){const texconv=texconvPath();if(!texconv)throw Error('Нет texconv (DirectXTex): BC6H собрать нельзя');
    const outDir=path.join(cs2(s.hlae),'materials',SUB);const r=await skytex.buildFromSampler({sample,game:s.game,outDir,id,size:SIZE,texconv,sub:SUB});
    await skytex.savePreview(s.ffmpeg,sample,dir('previews',id+'.jpg'));log?.('собрано '+r.files.join(', ')+' ('+(r.bytes/1048576).toFixed(1)+' МБ)');
    lib.items[id]={id,name:meta.name,cat:meta.cat,origin:meta.origin,dist:false,material:r.material,files:r.files.map(f=>path.join(outDir,f)),src:meta.src||'',at:new Date().toISOString()};save();
    return {id,material:r.material};}

  // ── установка неба из каталога: скачать оригинал → распаковать → BC6H 1024 ──
  function install(id,s,progress,log){id=checkId(id);const c=byId[id];if(!c)throw Error('Нет в каталоге');return serial(async()=>{need(s,['hlae','ffmpeg']);cancel=false;
    const p=x=>progress?.({id,...x});p({stage:'download',got:0,total:c.file.size});const arc=await fetchArchive(c.file,p);
    p({stage:'extract'});const d=await unpacked(arc,c.inner);let sets=faceSets(walk(d));
    const set=sets.find(x=>norm(x.base)===norm(c.base))||(sets.length===1?sets[0]:null);if(!set)throw Error('В архиве не найден набор граней '+c.base+(sets.length?' (есть: '+sets.slice(0,8).map(x=>x.base).join(', ')+')':''));
    p({stage:'build'});const F=await loadFaces(set,s.ffmpeg);const r=await finish(id,{name:c.name,cat:c.cat,origin:'gamebanana',src:c.page},skytex.facesSampler(F),s,log);p({stage:'done'});return r;});}

  // ── импорт готовых .vmat_c/.vtex_c без перекодирования ──
  function cschronoDir(){const d=path.join(process.env.APPDATA||'','CS.CHRONO','skyboxes');return fs.existsSync(d)?d:'';}
  function chronoNames(root){const m={};const md=path.join(root,'manifests');try{for(const f of fs.readdirSync(md)){if(!/\.json$/i.test(f))continue;try{const j=JSON.parse(fs.readFileSync(path.join(md,f),'utf8'));if(j.resourceName&&j.id)m[String(j.resourceName).toLowerCase()]=String(j.id);}catch{}}}catch{}return m;}
  async function importCompiled(vmatFile,s,names,res){const buf=fs.readFileSync(vmatFile);if(buf.length>4e6)throw Error('Слишком большой .vmat_c');const R=kv.readResource(buf);
    const D=R.blocks.find(b=>b.type==='DATA');const root=D?kv.readKV3(D.data).root:null;const shader=String(root?.m_shaderName||'');if(!/sky/i.test(shader))return res.skipped.push(path.basename(vmatFile)+': не небо ('+shader+')');
    const matName=String(root.m_materialName||'').replace(/\\/g,'/').toLowerCase();if(!/^materials\/[a-z0-9_./-]+\.vmat$/.test(matName)||matName.includes('..'))throw Error('Неожиданное имя материала '+matName);
    const refs=(R.blocks.find(b=>b.type==='RERL')?kv.readRERL(R.blocks.find(b=>b.type==='RERL').data):[]).map(x=>x.name.replace(/\\/g,'/').toLowerCase()).filter(n=>/\.vtex$/.test(n));
    if(!refs.length)throw Error(path.basename(vmatFile)+': нет ссылки на текстуру');
    const norm2=p=>p.replace(/\\/g,'/').toLowerCase();const base=norm2(vmatFile).endsWith(matName+'_c')?vmatFile.slice(0,vmatFile.length-(matName+'_c').length):'';
    const copies=[[vmatFile,matName+'_c']];
    for(const ref of refs){if(!/^materials\/[a-z0-9_./-]+\.vtex$/.test(ref)||ref.includes('..'))throw Error('Неожиданная ссылка '+ref);
      const cand=[base&&path.join(base,ref+'_c'),path.join(path.dirname(vmatFile),path.basename(ref)+'_c')].filter(Boolean).find(f=>fs.existsSync(f));
      if(!cand)throw Error(path.basename(vmatFile)+': не найден '+path.basename(ref)+'_c');const info=skytex.vtexInfo(fs.readFileSync(cand));if(!(info.flags&16))throw Error(path.basename(cand)+': не кубмапа');copies.push([cand,ref+'_c']);}
    const resName=path.basename(matName,'.vmat');const cid=names[resName]||resName.replace(/^cschrono_/,'');const c=byId[cid]||byNorm[norm(cid)];
    const id=c?c.id:'u_'+resName.replace(/[^a-z0-9_]/g,'_').slice(0,70);const out=cs2(s.hlae),files=[];
    for(const [src,rel] of copies){const dst=path.join(out,...rel.split('/'));await fsp.mkdir(path.dirname(dst),{recursive:true});await fsp.copyFile(src,dst+'.part');await fsp.rename(dst+'.part',dst);files.push(dst);}
    try{const tex=await skytex.decodeVtex(fs.readFileSync(files[1]),{texconv:texconvPath(),tmpDir:dir('tmp')});await skytex.savePreview(s.ffmpeg,skytex.cubeSampler(tex),dir('previews',id+'.jpg'));}catch(e){res.warnings.push(id+': превью — '+e.message);}
    lib.items[id]={id,name:c?c.name:resName,cat:c?c.cat:'user',origin:names[resName]?'cschrono':'compiled',dist:false,material:matName+'_c',files,src:vmatFile,at:new Date().toISOString()};save();res.added.push(id);}

  // ── массовый импорт: папки/файлы — готовые материалы, архивы, наборы граней, панорамы ──
  function importPaths(paths,s,progress,log){return serial(async()=>{need(s,['hlae','ffmpeg']);cancel=false;const res={added:[],skipped:[],errors:[],warnings:[]};
    const tmp=fs.mkdtempSync(path.join(dir('tmp'),'imp-'));try{
      let files=[];for(const p of paths){const st=fs.statSync(p);if(st.isDirectory())files.push(...walk(p));else files.push(p);}
      for(const a of files.filter(f=>ARC_RE.test(f))){progress?.({stage:'extract',name:path.basename(a)});const d=path.join(tmp,crypto.randomBytes(4).toString('hex'));
        try{await extract(a,d);for(const ia of walk(d).filter(f=>ARC_RE.test(f)))await extract(ia,ia+'_x').catch(()=>{});files.push(...walk(d));}catch(e){res.errors.push(path.basename(a)+': '+e.message);}}
      const roots=new Set(paths.filter(p=>fs.statSync(p).isDirectory()));const names=Object.assign({},...[...roots].map(chronoNames));
      const vmats=files.filter(f=>/\.vmat_c$/i.test(f)),sets=faceSets(files),inSet=new Set(sets.flatMap(x=>Object.values(x.faces)));
      const panos=files.filter(f=>IMG_RE.test(f)&&!inSet.has(f)&&!/[\\/](previews|panoramas|thumbs)[\\/]/i.test(f));const total=vmats.length+sets.length+panos.length;let n=0;
      const step=name=>{if(cancel)throw Error('Отменено');progress?.({stage:'import',name,n:++n,total});};
      for(const f of vmats){step(path.basename(f));try{await importCompiled(f,s,names,res);}catch(e){res.errors.push(path.basename(f)+': '+e.message);}}
      for(const set of sets){step(set.base);try{const c=byNorm[norm(set.base)];const id=c?c.id:'u_'+set.base.toLowerCase().replace(/[^a-z0-9_]/g,'_').replace(/_+$/,'').slice(0,70);
          const F=await loadFaces(set,s.ffmpeg);await finish(id,{name:c?c.name:set.base,cat:c?c.cat:'user',origin:'import',src:set.dir},skytex.facesSampler(F),s,log);res.added.push(id);}catch(e){res.errors.push(set.base+': '+e.message);}}
      for(const f of panos){step(path.basename(f));try{const probe=String(await run(s.ffmpeg.replace(/ffmpeg(\.exe)?$/i,'ffprobe$1'),['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0','-i',f],{timeout:60e3})).trim().split(',').map(Number);
          if(!(probe[0]>0&&Math.abs(probe[0]/probe[1]-2)<0.05)){res.skipped.push(path.basename(f)+': не панорама 2:1');continue;}
          const stem=path.basename(f).replace(/\.[^.]+$/,'');const c=byNorm[norm(stem)];const id=c?c.id:'u_'+stem.toLowerCase().replace(/[^a-z0-9_]/g,'_').slice(0,70);
          const img=await skytex.decodeHDR(s.ffmpeg,f);await finish(id,{name:c?c.name:stem,cat:c?c.cat:'user',origin:'import',src:f},skytex.sampler(img),s,log);res.added.push(id);}catch(e){res.errors.push(path.basename(f)+': '+e.message);}}
      progress?.({stage:'done',n,total});return res;}finally{fs.rmSync(tmp,{recursive:true,force:true});}});}
  function importChrono(s,progress,log){const d=cschronoDir();if(!d)throw Error('Папка CS.CHRONO\\skyboxes не найдена');return importPaths([d],s,progress,log);}

  async function remove(id){id=checkId(id);const it=lib.items[id];if(it)for(const f of it.files||[])await fsp.rm(f,{force:true});await fsp.rm(dir('previews',id+'.jpg'),{force:true});delete lib.items[id];lib.fav=lib.fav.filter(x=>x!==id);save();return true;}
  async function clearCache(){await serial(()=>fsp.rm(dir('cache'),{recursive:true,force:true}));await fsp.mkdir(dir('cache'),{recursive:true});return true;}
  function cacheSize(){return walk(dir('cache')).reduce((a,f)=>{try{return a+fs.statSync(f).size;}catch{return a;}},0);}
  // Удаление старой коллекции Poly Haven (сборки 0.7): кэш HDR и собранные материалы materials/fragframe/<id>
  function cleanupLegacy(hlae){let n=0;try{for(const e of fs.readdirSync(root,{withFileTypes:true})){if(!e.isDirectory()||['previews','cache','tmp'].includes(e.name))continue;const d=dir(e.name);
        if(fs.readdirSync(d).some(f=>/_4k\.(hdr|exr)(\.part)?$/.test(f)||f==='built.json')){if(hlae){const m=path.join(cs2(hlae),'materials','fragframe');for(const f of [e.name+'.vmat_c',e.name+'_env.vtex_c'])fs.rmSync(path.join(m,f),{force:true});}fs.rmSync(d,{recursive:true,force:true});n++;}}
      for(const f of ['index.json'])fs.rmSync(dir(f),{force:true});fs.rmSync(dir('thumbs'),{recursive:true,force:true});}catch{}return n;}
  // Каждая версия программы ставится в свою папку со своим HLAE. Без переноса выбранное небо после обновления молча пропадало.
  function relocate(hlae){const out=cs2(hlae),mark=path.join('resources','AfxHookSource2','cs2').toLowerCase()+path.sep;let moved=0;
    for(const it of Object.values(lib.items)){const next=[];
      for(const f of it.files||[]){const at=f.toLowerCase().lastIndexOf(mark);if(at<0)break;const dst=path.join(out,f.slice(at+mark.length));
        if(!fs.existsSync(dst)){if(!fs.existsSync(f))break;fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(f,dst+'.part');fs.renameSync(dst+'.part',dst);}
        next.push(dst);}
      if(next.length&&next.length===it.files.length&&next.some((f,i)=>f.toLowerCase()!==it.files[i].toLowerCase())){it.files=next;moved++;}
      if(['gamebanana','import'].includes(it.origin))for(const f of it.files||[])if(/\.vmat_c$/i.test(f)&&fs.existsSync(f))try{if(skytex.repairVmat(f))moved++;}catch{}}
    if(moved)save();return moved;}
  return {list,relocate,preview,fav,install,importPaths,importChrono,cschronoDir,remove,clearCache,cacheSize,cleanupLegacy,cancel:()=>{cancel=true;return true;},tools:()=>({texconv:!!texconvPath(),tar:fs.existsSync(tarPath())})};
}
module.exports={create,ID_RE,CATALOG,SUB};
