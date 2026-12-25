'use strict';
// Обновления FRAGFRAME Studio: подписанный манифест latest.json (Ed25519, тот же открытый ключ, что у лицензий) →
// загрузка нового exe с проверкой размера и SHA-256 → запуск установщика и выход.
// Адрес манифеста: app/update.json {"manifest":"https://…/latest.json"}. Нет файла — обновления «не подключены».
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {Readable,Transform}=require('stream'),{pipeline}=require('stream/promises');
const CONFIG=(()=>{try{return require('./update.json');}catch{return {};}})();
const pubKey=()=>crypto.createPublicKey({key:Buffer.from(fs.readFileSync(path.join(__dirname,'license-public.b64'),'utf8').trim(),'base64'),format:'der',type:'spki'});
const VER_RE=/^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
// Подписываемая часть манифеста — фиксированный порядок полей
const body=m=>JSON.stringify({version:m.version,url:m.url,size:m.size,sha256:m.sha256,notes:m.notes||'',date:m.date||''});
function verifyManifest(m,key=pubKey()){
  if(!m||typeof m!=='object')throw Error('Пустой манифест обновления');
  if(!VER_RE.test(m.version||''))throw Error('Некорректная версия в манифесте');
  let u;try{u=new URL(m.url);}catch{throw Error('Некорректная ссылка на обновление');}if(u.protocol!=='https:')throw Error('Обновление только по HTTPS');
  if(!Number.isSafeInteger(m.size)||m.size<1e6||m.size>2e9)throw Error('Некорректный размер обновления');
  if(!/^[0-9a-f]{64}$/.test(m.sha256||''))throw Error('Некорректная контрольная сумма');
  if(typeof m.notes!=='undefined'&&(typeof m.notes!=='string'||m.notes.length>4000))throw Error('Некорректное описание');
  let ok=false;try{ok=crypto.verify(null,Buffer.from(body(m)),key,Buffer.from(String(m.sig||''),'base64url'));}catch{}
  if(!ok)throw Error('Подпись манифеста обновления не прошла проверку');return m;}
function signManifest(m,privB64){const k=crypto.createPrivateKey({key:Buffer.from(privB64.trim(),'base64'),format:'der',type:'pkcs8'});return {...JSON.parse(body(m)),sig:crypto.sign(null,Buffer.from(body(m)),k).toString('base64url')};}

function create({current,tmpDir,spawn,quit,busy,initial}){let state={status:CONFIG.manifest?'idle':'off',current,...(initial||{})},file='',controller=null,launched=null;
  const set=(o,emit)=>{state={...state,...o};emit?.(state);return state;};
  async function check(emit){if(!CONFIG.manifest)return set({status:'off'},emit);if(['downloading','ready'].includes(state.status))return state;
    set({status:'checking',error:''},emit);
    try{const r=await fetch(CONFIG.manifest,{headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Сервер обновлений ответил '+r.status);
      const t=await r.text();if(t.length>65536)throw Error('Слишком большой манифест');const m=verifyManifest(JSON.parse(t));
      return set(cmp(m.version,current)>0?{status:'available',manifest:m,version:m.version,notes:m.notes||'',checkedAt:Date.now()}:{status:'latest',checkedAt:Date.now()},emit);}
    catch(e){return set({status:'error',error:e.message},emit);}}
  async function download(emit){if(state.status!=='available'||!state.manifest)throw Error('Нет доступного обновления');const m=state.manifest;
    fs.mkdirSync(tmpDir,{recursive:true});const part=path.join(tmpDir,'FragFrame-Setup-'+m.version+'.exe.part');file=part.slice(0,-5);
    controller=new AbortController();set({status:'downloading',progress:0,error:''},emit);
    try{const r=await fetch(m.url,{signal:controller.signal});if(!r.ok||!r.body)throw Error('Загрузка обновления: ответ '+r.status);
      const h=crypto.createHash('sha256');let got=0,last=0;
      const meter=new Transform({transform(chunk,_e,cb){got+=chunk.length;if(got>m.size)return cb(Error('Файл обновления больше ожидаемого'));h.update(chunk);
        const p=Math.floor(got/m.size*100);if(p!==last){last=p;set({progress:p},emit);}cb(null,chunk);}});
      // pipeline ловит и ошибки записи (нет места, файл занят): раньше они закрывали всю программу
      await pipeline(Readable.fromWeb(r.body),meter,fs.createWriteStream(part));
      if(got!==m.size)throw Error('Обновление скачано не полностью');if(h.digest('hex')!==m.sha256)throw Error('Контрольная сумма обновления не совпала');
      fs.rmSync(file,{force:true});fs.renameSync(part,file);return set({status:'ready',progress:100},emit);}
    catch(e){try{fs.rmSync(part,{force:true});}catch{}return set({status:'available',error:controller.signal.aborted?'Загрузка отменена':e.message},emit);}finally{controller=null;}}
  function cancel(){controller?.abort();}
  // Повторный вызов (второе нажатие, другая кнопка) возвращает уже идущий запуск, а не открывает второй установщик
  function install(){if(launched)return launched;const run=start();launched=run;if(typeof run?.catch==='function')run.catch(()=>{launched=null;});return run;}
  function start(){if(state.status!=='ready'||!file||!fs.existsSync(file))throw Error('Обновление ещё не скачано');if(busy())throw Error('Дождись окончания записи — потом обнови');
    // повторная проверка файла перед запуском
    const h=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');if(h!==state.manifest.sha256)throw Error('Файл обновления изменён — скачай заново');
    const child=spawn(file);if(typeof child?.once!=='function'){quit();return true;}
    // Закрываемся только после того, как Windows действительно запустила установщик
    return new Promise((res,rej)=>{child.once('spawn',()=>{quit();res(true);});child.once('error',e=>rej(Error('Не удалось запустить установщик: '+e.message+'. Файл: '+file)));});}
  return {check,download,cancel,install,state:()=>state};}
module.exports={create,verifyManifest,signManifest,cmp,CONFIGURED:!!CONFIG.manifest};
