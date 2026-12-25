'use strict';
// Анонимная статистика для разработчика. Отправляется только если: задан сервер (license-server.json) и пользователь не выключил её.
// Содержимое: случайный ID установки, версия, тип события, число клипов, этап и текст ошибки. К ошибке добавляется конец технического журнала.
// Пути, SteamID, ники, имя пользователя и ПК, адреса, почта, ключи и названия демок вырезаются до отправки.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const TYPES=new Set(['app.start','render.done','render.partial','render.failed','render.stopped','error']);
// names — имя пользователя, ПК и ники игроков: их нельзя узнать по виду, поэтому передаются отдельно.
function scrub(t,n,names=[]){let s=String(t??'');if(s.length>n*4+4000)s=s.slice(0,n*4+4000).replace(/\S{1,2000}$/,'');
  s=s.replace(/FF1\.[\w-]+\.[\w-]+/g,'<key>').replace(/Bearer\s+[\w.-]+/gi,'<key>').replace(/\b(token|password|passwd|secret|api[_-]?key|cookie|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,'$1$2<key>');
  s=s.replace(/\b(https?|steam|wss?):\/\/([^\s\/'"]+)[^\s'"]*/gi,(m,p,h)=>p+'://'+h.replace(/^.*@/,'')).replace(/[\w.+-]{1,64}@[\w-]{1,190}\.[\w.]{2,60}/g,'<email>');
  // Папки могут содержать пробелы («C:\\Users\\Иван Петров\\…»), последняя часть пути — до пробела.
  s=s.replace(/(?:\\\\[?.]\\)?\b[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n']*[\\/]+)*[^\\/:*?"<>|\s']*/g,'<path>').replace(/\\\\[\w.$-]+\\[^\s'"]*/g,'<path>');
  s=s.replace(/[^\s\\/"'<>|:]{1,200}\.(dem|rar|zst|mp4|mkv)\b/gi,'<file>.$1').replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,'<id>').replace(/\d{17}/g,'<steamid>').replace(/\[?U:1:\d+\]?|STEAM_\d:\d:\d+/g,'<steamid>').replace(/\b(?!127\.0\.0\.1\b|1\.\d\d\.)(?:\d{1,3}\.){3}\d{1,3}\b(?=:\d|[^\w.]|$)/g,'<ip>');
  for(const x of [...new Set(names.map(x=>String(x??'').trim()).filter(x=>x.length>1))].sort((a,b)=>b.length-a.length)){const q=x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');s=s.replace(new RegExp(x.length<4?'(?<![\\p{L}\\p{N}_])'+q+'(?![\\p{L}\\p{N}_])':q,'giu'),'<name>');}
  return s.slice(0,n);}
// Конец журнала записи: строки самой программы и только важные строки CS2 (в остальных бывают чат и ники).
function tail(text,names=[],max=7000){const out=String(text||'').split(/\r?\n/).filter(l=>{const i=l.indexOf('CS2: ');if(i<0||i>40)return l.trim()&&!/^(\S+Z )?([a-z][a-z0-9]*_[a-z0-9_]+|hidehud|volume)( |$)/.test(l);const m=l.slice(i+5);return !/\[(ALL|T|CT|ВСЕ|КТ|Т|SPEC)\]|\u200e/i.test(m)&&/fatal|crash|exception|incompatible|out of memory|device (removed|lost|hung)|NETWORK_DISCONNECT|steamworks/i.test(m);}).slice(-70).map(l=>scrub(l.replace(/^\d{4}-\d\d-\d\dT/,''),300,names));
  let s=out.join('\n');return s.length>max?s.slice(s.length-max):s;}
function create({dir,server,version,enabled=()=>true,fetchImpl=globalThis.fetch,names=()=>[]}){
  const idFile=path.join(dir,'install-id');let id='';
  const installId=()=>{if(id)return id;try{id=fs.readFileSync(idFile,'utf8').trim();}catch{}if(!/^[0-9a-f]{32}$/.test(id)){id=crypto.randomBytes(16).toString('hex');try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(idFile,id);}catch{}}return id;};
  const own=()=>{try{return names();}catch{return [];}};
  const build=(type,d={})=>{if(!TYPES.has(type))throw Error('Неизвестное событие '+type);const n=x=>Math.max(0,Math.min(10000,Math.floor(Number(x)||0)));
    return {install:installId(),version:String(version).slice(0,20),type,clips:n(d.clips),ok:n(d.ok),failed:n(d.failed),stage:scrub(d.stage,40,own()),error:scrub(d.error,900,own()),res:/^\d{3,4}x\d{3,4}$/.test(d.res||'')?d.res:'',fps:n(d.fps)};};
  async function send(type,d){if(!server||!enabled())return false;const body=JSON.stringify(build(type,d));
    try{const r=await fetchImpl(server.replace(/\/$/,'')+'/t',{method:'POST',headers:{'content-type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(8000)});return r.ok;}catch{return false;}}
  // Ошибки сначала пишутся на диск: если нет интернета или программа упала, они уйдут при следующем запуске.
  const queueFile=path.join(dir,'error-queue.json');const KINDS=new Set(['ui','main','action']),seen=new Set();let flushing=null;
  const load=()=>{try{const q=JSON.parse(fs.readFileSync(queueFile,'utf8'));return Array.isArray(q)?q.slice(-20):[];}catch{return [];}};
  const save=q=>{try{if(!q.length)return fs.rmSync(queueFile,{force:true});fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(queueFile+'.part',JSON.stringify(q.slice(-20)));fs.renameSync(queueFile+'.part',queueFile);}catch{}};
  function report(type,d={}){if(!server||!enabled())return false;const e={...build(type,d),eid:crypto.randomBytes(16).toString('hex')};
    if(type==='error'){e.kind=KINDS.has(d.kind)?d.kind:'main';const k=e.kind+'|'+e.stage+'|'+e.error;if(seen.has(k)||seen.size>=30)return false;seen.add(k);}
    e.detail=scrub(d.detail,8000,own());save([...load(),e]);void flush();return true;}
  async function run(){for(let e;(e=load()[0]);){if(!server||!enabled())return;let r;
      try{r=await fetchImpl(server.replace(/\/$/,'')+'/t',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(e),redirect:'error',signal:AbortSignal.timeout(8000)});}catch{return;}
      if(!r.ok&&r.status>=500)return;save(load().filter(x=>x.eid!==e.eid));}}
  const flush=()=>flushing||(flushing=run().finally(()=>{flushing=null;}));
  const clear=()=>save([]);
  return {send,report,flush,clear,build,installId,configured:!!server};}
module.exports={create,scrub,tail};
