'use strict';
if (require('electron').app.isPackaged) {
  try {
    require('./integrity.cjs').verify(require('node:path').dirname(process.execPath),process.env.LOCALAPPDATA);
  } catch {
    require('electron').dialog.showErrorBox('FragFrame','Установка повреждена или скопирована. Запусти официальный установщик FragFrame заново.');
    require('electron').app.exit(1);
    return;
  }
}
// Нативный парсер демок (Rust/rayon) по умолчанию занимает все ядра и подвешивает ПК при импорте: ограничиваем пул (задаётся до первого парсинга).
if(!process.env.RAYON_NUM_THREADS)process.env.RAYON_NUM_THREADS=String(Math.max(2,Math.min(4,Math.floor(require('node:os').cpus().length/4))));
const {app,BrowserWindow,ipcMain,dialog,shell,session}=require('electron');const path=require('node:path'),fs=require('node:fs'),os=require('node:os');const parserProcess=require('./parser-process.cjs');const {run,validate,preview}=require('./record.cjs');const {plan,clipWindow,fullRounds}=require('./model.cjs');const cap=require('./capture.cjs');
const overlay=require('./overlay.cjs');
const disk=require('./store.cjs');
const faceit=require('./faceit.cjs');
// The release installer owns version directories. Never remove other installations
// from Electron startup (including a portable or QA launch).
let acc_;const acc=()=>acc_||(acc_=require('./account.cjs').create({dir:app.getPath('userData'),server:(()=>{try{return require('./license-server.json').url||''}catch{return ''}})(),electron:require('electron')}));
let tel_;const telOffFile=()=>path.join(app.getPath('userData'),'telemetry-off');const tel=()=>tel_||(tel_=require('./telemetry.cjs').create({dir:app.getPath('userData'),server:(()=>{try{return require('./license-server.json').url||''}catch{return ''}})(),version:require('./package.json').version,enabled:()=>(app.isPackaged||process.env.FRAGFRAME_TELEMETRY_TEST==='1')&&!fs.existsSync(telOffFile()),names:privateNames}));
// Всё, что могло бы указать на человека: имя пользователя и ПК, ники из открытых демок и очереди.
const privateNames=()=>{const l=[];try{l.push(os.userInfo().username,os.hostname(),path.basename(os.homedir()));}catch{}for(const d of demos.values())for(const p of d.players||[])l.push(p.name);for(const j of queue||[]){l.push(j.playerName);for(const c of j.clips||[])l.push(c.povName);}return l;};
const pcInfo=()=>['Windows '+os.release(),os.cpus()[0]?.model?.trim(),'RAM '+Math.round(os.totalmem()/1073741824)+' GB',gpuName].filter(Boolean).join(' | ');let gpuName='';
// Журнал ошибки записи: параметры, железо и последние строки render.log
function renderDetail(j){const T_=require('./telemetry.cjs');let text='';try{const f=path.join(j.workFolder,'render.log'),n=fs.statSync(f).size,b=Buffer.alloc(Math.min(n,400000)),h=fs.openSync(f,'r');try{fs.readSync(h,b,0,b.length,n-b.length);}finally{fs.closeSync(h);}text=b.toString('utf8');}catch{text=log.slice(-60).join('\n');}
  const free=(()=>{try{const s=fs.statfsSync(path.parse(j.output||settings.output).root);return 'free '+Math.round(s.bavail*s.bsize/1e9)+' GB';}catch{return '';}})();
  return [pcInfo(),[j.map,j.resolution,j.captureFps+' -> '+j.fps+' FPS',j.encoder,'clips '+j.clips.length,j.gameVersion&&'demo CS2 '+j.gameVersion,free].filter(Boolean).join(' | '),String(j.error||'').slice(0,900),T_.tail(text,privateNames(),5800)].join('\n');}
const actionErrors=new Set();const sendError=(kind,stage,e)=>{try{const m=e?.message||String(e);if(kind==='action')actionErrors.add(m);else if(kind==='ui'&&[...actionErrors].some(x=>m.includes(x)))return;tel().report('error',{kind,stage,error:e?.message||String(e),detail:pcInfo()+'\n'+String(e?.stack||'').split('\n').slice(0,12).join('\n')});}catch{}};
let upd_;const upd=()=>upd_||(upd_=require('./updater.cjs').create({current:require('./package.json').version,tmpDir:path.join(app.getPath('temp'),'FRAGFRAME-update'),spawn:f=>{const c=require('node:child_process').spawn(f,['/update'],{detached:true,stdio:'ignore',windowsHide:false});c.unref();return c;},quit:()=>setTimeout(()=>app.quit(),400),busy:()=>!!active}));
const updEmit=st=>{try{if(win&&!win.isDestroyed())win.webContents.send('update:state',st);}catch{}};
let lic_;const lic=()=>lic_||(lic_=require('./license.cjs').create(path.join(app.getPath('userData'),'license')));
const profile=path.join(process.env.LOCALAPPDATA||app.getPath('appData'),'FragFrameStudio',process.env.FRAGFRAME_DEV==='1'?'profile-dev':'profile-repair');fs.mkdirSync(profile,{recursive:true});app.setName('FragFrame');if(process.platform==='win32')app.setAppUserModelId('FragFrame.Desktop');app.setPath('userData',profile);app.setPath('sessionData',profile);(process.env.FRAGFRAME_SOFTWARE_RENDER==='1'&&app.disableHardwareAcceleration());const boot=s=>{try{fs.appendFileSync(path.join(profile,'boot.log'),new Date().toISOString()+' '+s+'\n')}catch{}};process.on('uncaughtExceptionMonitor',e=>{boot(e.stack||String(e));sendError('main','uncaught',e);});try{require('electron').crashReporter.start({uploadToServer:false,compress:true});}catch(e){boot('crashReporter: '+e.message)}app.on('child-process-gone',(_,d)=>boot('child-process-gone '+JSON.stringify(d)));app.on('render-process-gone',(_,w,d)=>boot('render-process-gone '+JSON.stringify(d)));boot('FRAGFRAME UI update');let win,settings,controller=null,queue=[],active=null,log=[];const demos=new Map();const cfg=()=>path.join(app.getPath('userData'),'settings.json');const exists=p=>p&&fs.existsSync(p);const first=a=>a.find(exists)||'';function defaults(){const home=os.homedir(),roots=require('./steam.cjs').libraries();const bundled=path.join(path.dirname(process.execPath),'tools');const hlae=first([path.join(bundled,'hlae','HLAE.exe'),'C:\\Hlae\\HLAE.exe','C:\\HLAE\\HLAE.exe',path.join(process.env.ProgramFiles||'C:\\Program Files','HLAE','HLAE.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','HLAE','HLAE.exe')]);let ff=[path.join(bundled,'ffmpeg-master-latest-win64-gpl-shared','bin','ffmpeg.exe'),'C:\\ffmpeg\\bin\\ffmpeg.exe','C:\\Hlae\\ffmpeg\\bin\\ffmpeg.exe'];try{for(const n of fs.readdirSync('C:\\Hlae'))if(n.toLowerCase().startsWith('ffmpeg'))ff.push(path.join('C:\\Hlae',n,'bin','ffmpeg.exe'));}catch{}if(hlae)ff.push(path.join(path.dirname(hlae),'ffmpeg','bin','ffmpeg.exe'));for(const p of (process.env.PATH||'').split(path.delimiter))ff.push(path.join(p,'ffmpeg.exe'));return {game:first(roots.map(r=>path.join(r,'steamapps','common','Counter-Strike Global Offensive','game','bin','win64','cs2.exe'))),hlae,ffmpeg:first(ff),output:path.join(home,'Videos','FragFrame'),theme:'lime',...cap.defaults,pre:2,post:2,merge:true,mergeMode:'timer',skinPlayers:{},skinPresets:{},fragmentPresets:{},uiScale:100,accent:'blue',glass:60,customBg:false,launchMotion:true,pausePreview:false,exportLayout:6,language:''};}
// Язык по Windows — только для новой установки; у кого программа уже стояла, остаётся русский
const i18n=require('./i18n.js');
const windowsLanguage=()=>{let l=[];try{l=app.getPreferredSystemLanguages();}catch{}if(!l.length)l=[Intl.DateTimeFormat().resolvedOptions().locale];return l.some(x=>i18n.byLocale(x)==='ru')?'ru':'en';};
const T=s=>{try{return i18n.t((settings||readSettings()).language,s);}catch{return s;}};
function readSettings(){const s=loadSettings();if(!['ru','en'].includes(s.language))s.language=exists(cfg())?'ru':windowsLanguage();return s;}
function loadSettings(){let d=defaults();try{let old=JSON.parse(fs.readFileSync(cfg(),'utf8'));
const merged=disk.repair({...d,...old},d);
if((old.exportLayout||0)<3){
  if(old.crf===18)merged.crf=12;
  merged[merged.encoder==='cpu'?'qualityCpu':'qualityNvenc']=merged.crf;
  if(old.radarMode==='round')merged.radarMode='player';
  merged.exportLayout=3;
}
// 1.1.7: чат скрыт, размытие заметное. Своё значение экспозиции не трогаем.
if((old.exportLayout||0)<4){Object.assign(merged,cap.migrateLook(merged));merged.fragmentPresets=Object.fromEntries(Object.entries(merged.fragmentPresets||{}).map(([n,p])=>[n,cap.migrateLook(p)]));merged.exportLayout=4;}
// 1.1.8: чистое размытие без следа и качество без потолка битрейта.
if((old.exportLayout||0)<5){Object.assign(merged,cap.migrateSharp(merged));merged.fragmentPresets=Object.fromEntries(Object.entries(merged.fragmentPresets||{}).map(([n,p])=>[n,cap.migrateSharp(p)]));merged.exportLayout=5;}
// 1.3.0: влажность, включённая когда-то для всех фрагментов, больше не попадает в каждый новый
if((old.exportLayout||0)<6){Object.assign(merged,cap.migrateSurfaces(merged));merged.exportLayout=6;}
if (!old.exportLayout) {merged.combine=true;if(old.accent==='white')merged.accent='blue';}
 for(const key of ['game','hlae','ffmpeg']) if(!exists(merged[key]))merged[key]=d[key];
// Путь в папку другой установки FRAGFRAME (старые сборки удаляются) — заменяем на встроенные инструменты текущей
{const own=path.resolve(path.dirname(process.execPath)).toLowerCase();for(const key of ['hlae','ffmpeg']){const v=String(merged[key]||'').toLowerCase();if(app.isPackaged&&/\\fragframe(?: studio)?\\\d+\.\d+\.\d+-/.test(v)&&!v.startsWith(own+path.sep)&&d[key])merged[key]=d[key];}} return merged;}catch{return d;}}
let queueSaved='',syncSkies=()=>{},settingsKeys;
const feedback=require('./feedback.cjs').create({version:require('./package.json').version,
  server:(()=>{try{return require('./license-server.json').url}catch{return ''}})()});
const queueUpdates=require('./feedback.cjs').batch(publishQueue);
function emit(){queueUpdates.flush();}
function publishQueue(){try{const text=JSON.stringify(queue,null,2);if(text!==queueSaved){disk.writeAtomic(path.join(path.dirname(cfg()),'queue-v06.json'),text);queueSaved=text;}}catch{}if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('queue:update',{queue,active,log});}
function report(s){if(s.log){log.push(new Date().toLocaleTimeString()+'  '+s.log);if(log.length>500)log.shift();}if(active)Object.assign(active,Object.fromEntries(Object.entries(s).filter(([k])=>k!=='log')));queueUpdates.schedule();}
const faceitDir=()=>path.join(app.getPath('downloads'),'FragFrame FACEIT');
async function parse(file){if(typeof file==='string'&&/\.dem\.(zst|gz|bz2)$/i.test(file)&&fs.existsSync(file))file=await faceit.unpack(file,/\.bz2$/i.test(file)?path.join(app.getPath('downloads'),'FragFrame Premier'):faceitDir());if(typeof file!=='string'||path.extname(file).toLowerCase()!=='.dem')throw Error('Выбери файл .dem, .dem.zst, .dem.gz или .dem.bz2');const st=fs.statSync(file,{throwIfNoEntry:false});if(!st)throw Error('Файл не найден: '+path.basename(file));
const stamp=st.size+':'+st.mtimeMs;if(demos.has(file)&&demoStamp.get(file)===stamp)return demos.get(file);
const key=file+'|'+stamp;if(!parsing.has(key))parsing.set(key,analyse(file).then(d=>{for(const k of replays.keys())if(k.startsWith(file+'#'))replays.delete(k);demos.set(file,d);demoStamp.set(file,stamp);return d;}).finally(()=>parsing.delete(key)));
return parsing.get(key);}
const demoStamp=new Map(),parsing=new Map(),replays=new Map();
const workspace = require('./workspace.cjs').create(profile);
const analyse = file => parserProcess.run('demo',file);
// Идущая запись не затрагивается: у неё ещё нет итога
function sweepLeftovers(){if(!settings.output)return;require('./leftovers.cjs').sweep(settings.output).then(n=>{if(n>0)boot('Leftover captures removed: '+(n/2**30).toFixed(2)+' GB');}).catch(e=>boot('Leftovers: '+e.message));}
async function startQueue(){if(controller)return;controller=new AbortController();let signal=controller.signal;try{fs.writeFileSync(recLock(),String(process.pid));}catch{}try{// Очередь читается заново перед каждым заданием: удалённые не записываются, добавленные во время записи — записываются.
for(let j;!signal.aborted&&(j=queue.find(x=>x.status==='waiting'));){active=j;j.status='running';
// Задание могло быть создано в прошлой версии: её папки с HLAE и FFmpeg уже может не быть.
for(const k of ['game','hlae','ffmpeg'])if(!exists(j[k])&&exists(settings[k]))j[k]=settings[k];
emit();try{syncSkies(j.hlae);const pj=lic().prepareJob(j,m=>report({log:m}));j.outputs=await run(pj.job,report,signal);const fc=j.failedClips||0;if(!pj.pro)lic().addUsage(Math.max(0,j.clips.length-fc));j.status=fc?'error':'done';j.phase=fc?'partial':'done';const ev={clips:j.clips.length,ok:j.clips.length-fc,failed:fc,stage:fc?j.lastStage:'',error:fc?j.error:'',res:j.resolution,fps:j.fps};if(fc)tel().report('render.partial',{...ev,detail:renderDetail(j)});else void tel().send('render.done',ev);}catch(e){j.status=signal.aborted?'stopped':'error';j.error=e.message;report({log:e.message});const ev={clips:j.clips.length,ok:j.clips.length-(j.failedClips??j.clips.length),failed:j.failedClips??j.clips.length,stage:j.lastStage,error:e.message,res:j.resolution,fps:j.fps};if(signal.aborted)void tel().send('render.stopped',ev);else tel().report('render.failed',{...ev,detail:renderDetail(j)});if(signal.aborted)break;}finally{active=null;emit();
  const ticket=feedback.offer(j);
  if(ticket && win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('feedback:offer',ticket);
}}}finally{controller=null;sweepLeftovers();try{fs.rmSync(recLock(),{force:true});}catch{}emit();}}
// Подсказки человеку, а не поломки: в отчёт об ошибках не идут
const EXPECTED=new Set(['NO_KEY','BAD_KEY','FORBIDDEN','NOT_FOUND','RATE','NETWORK']);
const safe=(channel,fn)=>ipcMain.handle(channel,async(e,...args)=>{if(e.sender!==win.webContents || e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid sender');try{return {ok:true,value:await fn(...args)}}catch(x){if(!/^(license|account|admin|telemetry|steam|error):|^update:check/.test(channel)&&!/fetch failed|ENOTFOUND|ECONNRE|ETIMEDOUT|EAI_AGAIN|aborted/i.test(String(x?.message)+' '+x?.cause?.code))if(EXPECTED.has(x?.code)||/^(Закрой CS2|Сначала останови)/.test(x?.message||''))actionErrors.add(x.message);else sendError('action',channel,x);return {ok:false,error:x.message||String(x)}}});
// Одна копия приложения. Если открыта копия из ДРУГОЙ папки установки (старая версия), новая версия закрывает её и запускается сама —
// иначе после установки обновления продолжала работать старая версия. Идущую запись не прерываем.
const myExe=path.resolve(process.execPath).toLowerCase(),recLock=()=>path.join(app.getPath('userData'),'recording.lock');
const sleepSync=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
const pidAlive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
let gotLock=app.requestSingleInstanceLock({exe:myExe});
// Кто держит блокировку: повторный запуск той же версии только показывает уже открытое окно, без сообщения об ошибке.
const instFile=()=>path.join(app.getPath('userData'),'instance.json');
const sameRunning=()=>{try{const i=JSON.parse(fs.readFileSync(instFile(),'utf8'));return i.exe===myExe&&pidAlive(i.pid);}catch{return false;}};
if(gotLock)try{fs.writeFileSync(instFile(),JSON.stringify({pid:process.pid,exe:myExe}));}catch{}
if(!gotLock&&app.isPackaged&&!sameRunning()){let rec=0;try{rec=Number(fs.readFileSync(recLock(),'utf8'))||0;}catch{}
  if(rec&&pidAlive(rec)){dialog.showErrorBox('FragFrame',T('В открытой версии FragFrame идёт запись. Новая версия запустится после её окончания — закрой старое окно и открой FragFrame снова.'));}
  else{for(let i=0;i<12&&!gotLock;i++){sleepSync(250);gotLock=app.requestSingleInstanceLock({exe:myExe});}
    if(gotLock)try{fs.writeFileSync(instFile(),JSON.stringify({pid:process.pid,exe:myExe}));}catch{}
    else dialog.showErrorBox('FragFrame',T('Закрой другое окно FragFrame и повтори запуск.'));
  }
}
if(!gotLock){app.quit();}
app.on('second-instance',(e,argv,cwd,data)=>{if(data&&typeof data.exe==='string'&&data.exe!==myExe&&app.isPackaged){if(active){win?.webContents.send('queue:update',{queue,active,log:[...log,new Date().toLocaleTimeString()+'  Установлена новая версия FragFrame — она откроется после окончания записи']});return;}app.exit(0);return;}if(win){if(win.isMinimized())win.restore();win.focus();}});app.whenReady().then(()=>{if(!gotLock)return;settings=readSettings();try{queue=JSON.parse(fs.readFileSync(path.join(path.dirname(cfg()),'queue-v06.json'),'utf8')).map(cap.migrateJob).map(j=>j.status==='running'?{...j,status:'stopped',error:'Приложение было закрыто во время записи'}:j);}catch{}const area=require('electron').screen.getPrimaryDisplay().workAreaSize;win=new BrowserWindow({width:Math.min(1420,area.width),height:Math.min(940,area.height),show:false,icon:path.join(__dirname,'brand','FragFrame.ico'),minWidth:Math.min(920,area.width),minHeight:Math.min(590,area.height),frame:false,backgroundColor:'#f6f9ff',title:'FragFrame',autoHideMenuBar:true,webPreferences:{devTools:!app.isPackaged,additionalArguments:[...(settings.launchMotion===false?['--ff-quiet-start']:[]),'--ff-lang='+settings.language,'--ff-version='+require('./package.json').version],preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:process.env.FRAGFRAME_HEADLESS!=='1'}});if(process.platform==='win32'&&app.isPackaged){
  // Значок из маленького .ico: на exe в 240 МБ панель задач иногда не успевает и показывает пустой лист
  const ico=path.join(path.dirname(process.execPath),'FragFrame.ico');
  win.setAppDetails({appId:'FragFrame.Desktop',appIconPath:fs.existsSync(ico)?ico:process.execPath,appIconIndex:0,
    relaunchCommand:'"'+process.execPath+'"',relaunchDisplayName:'FragFrame'});
}
safe('workspace:save',input=>workspace.save(input,demoStamp,settings));
safe('workspace:open',manual=>workspace.open(parse,settings,manual===true));
safe('workspace:ready',rev=>workspace.ready(rev));
win.on('closed',()=>{try{workspace.close();}catch(e){boot('Session close: '+e.message);}});
let lastReload=0;
win.webContents.on('render-process-gone',(_e,d)=>{
  if (d.reason==='clean-exit' || Date.now()-lastReload<30000) return;
  lastReload=Date.now();
  setTimeout(()=>{if(!win.isDestroyed())win.webContents.reload();},300);
});
win.once('ready-to-show',()=>{if(process.env.FRAGFRAME_HEADLESS!=='1'&&!win.isDestroyed())win.show();});
win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.on('render-process-gone',(_e,d)=>{boot('render-process-gone '+d.reason);if(d.reason!=='clean-exit')sendError('ui','render-process-gone',Error('App window crashed: '+d.reason+' ('+d.exitCode+')'));});session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));win.on('close',e=>{if(controller){e.preventDefault();dialog.showMessageBox(win,{type:'warning',message:T('Сначала останови текущую запись.'),buttons:['OK']});}});win.loadFile(path.join(__dirname,'index.html')).then(()=>{boot('Window loaded');setTimeout(()=>{void tel().send('app.start');void tel().flush();},3000);setTimeout(sweepLeftovers,4000);app.getGPUInfo('basic').then(g=>{const x=(g.gpuDevice||[]).find(d=>d.active)||g.gpuDevice?.[0];if(x)gpuName='GPU '+(({4318:'NVIDIA',4098:'AMD',32902:'Intel'})[x.vendorId]||x.vendorId)+' '+Number(x.deviceId).toString(16)+(x.driverVersion?' driver '+x.driverVersion:'');}).catch(()=>{});setTimeout(()=>upd().check(updEmit).catch(()=>{}),5000);setInterval(()=>upd().check(updEmit).catch(()=>{}),6*3600e3);win.webContents.setZoomFactor((settings?.uiScale||100)/100);if(process.env.FRAGFRAME_HEADLESS==='1'){win.setSkipTaskbar(true);win.setOpacity(0);win.setPosition(-20000,-20000);win.showInactive();}}).catch(e=>boot(e.stack));
 safe('settings:get',()=>settings);safe('settings:save',s=>{const keys=settingsKeys??=Object.keys(defaults());let next={...settings};for(const k of keys)if(k in s&&typeof s[k]===typeof settings[k])next[k]=k==='fragmentPresets'?cap.sanitizePresets(s[k]):s[k];if(![80,90,100,110,125,150].includes(next.uiScale))throw Error('Масштаб: 80–150%');if(!['ru','en'].includes(next.language))throw Error('Неизвестный язык');if(!['white','orange','blue'].includes(next.accent))throw Error('Неизвестный цвет акцента');if(!Number.isInteger(next.glass)||next.glass<0||next.glass>100)throw Error('Стеклянный фон: 0–100%');disk.writeAtomic(cfg(),JSON.stringify(next,null,2));settings=next;win?.webContents.setZoomFactor(settings.uiScale/100);return settings;});safe('settings:discover',()=>{let d=defaults();return {...settings,...Object.fromEntries(['game','hlae','ffmpeg'].map(k=>[k,d[k]||settings[k]]))}});safe('choose',async kind=>{let options=kind==='output'?{properties:['openDirectory','createDirectory']}:{properties:kind==='demo'?['openFile','multiSelections']:['openFile'],filters:[{name:T(kind==='demo'?'Демки CS2':'Приложение'),extensions:kind==='demo'?['dem','zst','gz','bz2']:['exe']}]};let r=await dialog.showOpenDialog(win,options);return r.canceled?[]:r.filePaths;});safe('preset:import',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'JSON preset',extensions:['json']}]});if(r.canceled)return settings;const file=r.filePaths[0];if(fs.statSync(file).size>5*1024*1024)throw Error('Пресет слишком большой');return {...settings,...cap.importPreset(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')))};});safe('fragments:validate',options=>{const x={...settings};for(const k of cap.keys)if(options&&typeof options[k]===typeof settings[k])x[k]=options[k];cap.validateCapture(x);return true;});
safe('overlay:export',async({file,player,clips,options})=>{const d=demos.get(file);
  if(!d||!d.players.some(p=>p.id===player))throw Error('Сначала импортируй демку и выбери игрока');
  if(!Array.isArray(clips)||!clips.length||clips.length>200||clips.some(c=>!Number.isSafeInteger(c.start)||!Number.isSafeInteger(c.end)||c.start<0||c.end<=c.start||c.end-c.start>64000))throw Error('Некорректные фрагменты');
  const o={...settings};for(const k of ['overlayExtras','overlayColor','overlayScale','fps'])if(options&&typeof options[k]===typeof settings[k])o[k]=options[k];o.inputOverlay=true;
  overlay.validateOverlay(o);if(![30,60,120].includes(o.fps))throw Error('Некорректный FPS');
  if(!exists(o.ffmpeg))throw Error('Укажи ffmpeg.exe в настройках');
  const dir=path.join(settings.output,'FragFrame_overlay_'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(dir,{recursive:true});
  if(clips.some(c=>c.pov!==undefined&&!d.players.some(p=>p.id===c.pov)))throw Error('POV отсутствует в демке');
  const buttons=await overlay.extractForClips(file,player,clips);const out=[];
  for(let i=0;i<clips.length;i++)out.push(await overlay.render(o.ffmpeg,buttons[i],o,path.join(dir,'clip_'+String(i+1).padStart(3,'0')+'_input_overlay.mov'),(clips[i].end-clips[i].start)/64,o.fps));
  await shell.openPath(dir);return {dir,files:out};});
let ava_;require('./avatars.cjs').use(path.join(app.getPath('userData'),'avatars'));safe('steam:avatars',async ids=>(ava_||(ava_=require('./avatars.cjs').create({dir:path.join(app.getPath('userData'),'avatars'),fetch:(u,o)=>require('electron').net.fetch(u,o)}))).list(ids));
safe('demo:replay',async({file,round})=>{const d=demos.get(file);if(!d)throw Error('Сначала импортируй демку');
  const r=(d.roundList||[]).find(x=>x.n===round);if(!r)throw Error('Раунд '+round+' не найден в демке');
  const key=file+'#'+round;if(replays.has(key))return replays.get(key);
  const end=Math.min(r.end+64*5,d.maxTick||r.end+64*5),start=Math.max(0,r.freeze-64*2);
  const result=await parserProcess.run('replay',{file,start,end,step:4},
    {timeout:120000,timeoutMessage:'Чтение раунда не завершилось за 2 минуты'});
  if(replays.size>=12)replays.delete(replays.keys().next().value);replays.set(key,result);return result;});
let fstore=null;const fs_=()=>fstore||(fstore=faceit.store(app.getPath('userData'),require('electron').safeStorage));
const matches=require('./matches.cjs');
if(app.isPackaged){
  const legacy=session.fromPartition('persist:steam-fragframe');
  legacy.clearStorageData().then(()=>legacy.clearCache()).catch(()=>boot('Steam storage cleanup failed'));
}
session.fromPartition(matches.STEAM).setPermissionCheckHandler(()=>false);
matches.connect({app,session,BrowserWindow,shell,parent:win,settings:()=>settings,safe});
safe('faceit:room',async value=>openRoom(matches.room(value)));
safe('faceit:status',()=>({...fs_().status(),builtIn:!!faceit.builtinKey()}));
safe('faceit:setKey',o=>{if(!o||typeof o!=='object')throw Error('Некорректные данные');return fs_().set({key:typeof o.key==='string'?o.key:undefined,token:typeof o.token==='string'?o.token:undefined});});
const fkey=()=>fs_().get().key||faceit.builtinKey();
safe('faceit:player',nick=>faceit.player(fkey(),nick));
safe('faceit:matches',({id,offset})=>faceit.matches(fkey(),id,offset||0));
// Скачивание: если у ключа есть доступ Downloads API — качаем сразу. Иначе открываем лобби матча в браузере
// пользователя (прямой demo_url FACEIT — внутренний адрес, не ссылка для скачивания) и ждём в «Загрузках»
// файл этого матча (имя содержит ID матча): когда он докачан — распаковываем и импортируем.
const watches=new Map();
function watchDownloads(matchId){watches.get(matchId)?.stop();const dir=app.getPath('downloads'),started=Date.now(),seen=new Map();
  const want=n=>n.toLowerCase().includes(matchId.toLowerCase())&&/\.dem(\.zst|\.gz)?$/i.test(n);
  const tick=async()=>{let names=[];try{names=fs.readdirSync(dir).filter(want);}catch{return;}
    for(const n of names){const f=path.join(dir,n);let st;try{st=fs.statSync(f);}catch{continue;}if(st.mtimeMs<started-5000)continue;
      const prev=seen.get(n);seen.set(n,st.size);if(prev!==st.size||!st.size)continue; // ждём, пока размер перестанет меняться
      stop();boot('FACEIT browser download found '+n);
      try{win?.webContents.send('faceit:progress',{matchId,stage:'unpack'});const out=faceitDir();fs.mkdirSync(out,{recursive:true});
        const dem=/\.dem$/i.test(n)?f:await faceit.unpack(f,out);win?.webContents.send('faceit:ready',{matchId,file:dem});}
      catch(e){win?.webContents.send('faceit:ready',{matchId,error:e.message});}
      return;}};
  const t=setInterval(tick,1500),limit=setTimeout(()=>{stop();win?.webContents.send('faceit:ready',{matchId,timeout:true});},20*60000);
  function stop(){clearInterval(t);clearTimeout(limit);watches.delete(matchId);}
  watches.set(matchId,{stop});}
safe('faceit:download',async matchId=>{if(!faceit.MATCH_RE.test(String(matchId)))throw Error('Некорректный ID матча');
  if(!fkey())return openRoom(matchId);
  try{return {file:await faceit.download({...fs_().get(),key:fkey()},matchId,faceitDir(),p=>win?.webContents.send('faceit:progress',p))};}
  catch(e){if(e.code!=='NO_DOWNLOAD_SCOPE')throw e;}
  return openRoom(matchId);});
async function openRoom(matchId){
  const room='https://www.faceit.com/ru/cs2/room/'+matchId;
  watchDownloads(matchId);
  try{if(process.env.FRAGFRAME_HEADLESS!=='1')await shell.openExternal(room);}
  catch(e){watches.get(matchId)?.stop();throw e;}
  win?.webContents.send('faceit:progress',{matchId,stage:'browser'});return {browser:true,matchId};}
safe('faceit:cancelWatch',id=>{watches.get(String(id))?.stop();return true;});
safe('faceit:open',u=>{const x=new URL(String(u));if(x.protocol!=='https:'||!['www.faceit.com','docs.faceit.com','developers.faceit.com'].includes(x.hostname))throw Error('Можно открыть только страницы faceit.com');return shell.openExternal(x.href);});
safe('faceit:folder',()=>{fs.mkdirSync(faceitDir(),{recursive:true});return shell.openPath(faceitDir());});
// --- «О программе», ссылки, свой фон ---
const LINKS={youtube:'https://www.youtube.com/@sheidone',discord:'https://discord.gg/aPXaVhJ9Hw',steam:'https://store.steampowered.com/about/',cs2:'steam://install/730',dotnet:'https://dotnet.microsoft.com/download/dotnet-framework/net481',nvidia:'https://www.nvidia.com/download/index.aspx'};
safe('window:action',action=>{
  if(action==='minimize')win.minimize();
  else if(action==='zoom')win.isMaximized()?win.unmaximize():win.maximize();
  else if(action==='close')win.close();
  else throw Error('Неизвестное действие окна');
});
safe('app:info',()=>({version:require('./package.json').version,mode:app.isPackaged?'Production':'Development',electron:process.versions.electron,node:process.versions.node,chrome:process.versions.chrome,os:process.platform+' '+process.arch+' '+require('node:os').release(),links:Object.keys(LINKS)}));
safe('open:link',k=>{if(!Object.hasOwn(LINKS,k))throw Error('Неизвестная ссылка');return shell.openExternal(LINKS[k]);});
safe('open:data',()=>shell.openPath(app.getPath('userData')));
safe('open:pathOf',k=>{if(!['game','ffmpeg','hlae','output'].includes(k))throw Error('Неизвестный путь');const v=settings[k];if(!v)throw Error('Путь не задан');if(k==='output'){fs.mkdirSync(v,{recursive:true});return shell.openPath(v);}if(!fs.existsSync(v))throw Error('Файл не найден: '+v);shell.showItemInFolder(v);return true;});
const BG_EXT=['png','jpg','jpeg','webp'],bgFile=()=>{const d=app.getPath('userData');const n=fs.readdirSync(d).find(x=>/^background\.(png|jpe?g|webp)$/i.test(x));return n?path.join(d,n):null;};
safe('ui:bg:get',()=>{const f=bgFile();if(!f)return null;const ext=path.extname(f).slice(1).toLowerCase();return 'data:image/'+(ext==='jpg'?'jpeg':ext)+';base64,'+fs.readFileSync(f).toString('base64');});
safe('ui:bg:choose',async()=>{const r=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:T('Изображение'),extensions:BG_EXT}]});if(r.canceled||!r.filePaths[0])return null;
  const src=r.filePaths[0],ext=path.extname(src).slice(1).toLowerCase();if(!BG_EXT.includes(ext))throw Error('Нужна картинка PNG, JPG или WEBP');if(fs.statSync(src).size>15*1024*1024)throw Error('Картинка больше 15 МБ');
  const old=bgFile();if(old&&path.resolve(old).toLowerCase()===path.resolve(src).toLowerCase())return true;if(old)fs.rmSync(old,{force:true});fs.copyFileSync(src,path.join(app.getPath('userData'),'background.'+ext));return true;});
safe('ui:bg:clear',()=>{const f=bgFile();if(f)fs.rmSync(f,{force:true});return true;});
// --- небеса: каталог 146 (как в CS.CHRONO), оригиналы с GameBanana для личного использования, импорт готовых материалов ---
const skyLib=require('./sky.cjs');let skies_;const skyRoot=()=>path.join(app.getPath('userData'),'skies');
safe('copy:id',async kind=>{
  const id=kind==='steam'?(await acc().get()).user?.steamid:kind==='device'?lic().deviceId():'';
  if(!/^(?:[0-9]{17}|[a-f0-9]{32})$/.test(id||''))throw Error('Не удалось скопировать ID');
  require('electron').clipboard.writeText(id);
  return true;
});
safe('license:status',()=>{lic().checkRevoked().catch(()=>{});return {...lic().status(),usage:lic().usage(),pending:lic().pending()};});
safe('license:activate',key=>{if(typeof key!=='string'||key.length>3000)throw Error('Неверный ключ');return lic().activate(key);});
safe('license:deactivate',()=>lic().deactivate());
safe('license:buy',async({plan,email}={})=>{if(typeof email!=='string'||email.length>254)throw Error('Укажи почту');const r=await lic().buy(String(plan),email.trim());await shell.openExternal(r.paymentUrl);return {order:r.order};});
safe('license:poll',()=>lic().poll());
// Отчёт для разработчика: ZIP с журналами задания без паролей, ключей и токенов
safe('queue:report',async id=>{const job=queue.find(x=>x.id===String(id));if(!job)throw Error('Задание не найдено');
  const os=require('node:os'),stamp=new Date().toISOString().replace(/[:.]/g,'-');const stage=path.join(app.getPath('temp'),'FRAGFRAME-report-'+stamp);fs.mkdirSync(stage,{recursive:true});
  const redact=t=>String(t).replace(/((?:api[_-]?key|app[_-]?key|token|password|passwd|secret|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,'$1[REDACTED]').replace(/FF1\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/g,'[LICENSE-KEY]').replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer [REDACTED]');
  const put=(name,text)=>{fs.mkdirSync(path.dirname(path.join(stage,name)),{recursive:true});fs.writeFileSync(path.join(stage,name),redact(text));};
  const copy=(src,name)=>{try{if(fs.existsSync(src)&&fs.statSync(src).size<20e6)put(name,fs.readFileSync(src,'utf8'));}catch{}};
  const safeSettings=Object.fromEntries(cap.keys.filter(k=>k in (settings||{})).map(k=>[k,settings[k]]));
  put('report.json',JSON.stringify({app:'FragFrame',version:require('./package.json').version,electron:process.versions.electron,node:process.versions.node,os:os.platform()+' '+os.release()+' '+os.arch(),cpu:os.cpus()[0]?.model,ramGB:Math.round(os.totalmem()/1073741824),createdAt:new Date().toISOString(),
    job:{id:job.id,status:job.status,error:job.error||'',phase:job.phase||'',clip:job.clip||0,clips:job.clips.length,resolution:job.resolution,fps:job.fps,captureFps:job.captureFps,encoder:job.encoder,demo:path.basename(job.demo||''),outputs:(job.outputs||[]).map(f=>path.basename(f))},settings:safeSettings},null,2));
  put('logs.txt',log.join('\n'));copy(path.join(profile,'boot.log'),'boot.log');
  if(job.workFolder&&fs.existsSync(job.workFolder)){for(const n of ['render.log','events.jsonl','summary.json','job.json'])copy(path.join(job.workFolder,n),'job/'+n);
    for(const d of fs.readdirSync(job.workFolder).filter(n=>/^clip_\d{3}$/.test(n)))copy(path.join(job.workFolder,d,'timeline.json'),'job/'+d+'/timeline.json');}
  const outDir=path.join(settings?.output||app.getPath('videos'),'FRAGFRAME reports');fs.mkdirSync(outDir,{recursive:true});const zip=path.join(outDir,'FRAGFRAME-report-'+job.id+'-'+stamp+'.zip');
  await new Promise((res,rej)=>require('node:child_process').execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-a','-c','-f',zip,'-C',stage,'.'],{windowsHide:true},e=>e?rej(Error('Не удалось создать ZIP: '+e.message)):res()));
  fs.rmSync(stage,{recursive:true,force:true});shell.showItemInFolder(zip);return zip;});
safe('system:check',()=>require('./system-check.cjs').check(settings,{pov:require('./pov.cjs'),reshade:require('./reshade.cjs'),demotools:require('./demotools.cjs')}));
safe('account:get',()=>acc().get());safe('account:login',()=>acc().login(win));safe('account:logout',async()=>{
  for(const other of BrowserWindow.getAllWindows()){
    if(other!==win && other.webContents.session===session.fromPartition(matches.STEAM))other.close();
  }
  const result=acc().logout();
  await session.fromPartition(matches.STEAM).clearStorageData();
  return result;
});safe('feedback:send',data=>feedback.send(data));
safe('admin:stats',days=>acc().adminStats(days));safe('admin:errors',days=>acc().adminErrors(days));safe('admin:fixed',(fp,fixed)=>acc().adminFixed(fp,fixed));
safe('admin:errorsReport',async days=>{const text=await acc().adminErrorsText(days);const f=path.join(app.getPath('downloads'),'FragFrame-errors-'+new Date().toISOString().slice(0,10)+'.md');fs.writeFileSync(f,text);shell.showItemInFolder(f);return path.basename(f);});
safe('error:ui',(message,stack)=>{sendError('ui','window',{message:String(message).slice(0,900),stack:String(stack||'').slice(0,4000)});return true;});
// Предпросмотр цветокоррекции: тот же фильтр FFmpeg, что и при экспорте, на кадре последнего готового клипа (или тестовой картинке)
const gradeSource=()=>require('./export.cjs').latestVideo(settings.output);
const shots=()=>require('./mapshots.cjs').create({game:settings.game,dir:path.join(app.getPath('userData'),'mapshots')});
safe('grade:maps',()=>shots().list());
safe('grade:preview',async (o,at)=>{const map=at&&typeof at==='object'?{file:shots().file(String(at.map),Number(at.i)||0),name:String(at.map)}:null,pos=map?0:at;const G=require('./grade.cjs');const v={};for(const k of Object.keys(G.DEFAULTS))if(o&&k in o)v[k]=o[k];G.validate(v);
  const vf=G.filter({...v,gradeEnabled:true});const src=map||gradeSource();const p=Math.max(0,Math.min(1,Number(pos)||0.5));
  const input=map?['-i',map.file]:src?['-ss',String(Math.max(0.1,p*3)),'-i',src.file]:['-f','lavfi','-i','testsrc2=s=960x540:d=1'];
  const run=f=>new Promise((res,rej)=>require('node:child_process').execFile(settings.ffmpeg,['-hide_banner','-loglevel','error',...input,'-frames:v','1','-vf','scale=960:-2'+(f?','+f:''),'-f','image2pipe','-c:v','mjpeg','-q:v','3','-'],{encoding:'buffer',windowsHide:true,maxBuffer:20e6,timeout:20000},(e,out)=>e||!out.length?rej(Error('Предпросмотр: '+(e?e.message:'нет кадра'))):res('data:image/jpeg;base64,'+out.toString('base64'))));
  let before,after;
  try{[before,after]=await Promise.all([run(''),run(vf)]);}
  // Клип короче выбранного момента: берём первый кадр.
  catch(e){if(!src||map)throw e;input[1]='0';[before,after]=await Promise.all([run(''),run(vf)]);}return {before,after,filter:vf,source:src?src.name:'тестовая картинка (готовых клипов пока нет)'};});
safe('telemetry:get',()=>({configured:tel().configured,enabled:!fs.existsSync(telOffFile())}));safe('telemetry:set',on=>{if(on)fs.rmSync(telOffFile(),{force:true});else{fs.writeFileSync(telOffFile(),'1');tel().clear();}return !fs.existsSync(telOffFile());});
safe('update:state',()=>upd().state());safe('update:check',()=>upd().check(updEmit));safe('update:download',async()=>{const st=await upd().download(updEmit);if(st.status==='ready'&&!active)await upd().install();return upd().state();});safe('update:cancel',()=>{upd().cancel();return true;});safe('update:install',()=>upd().install());
const skies=()=>{if(!skies_){skies_=skyLib.create(skyRoot());try{const n=skies_.cleanupLegacy(settings?.hlae);if(n)boot('sky: удалена старая коллекция Poly Haven ('+n+')');}catch(e){boot('sky cleanup: '+e.message);}}return skies_;};
syncSkies=hlae=>{try{if(!hlae)return;const n=skies().relocate(hlae);if(n)boot('sky: перенесено в текущую установку '+n);}catch(e){boot('sky relocate: '+e.message);}};
const skyProgress=p=>win?.webContents.send('sky:progress',p);const skyLog=t=>boot('sky: '+String(t).slice(-400));let skyAllStop=false;
safe('sky:list',()=>{syncSkies(settings.hlae);return skies().list();});safe('sky:preview',id=>skies().preview(id));safe('sky:tools',()=>skies().tools());
safe('sky:fav',({id,on})=>skies().fav(id,!!on));
safe('sky:get',async id=>skies().install(id,settings,skyProgress,skyLog));
safe('sky:getAll',async ids=>{if(!Array.isArray(ids)||ids.length>200)throw Error('Некорректный список');skyAllStop=false;const res={added:[],errors:[]};let n=0;
  for(const id of ids){if(skyAllStop)break;skyProgress({stage:'batch',n:++n,total:ids.length,id});try{await skies().install(id,settings,skyProgress,skyLog);res.added.push(id);}catch(e){res.errors.push(id+': '+e.message);if(/Отменено/.test(e.message))break;}}
  skyProgress({stage:'batchDone'});return res;});
safe('sky:cancel',()=>{skyAllStop=true;return skies().cancel();});
safe('sky:importChrono',()=>skies().importChrono(settings,skyProgress,skyLog));
safe('sky:importPick',async kind=>{const r=await dialog.showOpenDialog(win,kind==='folder'?{properties:['openDirectory','multiSelections']}:{properties:['openFile','multiSelections'],filters:[{name:T('Небо: материалы, архивы, грани, панорамы'),extensions:['vmat_c','7z','zip','rar','vtf','hdr','exr','png','jpg','jpeg','webp','tif','tiff','tga','bmp']}]});
  if(r.canceled||!r.filePaths.length)return null;return skies().importPaths(r.filePaths,settings,skyProgress,skyLog);});
safe('sky:remove',id=>skies().remove(id));safe('sky:clearCache',()=>skies().clearCache());safe('sky:cacheSize',()=>skies().cacheSize());
safe('sky:open',id=>{const c=skyLib.CATALOG.skies.find(x=>x.id===id);if(!c||!/^https:\/\/gamebanana\.com\/mods\/\d+$/.test(c.page))throw Error('Нет ссылки');return shell.openExternal(c.page);});
safe('sky:folder',()=>shell.openPath(skyRoot()));
safe('radar:import',async id=>{
  if(typeof id!=='string'||![...demos.values()].some(d=>d.players.some(p=>p.id===id)))throw Error('Сначала выберите игрока');
  const r=await dialog.showOpenDialog(win,{title:T('Радар · '+id),properties:['openFile'],filters:[{name:'cs2_machine_convars.vcfg',extensions:['vcfg']}]});
  if(r.canceled)return 0;
  return require('./radar.cjs').save(id,r.filePaths[0]);
});
const skinCatalog = require('./skin-catalog.cjs');
const skinLoadout = require('./skin-loadout.cjs');
safe('skins:list',()=>skinCatalog.catalog(settings.game,settings.language).models);
safe('skins:image',name=>skinCatalog.picture(skinCatalog.catalog(settings.game,settings.language),name));
safe('demo:parse',parse);for(const x of ['workshop','olddemo'])require('./workshop.cjs').clean(path.join(os.tmpdir(),'FragFrameStudio','preview',x)).catch(()=>{});safe('workshop:list',()=>require('./workshop.cjs').list(settings.game));safe('demo:preview',async ({file,player,start,end,overrides})=>{if(controller)throw Error('Сначала останови запись');if(!demos.has(file)||!demos.get(file).players.some(p=>p.id===player))throw Error('Демка или игрок не найдены');syncSkies(settings.hlae);await preview({...settings,...skinLoadout.snapshot(settings,demos.get(file)),...cap.pickFragment(overrides),demo:file,map:demos.get(file).map,player,start,end},s=>boot(s));return true;});// Фрагменты по фильтру (окно «Создание фрагментов»): picks = [{tick,victim}] из d.events, type kill|death, pov player|enemy.
// POV «игрок» — камера на выбранном игроке (убийца для kill, жертва для death), «враг» — на другой стороне килла.
safe('demo:victims',({file,player,clips,keep})=>{
  const d=demos.get(file);
  if(!d || !d.players.some(p=>p.id===player))throw Error('Демка или игрок не найдены');
  if(!Array.isArray(clips)||!clips.length||clips.length>2000)throw Error('Некорректные фрагменты');
  for(const c of clips) clipWindow(c,d,player);
  return require('./model.cjs').victimClips(d,clips,player,keep===true);
});
safe('demo:planPicks',({file,picks,type,pov,options})=>{const d=demos.get(file);if(!d)throw Error('Демка не импортирована');
  if(!Array.isArray(picks)||!picks.length||picks.length>2000)throw Error('Нет выбранных моментов');if(!['kill','death'].includes(type)||!['player','enemy'].includes(pov))throw Error('Некорректный фильтр');
  if(!Number.isFinite(options?.pre)||!Number.isFinite(options?.post)||options.pre<0||options.pre>30||options.post<1||options.post>30)throw Error('Интервал до: 0–30 сек., после: 1–30 сек.');
  return require('./model.cjs').planPicks(d,picks,type,pov,options);});
safe('demo:fullRounds',({file,player,lead})=>{const d=demos.get(file);if(!d)throw Error('Демка не импортирована');return fullRounds(d,String(player),{lead});});
safe('demo:plan',({file,player,picked,options})=>{let d=demos.get(file);if(!d)throw Error('Демка не импортирована');if(!Number.isFinite(options.pre)||!Number.isFinite(options.post)||options.pre<0||options.pre>30||options.post<1||options.post>30)throw Error('Интервал до: 0–30 сек., после: 1–30 сек.');return plan(d.events.filter(e=>e.attacker===player&&(!picked.length||picked.includes(e.tick))),{...options,maxTick:d.maxTick,roundList:d.roundList,trackEvents:true});});safe('queue:get',()=>({queue,active,log}));safe('queue:add',({file,player,clips,options})=>{let d=demos.get(file);if(!d||!d.players.some(p=>p.id===player))throw Error('Сначала импортируй демку и выбери игрока');require('./olddemo.cjs').assertPlayable(file);const util=Array.isArray(d.utility)?d.utility:[];clips=clips.map(c=>clipWindow(c,d,player)).map(c=>({...c,nades:util.filter(u=>u.player===String(c.pov||player)&&Number.isSafeInteger(u.throwTick)&&Number.isSafeInteger(u.tick)&&u.throwTick>=c.start-32&&u.throwTick<c.end).map(u=>({t:u.throwTick,d:u.tick,type:u.type}))}));let j={...settings,...skinLoadout.snapshot(settings,d),...Object.fromEntries(cap.keys.map(k=>[k,options[k]??settings[k]])),demo:file,player,clips,map:d.map,name:d.name,playerName:d.players.find(p=>p.id===player).name,status:'waiting',id:Date.now().toString()+Math.random().toString(16).slice(2,8)};validate(j);queue.push(j);emit();return j.id;});safe('queue:start',()=>{if(controller){if(controller.signal.aborted)throw Error('Запись ещё останавливается. Повтори через несколько секунд');return true;}if(!queue.some(x=>x.status==='waiting'))throw Error('Очередь пуста');void startQueue();return true;});safe('queue:stop',()=>{controller?.abort();return true});safe('queue:retry',id=>{const j=queue.find(x=>x.id===String(id));if(!j)throw Error('Задание не найдено');if(j.status==='running')throw Error('Задание уже записывается');for(const k of ['error','outputs','phase','clip','total','failedClips','lastStage','workFolder','resultFolder'])delete j[k];j.status='waiting';emit();if(!controller)void startQueue();return true;});safe('queue:remove',id=>{queue=queue.filter(j=>j.id!==id||j.status==='running');emit();return true;});safe('queue:folder',async id=>{
  const j=queue.find(x=>x.id===id);
  const dir=(j?.error&&!j?.outputs?.length?j?.workFolder:j?.resultFolder)||j?.workFolder;
  if(!dir||!fs.statSync(dir,{throwIfNoEntry:false})?.isDirectory())throw Error('Папка записи не найдена');
  const err=await shell.openPath(dir);
  if(err)throw Error(err);
});
safe('open:output',async()=>{fs.mkdirSync(settings.output,{recursive:true});await shell.openPath(settings.output);});safe('open:help',key=>{const urls={hlae:'https://www.advancedfx.org/download/',ffmpeg:'https://ffmpeg.org/download.html'};if(urls[key])return shell.openExternal(urls[key]);});});app.on('window-all-closed',()=>app.quit());
