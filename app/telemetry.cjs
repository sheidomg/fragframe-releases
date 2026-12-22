'use strict';
// Анонимная статистика для разработчика. Отправляется только если: задан сервер (license-server.json) и пользователь не выключил её.
// Содержимое: случайный ID установки, версия, тип события, число клипов, этап и текст ошибки без путей/SteamID. Никаких имён, почты, ключей, путей.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const TYPES=new Set(['app.start','render.done','render.partial','render.failed','render.stopped']);
function scrub(t,n){return String(t??'').replace(/[A-Za-z]:\\[^\s'"]*/g,'<path>').replace(/\d{17}/g,'<steamid>').replace(/FF1\.[\w-]+\.[\w-]+/g,'<key>').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'<email>').slice(0,n);}
function create({dir,server,version,enabled=()=>true,fetchImpl=globalThis.fetch}){
  const idFile=path.join(dir,'install-id');let id='';
  const installId=()=>{if(id)return id;try{id=fs.readFileSync(idFile,'utf8').trim();}catch{}if(!/^[0-9a-f]{32}$/.test(id)){id=crypto.randomBytes(16).toString('hex');try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(idFile,id);}catch{}}return id;};
  const build=(type,d={})=>{if(!TYPES.has(type))throw Error('Неизвестное событие '+type);const n=x=>Math.max(0,Math.min(10000,Math.floor(Number(x)||0)));
    return {install:installId(),version:String(version).slice(0,20),type,clips:n(d.clips),ok:n(d.ok),failed:n(d.failed),stage:scrub(d.stage,40),error:scrub(d.error,200),res:/^\d{3,4}x\d{3,4}$/.test(d.res||'')?d.res:'',fps:n(d.fps)};};
  async function send(type,d){if(!server||!enabled())return false;const body=JSON.stringify(build(type,d));
    try{const r=await fetchImpl(server.replace(/\/$/,'')+'/t',{method:'POST',headers:{'content-type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(8000)});return r.ok;}catch{return false;}}
  return {send,build,installId,configured:!!server};}
module.exports={create,scrub};
