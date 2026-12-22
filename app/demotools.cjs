'use strict';
// Скины в демках: DemoTools2 (https://github.com/janglijoshi/DemoTools2, MIT). Загружается в CS2 командой HLAE
// `mirv_loadlibrary` после запуска игры; сам работает только при -insecure и только в демках. Окно скинов — отдельное
// окно Windows (Insert), в кадр записи не попадает. Выбранные скины DemoTools2 хранит в DemoTools2.cfg рядом с DLL,
// поэтому DLL копируется в постоянную папку пользователя, а не во временную.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const DLL_SHA256='c7b95adfade232f57e6b9f817a2711c791f965edf8a5c7131c05db90dca8919e',VERSION='2.3';

function source(){const c=[];if(process.resourcesPath)c.push(path.join(process.resourcesPath,'demotools2'));c.push(path.join(__dirname,'..','third_party','demotools2'));
  return c.find(d=>fs.existsSync(path.join(d,'DemoTools2.dll')))||'';}
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const home=()=>path.join(process.env.LOCALAPPDATA||require('os').homedir(),'FragFrameStudio','demotools2');

function install(dir=home()){const src=source();if(!src)throw Error('DemoTools2 не найден в сборке');
  if(sha(path.join(src,'DemoTools2.dll'))!==DLL_SHA256)throw Error('Контрольная сумма DemoTools2 не совпала');
  const f=path.join(dir,'DemoTools2.dll');
  if(!fs.existsSync(f)||sha(f)!==DLL_SHA256){fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(path.join(src,'DemoTools2.dll'),f+'.part');fs.renameSync(f+'.part',f);
    for(const n of ['LICENSE','NOTICE.md'])try{fs.copyFileSync(path.join(src,n),path.join(dir,n));}catch{}}
  if(/[";\r\n\0]/.test(f))throw Error('Недопустимый путь DemoTools2');return f;}

// Команда загрузки для консоли CS2 (путь проверен выше на опасные символы)
const loadCommand=f=>'mirv_loadlibrary "'+f.replace(/\\/g,'/')+'"';
module.exports={install,loadCommand,home,DLL_SHA256,VERSION};
