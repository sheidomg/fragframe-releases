'use strict';
// HUD «как у игрока»: сборка AfxHookSource2 с mirv_pov из открытого форка WangChuDi/advancedfx (AGPL-3.0-only,
// исходники рядом в third_party/mirv-pov). Официальный <HLAE>\x64\AfxHookSource2.dll не трогаем: копия кладётся в
// <HLAE>\x64pov\ — DLL считает папкой HLAE родителя своей папки, поэтому ресурсы HLAE (небо, скрипты) остаются доступны.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const DLL_SHA256='3a9ab8026a28db893c912372db7a8bab51847775d4c9975ce9a2803b1684c65d';
const HLAE_VERSION='2.193.2';

function source(){const c=[];if(process.resourcesPath)c.push(path.join(process.resourcesPath,'mirv-pov'));c.push(path.join(__dirname,'..','third_party','mirv-pov'));
  return c.find(d=>fs.existsSync(path.join(d,'AfxHookSource2.dll')))||'';}
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function status(){const d=source();if(!d)return {available:false,reason:'Сборка mirv_pov не найдена'};
  const ok=sha(path.join(d,'AfxHookSource2.dll'))===DLL_SHA256;return ok?{available:true,dir:d,hlae:HLAE_VERSION}:{available:false,reason:'Контрольная сумма сборки mirv_pov не совпала'};}

// Возвращает путь к DLL для -hookDllPath; копирует при отсутствии или несовпадении хэша.
function install(hlaeExe){const st=status();if(!st.available)throw Error(st.reason);
  const dst=path.join(path.dirname(hlaeExe),'x64pov');const f=path.join(dst,'AfxHookSource2.dll');
  if(!fs.existsSync(f)||sha(f)!==DLL_SHA256){fs.mkdirSync(dst,{recursive:true});fs.copyFileSync(path.join(st.dir,'AfxHookSource2.dll'),f+'.part');fs.renameSync(f+'.part',f);
    for(const n of ['LICENSE','LICENSE-AGPL-3.0.txt','MIRV_POV_LICENSE.md','NOTICE.md','RELEASE.json'])try{fs.copyFileSync(path.join(st.dir,n),path.join(dst,n));}catch{}}
  // Хук грузится через LoadLibrary из x64pov: рядом должны лежать его зависимости (OpenEXR, MSVC runtime, api-ms-*) из <HLAE>\x64,
  // иначе Windows молча не загружает DLL и CS2 стартует без HLAE («Unknown command mirv_…»).
  const src=path.join(path.dirname(hlaeExe),'x64');let deps=0;if(!fs.existsSync(src))throw Error('Не найдена папка HLAE x64: '+src);
  for(const n of fs.readdirSync(src)){if(!/\.dll$/i.test(n)||/^AfxHookSource2?\.dll$/i.test(n))continue;const a=path.join(src,n),b=path.join(dst,n);
    try{if(!fs.existsSync(b)||fs.statSync(b).size!==fs.statSync(a).size)fs.copyFileSync(a,b);deps++;}catch(e){throw Error('Не удалось скопировать зависимость хука '+n+': '+e.message);}}
  const missing=REQUIRED.filter(n=>!fs.existsSync(path.join(dst,n)));if(missing.length)throw Error('Для mirv_pov не хватает библиотек HLAE: '+missing.join(', '));
  if(sha(f)!==DLL_SHA256)throw Error('Не удалось установить mirv_pov в папку HLAE');return f;}
const REQUIRED=['OpenEXR-3_3.dll','OpenEXRCore-3_3.dll','Iex-3_3.dll','IlmThread-3_3.dll','Imath-3_1.dll','msvcp140.dll','vcruntime140.dll','vcruntime140_1.dll'];

const file=hlaeExe=>path.join(path.dirname(hlaeExe),'x64pov','AfxHookSource2.dll');
module.exports={status,install,file,DLL_SHA256,HLAE_VERSION};
