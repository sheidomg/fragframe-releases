'use strict';
// Проверка компонентов на ПК пользователя: что встроено в FRAGFRAME, что нужно поставить самому (Steam/CS2, драйвер).
// level: ok — всё хорошо; warn — работает с ограничениями; error — запись невозможна.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const regDword=(key,name)=>new Promise(r=>cp.execFile('reg.exe',['query',key,'/v',name],{windowsHide:true,timeout:5000},(e,out)=>{const m=!e&&/REG_DWORD\s+0x([0-9a-f]+)/i.exec(out||'');r(m?parseInt(m[1],16):null);}));
async function check(s,{reg=regDword,sys32=path.join(process.env.SystemRoot||'C:\\Windows','System32'),pov,reshade,demotools,statfs=fs.statfsSync}={}){
  const out=[],add=(id,name,level,detail,fix)=>out.push({id,name,level,detail,fix:fix||null});const ex=p=>!!p&&fs.existsSync(p);
  const steam=path.join(require('./steam.cjs').root(),'steam.exe');
  add('steam','Steam',ex(steam)||ex(s.game)?'ok':'error',ex(steam)?'Установлен':(ex(s.game)?'Найден по папке CS2':'Не найден'),ex(steam)||ex(s.game)?null:{text:'Скачать Steam',link:'steam'});
  add('cs2','Counter-Strike 2',ex(s.game)?'ok':'error',ex(s.game)?s.game:'cs2.exe не найден',ex(s.game)?null:{text:'Установить CS2 в Steam',link:'cs2'});
  const hlaeOk=ex(s.hlae),hookDir=hlaeOk?path.join(path.dirname(s.hlae),'x64'):'';
  add('hlae','HLAE (запись из демок)',hlaeOk?'ok':'error',hlaeOk?(s.hlae.includes(path.sep+'tools'+path.sep)?'Встроен в FRAGFRAME':s.hlae):'Не найден — переустанови FRAGFRAME');
  if(hlaeOk){const need=['AfxHookSource2.dll','OpenEXR-3_3.dll','msvcp140.dll','vcruntime140.dll','vcruntime140_1.dll'].filter(n=>!ex(path.join(hookDir,n)));add('hook','Хук HLAE для CS2',need.length?'error':'ok',need.length?'Нет файлов: '+need.join(', '):'Все библиотеки на месте');}
  const ffOk=ex(s.ffmpeg),probe=ffOk?path.join(path.dirname(s.ffmpeg),'ffprobe.exe'):'';
  add('ffmpeg','FFmpeg / FFprobe (кодирование и проверка видео)',ffOk&&ex(probe)?'ok':'error',ffOk?(ex(probe)?'Встроены':'Нет ffprobe.exe рядом с ffmpeg.exe'):'Не найден — переустанови FRAGFRAME');
  const net=await reg('HKLM\\SOFTWARE\\Microsoft\\NET Framework Setup\\NDP\\v4\\Full','Release');
  add('dotnet','.NET Framework 4.8 (для HLAE)',net>=528040?'ok':(net?'warn':'error'),net>=528040?'Установлен':(net?'Старая версия .NET 4.x':'Не найден'),net>=528040?null:{text:'Скачать .NET Framework 4.8.1',link:'dotnet'});
  const nv=ex(path.join(sys32,'nvEncodeAPI64.dll'));
  add('nvenc','Видеокарта NVIDIA (NVENC)',nv?'ok':'warn',nv?'Драйвер с NVENC установлен':'Нет NVENC — кодирование пойдёт через процессор (медленнее)',nv?null:{text:'Драйверы NVIDIA',link:'nvidia'});
  try{const st=pov?.status?.();if(st)add('pov','HUD как у игрока (mirv_pov)',st.available?'ok':'warn',st.available?'Встроен':st.reason);}catch(e){add('pov','HUD как у игрока (mirv_pov)','warn',e.message);}
  try{const st=reshade?.status?.();if(st)add('reshade','ReShade (погода, туман, DOF)',st.ok===false?'warn':'ok',st.ok===false?st.error:'Встроен');}catch(e){add('reshade','ReShade (погода, туман, DOF)','warn',e.message);}
  try{if(demotools){demotools.install();add('skins','Скины (DemoTools2)','ok','Встроен');}}catch(e){add('skins','Скины (DemoTools2)','warn',e.message);}
  try{if(s.output){let d=s.output;while(!fs.existsSync(d)&&path.dirname(d)!==d)d=path.dirname(d);const f=statfs(d);const gb=Number(f.bavail)*Number(f.bsize)/1073741824;add('disk','Место на диске для записи',gb<10?'error':gb<40?'warn':'ok',gb.toFixed(0)+' ГБ свободно в '+d+(gb<40?' — захват 900 FPS занимает много места':''));}}catch{}
  return {items:out,ready:!out.some(x=>x.level==='error')};}
module.exports={check};
