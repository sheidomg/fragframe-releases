'use strict';
// FACEIT Data API v4 (https://open.faceit.com/data/v4) и Downloads API (POST /download/v2/demos/download).
// Ключ пользователя хранится зашифрованным (Electron safeStorage / Windows DPAPI) в профиле, наружу не отдаётся.
// Запросы — только из main-процесса; renderer получает уже проверенные данные.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),zlib=require('node:zlib');
const {pipeline}=require('node:stream/promises');const {Readable,Transform}=require('node:stream');

const API='https://open.faceit.com/data/v4';
const DOWNLOAD='https://open.faceit.com/download/v2/demos/download';
const KEY_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE=/^[A-Za-z0-9._~+/=-]{20,4096}$/;
const NICK_RE=/^[A-Za-z0-9_.\-]{2,32}$/;
const ID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MATCH_RE=/^1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store(dir,safe){
  const file=path.join(dir,'faceit.bin');
  const read=()=>{try{if(!safe.isEncryptionAvailable())return {};return JSON.parse(safe.decryptString(fs.readFileSync(file)));}catch{return {};}};
  return {
    status(){const s=read();return {hasKey:!!s.key,hasDownloadToken:!!s.token,encryption:safe.isEncryptionAvailable()};},
    get:read,
    set({key,token}){if(!safe.isEncryptionAvailable())throw Error('Шифрование Windows недоступно — ключ не сохранён');
      const cur=read(),next={...cur};
      if(key!==undefined){if(key===''){delete next.key;}else{key=String(key).trim();if(!KEY_RE.test(key))throw Error('Ключ FACEIT имеет вид xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');next.key=key;}}
      if(token!==undefined){if(token===''){delete next.token;}else{token=String(token).trim();if(!TOKEN_RE.test(token))throw Error('Некорректный токен Downloads API');next.token=token;}}
      fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file,safe.encryptString(JSON.stringify(next)));return this.status();}};
}

class FaceitError extends Error{constructor(msg,code){super(msg);this.code=code;}}
async function api(key,url,init={}){
  if(!key)throw new FaceitError('Добавь ключ FACEIT API в разделе «FACEIT»','NO_KEY');
  let r;try{r=await fetch(url,{...init,headers:{Accept:'application/json',Authorization:'Bearer '+key,...(init.headers||{})},signal:AbortSignal.timeout(20000)});}
  catch(e){throw new FaceitError('Нет связи с FACEIT: '+(e.cause?.code||e.message),'NETWORK');}
  if(r.status===400||r.status===401){let b='';try{b=await r.text();}catch{}if(r.status===401||/invalid_token|not recognised/i.test(b))throw new FaceitError('FACEIT не узнал ключ (invalid_token). Скопируй Server side ключ из App Studio заново','BAD_KEY');throw new FaceitError('FACEIT отклонил запрос (400)','HTTP');}
  if(r.status===401)throw new FaceitError('FACEIT отклонил ключ (401). Проверь, что это Server side ключ из App Studio','BAD_KEY');
  if(r.status===403)throw new FaceitError('FACEIT отказал в доступе (403). Проверь ключ: нужен Server side ключ из App Studio','FORBIDDEN');
  if(r.status===404)throw new FaceitError('Не найдено на FACEIT','NOT_FOUND');
  if(r.status===429)throw new FaceitError('FACEIT ограничил частоту запросов. Подожди минуту','RATE');
  if(!r.ok)throw new FaceitError('FACEIT ответил '+r.status,'HTTP');
  return r.json();
}
const str=(x,max=80)=>typeof x==='string'?x.slice(0,max):'';
const num=x=>Number.isFinite(Number(x))?Number(x):null;
const httpsUrl=(u,hosts)=>{try{const x=new URL(u);return x.protocol==='https:'&&(!hosts||hosts.some(h=>x.hostname===h||x.hostname.endsWith('.'+h)))?x.href:'';}catch{return '';}};

async function player(key,nickname){
  nickname=String(nickname||'').trim();if(!NICK_RE.test(nickname))throw Error('Ник FACEIT: 2–32 символа, латиница, цифры, _ . -');
  let p;try{p=await api(key,API+'/players?nickname='+encodeURIComponent(nickname)+'&game=cs2');}
  catch(e){if(e.code!=='NOT_FOUND')throw e;
    // Точный поиск FACEIT учитывает регистр: ищем похожие ники и берём совпадение без учёта регистра.
    const r=await api(key,API+'/search/players?nickname='+encodeURIComponent(nickname)+'&game=cs2&offset=0&limit=20');const items=(r.items||[]).filter(x=>ID_RE.test(x.player_id||''));
    const hit=items.find(x=>String(x.nickname).toLowerCase()===nickname.toLowerCase());
    if(!hit){const sim=items.slice(0,6).map(x=>str(x.nickname,40)).filter(Boolean);throw new FaceitError('Игрок «'+nickname+'» не найден на FACEIT'+(sim.length?'. Похожие ники: '+sim.join(', '):''),'NOT_FOUND');}
    p=await api(key,API+'/players/'+hit.player_id);}
  const g=p.games?.cs2||{};
  if(!ID_RE.test(p.player_id||''))throw Error('FACEIT вернул некорректный ID игрока');
  return {id:p.player_id,nickname:str(p.nickname,40),avatar:httpsUrl(p.avatar,['faceit-cdn.net','faceit.com']),country:str(p.country,4),level:num(g.skill_level),elo:num(g.faceit_elo),
    steam:/^\d{17}$/.test(p.steam_id_64||'')?p.steam_id_64:'',url:'https://www.faceit.com/ru/players/'+encodeURIComponent(p.nickname||nickname)};
}

// Ограничение параллельности, чтобы не упереться в лимит FACEIT.
async function mapLimit(list,n,fn){const out=new Array(list.length);let i=0;await Promise.all(Array.from({length:Math.min(n,list.length)},async()=>{while(i<list.length){const k=i++;out[k]=await fn(list[k]).catch(e=>({error:e.message}));}}));return out;}

function summarize(m,stats,playerId){
  const f=['faction1','faction2'].find(t=>(m.teams?.[t]?.roster||[]).some(p=>p.player_id===playerId));
  const score=m.results?.score||{},mine=f?num(score[f]):null,other=f?num(score[f==='faction1'?'faction2':'faction1']):null;
  const round=stats?.rounds?.[0],ps=(round?.teams||[]).flatMap(t=>t.players||[]).find(p=>p.player_id===playerId)?.player_stats||{};
  return {id:m.match_id,map:str(m.voting?.map?.pick?.[0]||round?.round_stats?.Map,32),finished:num(m.finished_at),status:str(m.status,20),
    result:f&&m.results?.winner?(m.results.winner===f?'win':'loss'):'',score:mine!==null&&other!==null?mine+':'+other:str(round?.round_stats?.Score,16),
    team:str(m.teams?.[f]?.name,40),enemy:str(m.teams?.[f==='faction1'?'faction2':'faction1']?.name,40),
    k:num(ps.Kills),d:num(ps.Deaths),a:num(ps.Assists),adr:num(ps.ADR),hs:num(ps['Headshots %']),
    hasDemo:Array.isArray(m.demo_url)&&m.demo_url.length>0,url:'https://www.faceit.com/ru/cs2/room/'+m.match_id};
}
async function matches(key,playerId,offset=0){
  if(!ID_RE.test(String(playerId)))throw Error('Некорректный ID игрока');if(!Number.isInteger(offset)||offset<0||offset>1000)throw Error('Некорректное смещение');
  const h=await api(key,API+'/players/'+playerId+'/history?game=cs2&offset='+offset+'&limit=10');
  const ids=(h.items||[]).map(x=>x.match_id).filter(x=>MATCH_RE.test(x||''));
  return mapLimit(ids,4,async id=>{const [m,s]=await Promise.all([api(key,API+'/matches/'+id),api(key,API+'/matches/'+id+'/stats').catch(()=>null)]);return summarize(m,s,playerId);});
}

// Распаковка .dem.zst / .dem.gz → .dem (потоково, с лимитом размера).
const LIMIT=3*1024**3;
function limiter(){let n=0;return new Transform({transform(c,_e,cb){n+=c.length;if(n>LIMIT)cb(Error('Демка больше 3 ГБ — остановлено'));else cb(null,c);}});}
const unpacking=new Map();
async function unpack(file,outDir){
  if(!/\.(zst|gz|bz2)$/i.test(file))return file;
  const st=await fsp.stat(file);
  if(st.size>LIMIT)throw Error('Архив больше 3 ГБ');
  await fsp.mkdir(outDir,{recursive:true});
  const base=path.basename(file).replace(/\.(zst|gz|bz2)$/i,'').replace(/\.dem$/i,'');
  const hash=require('node:crypto').createHash('sha256').update(JSON.stringify([file,st.size,st.mtimeMs])).digest('hex').slice(0,12);
  const out=path.join(outDir,base.slice(0,110)+'-'+hash+'.dem');
  if(unpacking.has(out))return unpacking.get(out);
  const run=async()=>{
    if((await fsp.stat(out).catch(()=>null))?.size)return out;
    const tmp=out+'.'+require('node:crypto').randomUUID()+'.part';
    try{
      if(/\.bz2$/i.test(file))await require('./matches.cjs').unpackBz(file,tmp,LIMIT);
      else await pipeline(fs.createReadStream(file),/\.zst$/i.test(file)?zlib.createZstdDecompress():zlib.createGunzip(),limiter(),fs.createWriteStream(tmp,{flags:'wx'}));
      const handle=await fsp.open(tmp,'r');
      const sig=Buffer.alloc(8);
      try{await handle.read(sig,0,8,0);}finally{await handle.close();}
      if(sig.toString('ascii')!=='PBDEMS2\0')throw Error('Внутри архива нет демки CS2');
      await fsp.rename(tmp,out);
      return out;
    } catch(e){await fsp.rm(tmp,{force:true});throw Error('Не удалось распаковать демку: '+e.message);}
  };
  unpacking.set(out,run());
  try{return await unpacking.get(out);}finally{unpacking.delete(out);}
}

async function download(creds,matchId,outDir,progress){
  if(!MATCH_RE.test(String(matchId)))throw Error('Некорректный ID матча');
  const m=await api(creds.key,API+'/matches/'+matchId);
  const resource=(m.demo_url||[]).map(u=>httpsUrl(u)).find(Boolean);if(!resource)throw new FaceitError('У этого матча нет демки на FACEIT','NO_DEMO');
  const name=(path.basename(new URL(resource).pathname).replace(/[^A-Za-z0-9._-]/g,'_')||matchId+'.dem.zst').slice(0,120);
  if(!/\.dem(?:\.(?:zst|gz))?$/i.test(name))throw new FaceitError('Открой комнату матча в браузере','NO_DOWNLOAD_SCOPE');
  const final=path.join(outDir,name.replace(/\.(zst|gz)$/i,''));if(fs.existsSync(final))return final;
  let r;try{r=await api(creds.token||creds.key,DOWNLOAD,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource_url:resource})});}
  catch(e){if(e.code==='FORBIDDEN'||e.code==='BAD_KEY')throw new FaceitError('Скачивание через API закрыто: у ключа нет доступа «Downloads API». Его выдаёт FACEIT по заявке. Открой матч на FACEIT и скачай демку там — затем импортируй .dem.zst','NO_DOWNLOAD_SCOPE');throw e;}
  const url=httpsUrl(r?.payload?.download_url);if(!url)throw Error('FACEIT не вернул ссылку на скачивание');
  fs.mkdirSync(outDir,{recursive:true});const tmp=path.join(outDir,name+'.part');
  const res=await fetch(url,{signal:AbortSignal.timeout(30*60000)});if(!res.ok||!res.body)throw Error('Загрузка демки: ответ '+res.status);
  const total=num(res.headers.get('content-length'));let got=0,last=0;
  const meter=new Transform({transform(c,_e,cb){got+=c.length;const now=Date.now();if(now-last>250){last=now;progress?.({matchId,got,total});}cb(null,c);}});
  try{await pipeline(Readable.fromWeb(res.body),meter,limiter(),fs.createWriteStream(tmp));}catch(e){await fsp.rm(tmp,{force:true});throw Error('Загрузка прервана: '+e.message);}
  const packed=path.join(outDir,name);await fsp.rename(tmp,packed);progress?.({matchId,got,total,stage:'unpack'});
  const dem=await unpack(packed,outDir);
  if(dem!==packed){await fsp.rename(dem,final);await fsp.rm(packed,{force:true});}
  return final;
}
// Локальная настройка разработки. В дистрибутив личный ключ не входит.
let builtin;function builtinKey(){if(builtin!==undefined)return builtin;builtin='';
  for(const f of [process.resourcesPath&&path.join(process.resourcesPath,'faceit-app-key.txt'),path.join(__dirname,'..','faceit-app-key.txt')].filter(Boolean)){
    try{const k=fs.readFileSync(f,'utf8').trim();if(KEY_RE.test(k)){builtin=k;break;}}catch{}}
  return builtin;}
module.exports={builtinKey,store,player,matches,download,unpack,summarize,FaceitError,KEY_RE,NICK_RE,MATCH_RE};
