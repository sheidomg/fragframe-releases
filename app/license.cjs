'use strict';
// Лицензия FragFrame Pro: ключ FF1.<payload>.<подпись Ed25519>, выдаётся сервером после оплаты lava.top
// (server/worker.js) и проверяется здесь без интернета встроенным открытым ключом. Ключ привязан к ПК (device).
// Free: до 1920×1080, 60 FPS, без Motion Blur и эффектов, водяной знак, 5 рендеров в день, до 60 с на рендер.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
// Адрес Worker после деплоя (см. server/README.md), например https://fragframe-licenses.<поддомен>.workers.dev. Пусто — оплата «не подключена».
const SERVER=(()=>{try{return require('./license-server.json').url||'';}catch{return '';}})(),PAYMENTS=(()=>{try{return require('./license-server.json').payments===true;}catch{return false;}})();
const needServer=()=>{if(!/^https:\/\/[a-z0-9.-]+\/?$/i.test(SERVER))throw Error('Оплата ещё не подключена: сервер ключей не развёрнут. Ключ можно активировать вручную.');return SERVER.replace(/\/$/,'');};
const FREE={maxW:1920,maxH:1080,fps:60,rendersPerDay:5,maxClipSec:60};
const PLAN_NAME={day:'Pro · день',week:'Pro · неделя',month:'Pro · месяц',custom:'Pro'};
const pubKey=()=>{const f=path.join(__dirname,'license-public.b64');return crypto.createPublicKey({key:Buffer.from(fs.readFileSync(f,'utf8').trim(),'base64'),format:'der',type:'spki'});};

let device_;
function deviceId(){if(device_)return device_;let guid='';
  try{guid=(String(execFileSync('reg.exe',['query','HKLM\\SOFTWARE\\Microsoft\\Cryptography','/v','MachineGuid'],{windowsHide:true,timeout:5000})).match(/MachineGuid\s+REG_SZ\s+([0-9a-f-]{36})/i)||[])[1]||'';}catch{}
  if(!guid)guid=require('os').hostname()+'|'+require('os').userInfo().username;// запасной вариант
  return device_=crypto.createHash('sha256').update('fragframe-device:'+guid.toLowerCase()).digest('hex').slice(0,32);}

// Разбор и проверка подписи ключа; now — для тестов
function verify(key,dev=deviceId(),now=Date.now()){const m=/^FF1\.([A-Za-z0-9_-]{10,2000})\.([A-Za-z0-9_-]{40,200})$/.exec(String(key||'').trim());if(!m)return {ok:false,error:'Неверный формат ключа'};
  let ok=false;try{ok=crypto.verify(null,Buffer.from(m[1]),pubKey(),Buffer.from(m[2],'base64url'));}catch{}if(!ok)return {ok:false,error:'Подпись ключа не прошла проверку'};
  let p;try{p=JSON.parse(Buffer.from(m[1],'base64url').toString('utf8'));}catch{return {ok:false,error:'Повреждённый ключ'};}
  if(p.v!==1||!Number.isFinite(p.exp))return {ok:false,error:'Неподдерживаемый ключ'};
  if(p.dev!==dev)return {ok:false,error:'Ключ выдан для другого ПК'};
  if(p.exp<=now)return {ok:false,expired:true,error:'Срок ключа истёк',payload:p};
  return {ok:true,payload:p};}

// Бесплатный период: app/license-config.json {"freeForAll":true} — все функции Pro без ключа и без водяного знака
const CONFIG=(()=>{try{return require('./license-config.json');}catch{return {};}})();
function create(root,opt={}){const freeForAll=opt.freeForAll??CONFIG.freeForAll===true;fs.mkdirSync(root,{recursive:true});const F=n=>path.join(root,n);
  const read=(n,d)=>{try{return JSON.parse(fs.readFileSync(F(n),'utf8'));}catch{return d;}};const write=(n,o)=>{fs.writeFileSync(F(n)+'.part',JSON.stringify(o));fs.renameSync(F(n)+'.part',F(n));};
  // защита от перевода часов назад: запоминаем максимальное увиденное время
  const clock=()=>{const s=read('clock.json',{max:0});const now=Date.now();if(now>s.max)write('clock.json',{max:now});return Math.max(now,s.max-36e5);};
  function status(){const dev=deviceId();const st=read('license.json',null);const base={device:dev,free:FREE,serverReady:/^https:\/\//.test(SERVER)&&PAYMENTS,serverOnline:/^https:\/\//.test(SERVER)};
    const promo={...base,pro:true,promo:true,plan:'promo',planName:'Бесплатный период'};if(!st?.key)return freeForAll?promo:{...base,pro:false};const v=verify(st.key,dev,clock());
    if(!v.ok)return freeForAll?promo:{...base,pro:false,error:v.error,expired:!!v.expired,plan:v.payload?.plan};
    return {...base,pro:true,plan:v.payload.plan,planName:PLAN_NAME[v.payload.plan]||'Pro',exp:v.payload.exp,order:v.payload.ord};}
  function activate(key){const v=verify(key,deviceId(),clock());if(!v.ok)throw Error(v.error);
    const cur=read('license.json',null);const curV=cur?.key&&verify(cur.key,deviceId(),clock());
    if(curV?.ok&&curV.payload.exp>v.payload.exp)throw Error('У тебя уже есть ключ с более поздним сроком');write('license.json',{key:String(key).trim(),at:Date.now()});return status();}
  function deactivate(){try{fs.rmSync(F('license.json'),{force:true});}catch{}return status();}
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  function usage(){const u=read('usage.json',{day:'',renders:0});return u.day===today()?u:{day:today(),renders:0};}
  function addUsage(n){const u=usage();u.renders+=n;write('usage.json',u);return u;}
  // Подготовка задания к записи: для Free — проверка лимитов и понижение до разрешённых параметров
  function prepareJob(j,log=()=>{}){const st=status();if(st.pro)return {job:j,pro:true};
    const u=usage(),left=FREE.rendersPerDay-u.renders;
    if(j.clips.length>left)throw Error('Free: '+FREE.rendersPerDay+' рендеров в день, осталось '+Math.max(0,left)+'. В задании '+j.clips.length+'. Без лимитов — FragFrame Pro.');
    for(const c of j.clips){const sec=(c.end-c.start)/64;if(sec>FREE.maxClipSec+0.5)throw Error('Free: фрагмент до '+FREE.maxClipSec+' с (сейчас '+sec.toFixed(1)+' с). Длиннее — FragFrame Pro.');}
    const x={...j,watermark:true};const notes=[];const [w,h]=String(j.resolution).split('x').map(Number);
    if(!(w<=FREE.maxW&&h<=FREE.maxH)){x.resolution='1920x1080';notes.push('разрешение '+j.resolution+' → 1920x1080');}
    if(x.fps>FREE.fps){x.fps=60;notes.push('FPS '+j.fps+' → 60');}
    const strip=o=>{const r={...o};if(r.captureFps>x.fps){r.captureFps=x.fps;}for(const k of ['fogEnabled','rainEnabled','wetEnabled','lightningEnabled','skins','dofNear','gradeEnabled'])r[k]=false;r.dof='off';r.skyMaterial='';return r;};
    if(x.captureFps>x.fps)notes.push('Motion Blur выключен');if(x.skyMaterial||x.skins||require('./reshade.cjs').needed(x))notes.push('эффекты (небо, ReShade, скины) выключены');
    Object.assign(x,strip(x));x.clips=j.clips.map(c=>c.overrides?{...c,overrides:strip(c.overrides)}:c);
    log('FragFrame Free: водяной знак'+(notes.length?', '+notes.join(', '):'')+'. Все качества и эффекты — FragFrame Pro.');return {job:x,pro:false};}
  // Покупка через сервер: создать счёт lava.top и опрашивать статус
  async function buy(plan,email){if(!PAYMENTS)throw Error('Оплата ещё не подключена');if(!/^(day|week|month)$/.test(plan))throw Error('Неизвестный тариф');const r=await fetch(needServer()+'/buy',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({plan,email,device:deviceId()}),signal:AbortSignal.timeout(30000)});
    const b=await r.json().catch(()=>({}));if(!r.ok)throw Error(b.error||('Сервер ответил '+r.status));
    if(!/^https:\/\/([a-z0-9-]+\.)*lava\.top\//i.test(b.paymentUrl||'')||!/^[0-9a-f-]{36}$/i.test(b.order||''))throw Error('Сервер вернул неожиданную ссылку оплаты');write('pending.json',{order:b.order,plan,at:Date.now()});return b;}
  async function poll(){const p=read('pending.json',null);if(!p)return {status:'none'};const r=await fetch(needServer()+'/status?order='+encodeURIComponent(p.order)+'&device='+deviceId(),{signal:AbortSignal.timeout(20000)});
    const b=await r.json().catch(()=>({}));if(!r.ok)throw Error(b.error||('Сервер ответил '+r.status));
    if(b.status==='paid'&&b.key){activate(b.key);fs.rmSync(F('pending.json'),{force:true});return {status:'paid',license:status()};}return {status:b.status||'pending',order:p.order};}
  const pending=()=>read('pending.json',null);
  // Отзыв ключа при возврате денег: проверка раз в сутки, без интернета ключ продолжает работать
  async function checkRevoked(){const st=status();if(!st.pro||!st.order||/^manual-/.test(st.order)||!st.serverOnline)return false;const c=read('revoked-check.json',{at:0});if(Date.now()-c.at<864e5)return false;
    try{const r=await fetch(needServer()+'/revoked?order='+encodeURIComponent(st.order),{signal:AbortSignal.timeout(15000)});const b=await r.json();write('revoked-check.json',{at:Date.now()});if(r.ok&&b.revoked===true){deactivate();return true;}}catch{}return false;}
  return {status,activate,deactivate,usage,addUsage,prepareJob,buy,poll,pending,checkRevoked,deviceId};}
module.exports={create,verify,deviceId,FREE,SERVER};
