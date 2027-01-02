'use strict';
// Вход через Steam: окно Steam OpenID открывается через наш сервер, токен сессии перехватывается в главном процессе
// и хранится зашифрованным (safeStorage). В приложение попадают только SteamID64, ник и аватар — пароль Steam вводится на сайте Steam.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ALLOWED_HOSTS=/^(steamcommunity\.com|store\.steampowered\.com|login\.steampowered\.com|help\.steampowered\.com|[a-z0-9-]+\.steamstatic\.com|[a-z0-9-]+\.akamaihd\.net)$/i;
function loginUrl(value,base) {
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.port||u.username||u.password)return false;
    if(u.origin===new URL(base).origin)
      return ['/auth/steam','/auth/steam/callback','/auth/done'].includes(u.pathname);
    return /^(steamcommunity\.com|(?:login|store|help)\.steampowered\.com)$/i.test(u.hostname);
  }catch{return false;}
}
function create({dir,server,electron,fetchImpl=globalThis.fetch}){
  const file=path.join(dir,'account.bin');const base=String(server||'').replace(/\/$/,'');let cache=null,cacheAt=0;
  const {safeStorage,BrowserWindow}=electron||{};
  const save=t=>{
    if(!safeStorage?.isEncryptionAvailable())throw Error('Windows не может защитить данные входа. Вход не сохранён.');
    fs.mkdirSync(dir,{recursive:true});
    const tmp=file+'.tmp';
    fs.writeFileSync(tmp,safeStorage.encryptString(t));
    fs.renameSync(tmp,file);
  };
  const load=()=>{try{
    const b=fs.readFileSync(file);
    if(b.subarray(0,6).toString()==='plain:'){
      const old=b.subarray(6).toString();save(old);return old;
    }
    return safeStorage.decryptString(b);
  }catch{return '';}};
  const api=async(p,init={},as='json')=>{const t=load();if(!t)throw Error('Не выполнен вход');const r=await fetchImpl(base+p,{...init,headers:{...(init.headers||{}),authorization:'Bearer '+t},redirect:'error',signal:AbortSignal.timeout(15000)});
    if(r.status===401){logout();throw Error('Сессия истекла — войди через Steam снова');}if(!r.ok)throw Error('Сервер ответил '+r.status);return as==='text'?r.text():r.json();};
  async function avatarData(url){try{const u=new URL(url);if(u.protocol!=='https:'||!ALLOWED_HOSTS.test(u.hostname))return '';const r=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(8000)});const ct=r.headers.get('content-type')||'';if(!r.ok||!/^image\/(jpeg|png|gif|webp)$/.test(ct))return '';const b=Buffer.from(await r.arrayBuffer());return b.length<300000?'data:'+ct+';base64,'+b.toString('base64'):'';}catch{return '';}}
  async function get(force=false){if(!base)return {configured:false,user:null};if(!load())return {configured:true,user:null};
    if(!force&&cache&&Date.now()-cacheAt<600000)return {configured:true,user:cache};
    try{const m=await api('/me');if(!/^\d{17}$/.test(m.steamid))throw Error('bad');cache={steamid:m.steamid,name:String(m.name||'').slice(0,64),admin:m.admin===true,avatar:m.avatar?await avatarData(m.avatar):''};cacheAt=Date.now();return {configured:true,user:cache};}
    catch(e){return {configured:true,user:null,error:e.message};}}
  function login(parent){if(!base)throw Error('Сервер FragFrame не подключён');const state=crypto.randomBytes(18).toString('base64url');const done=base+'/auth/done?state='+state+'#token=';
    if(!loginUrl(base+'/auth/steam',base))return Promise.reject(Error('HTTPS required'));
    return new Promise((resolve,reject)=>{const w=new BrowserWindow({width:900,height:760,parent,modal:!!parent,title:'Вход через Steam',autoHideMenuBar:true,webPreferences:{partition:require('./matches.cjs').STEAM,sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:true,devTools:false,webSecurity:true,allowRunningInsecureContent:false}});
      let finished=false,completing=false;const finish=(err,val)=>{if(finished)return;finished=true;if(!w.isDestroyed())w.close();err?reject(err):resolve(val);};
      const allowed=u=>loginUrl(u,base);
      const wc=w.webContents,ses=wc.session;
      const denyDownload=(event,_item,contents)=>{if(contents===wc)event.preventDefault();};
      ses?.on?.('will-download',denyDownload);
      w.on('closed',()=>ses?.removeListener?.('will-download',denyDownload));
      const onNav=(e,u)=>{
        if(u.startsWith(done)){
          e?.preventDefault?.();
          if(completing||finished)return;
          completing=true;
          try{
            const t=decodeURIComponent(u.slice(done.length));
            if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(t))throw Error('Неверный ответ сервера');
            save(t);cache=null;
            w.webContents.session?.flushStorageData();
            get(true).then(r=>r.user?finish(null,r):finish(Error(r.error||'Не удалось получить профиль')),x=>finish(x));
          }catch(err){finish(err);}
          return;
        }
        if(!allowed(u)||u.startsWith(base+'/auth/done')){e?.preventDefault?.();}};
      w.webContents.on('will-navigate',onNav);w.webContents.on('will-redirect',onNav);w.webContents.on('did-navigate',(e,u)=>onNav(null,u));
      w.webContents.on('did-navigate-in-page',(e,u,main)=>{if(main)onNav(null,u);});
      w.webContents.session?.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
      w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.on('closed',()=>finish(Error('Вход отменён')));
      w.loadURL(base+'/auth/steam?client=app&state='+state).catch(e=>{if(!finished&&!completing)finish(Error('Не удалось открыть вход Steam: '+e.message));});});}
  function logout(){cache=null;try{fs.rmSync(file,{force:true});}catch{}return {configured:!!base,user:null};}
  async function adminStats(days=30){const a=await get();if(!a.user?.admin)throw Error('Нет доступа');const d=Math.max(1,Math.min(90,Number(days)||30));return api('/stats?format=json&days='+d);}
  const admin=async()=>{const a=await get();if(!a.user?.admin)throw Error('Нет доступа');};const period=d=>Math.max(1,Math.min(90,Number(d)||3));
  async function adminErrors(days=3){await admin();return api('/errors?days='+period(days));}
  async function adminErrorsText(days=3){await admin();return api('/errors?format=md&days='+period(days),{},'text');}
  async function adminFixed(fp,fixed){await admin();return api('/errors',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fp:String(fp),fixed:!!fixed})});}
  return {get,login,logout,adminStats,adminErrors,adminErrorsText,adminFixed};}
module.exports={create,loginUrl};
