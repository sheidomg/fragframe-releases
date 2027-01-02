'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {Worker}=require('node:worker_threads');
const STEAM='steam-fragframe-memory';
const HISTORY='https://steamcommunity.com/my/gcpd/730?tab=matchhistorypremier';
const demo=n=>/\.dem(?:\.(?:bz2|zst|gz))?$/i.test(n);
function room(value){
  const s=String(value).trim();
  const id=s.match(/^(?:https:\/\/(?:www\.)?faceit\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?cs2\/room\/)?(1-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})(?:[/?#].*)?$/i);
  if(!id)throw Error('Вставь ссылку на комнату CS2 или ID матча FACEIT');
  return id[1].toLowerCase();
}
async function unpackBz(source,dest,max){
  return new Promise((resolve,reject)=>{
    const w=new Worker(path.join(__dirname,'bzip-worker.cjs'),{workerData:{source,dest,max}});
    let problem;
    const timeout=setTimeout(()=>{problem='Распаковка заняла более 10 минут';void w.terminate();},600000);
    w.on('message',m=>{problem=m;});
    w.on('error',e=>{problem=e.message;});
    w.on('exit',code=>{clearTimeout(timeout);if(problem||code)reject(Error(problem||'Ошибка BZ2'));else resolve();});
  });
}
function replayFolder(game){
  if(!game || path.basename(game).toLowerCase()!=='cs2.exe')return '';
  return path.resolve(path.dirname(game),'..','..','csgo','replays');
}
async function recent({game,downloads}){
  const dirs=[['CS2',replayFolder(game)],['Steam',path.join(downloads,'FragFrame Premier')],['Загрузки',downloads]];
  const rows=[];
  for(const [label,dir] of dirs){
    if(!dir)continue;
    const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[]);
    for(const entry of entries){
      if(!entry.isFile()||!demo(entry.name)||/^1-[\da-f]{8}-/i.test(entry.name))continue;
      const file=path.join(dir,entry.name);
      const st=await fs.stat(file).catch(()=>null);
      if(st?.size)rows.push({file,label,name:entry.name,bytes:st.size,time:Math.floor(st.mtimeMs)});
    }
  }
  return rows.sort((a,b)=>b.time-a.time).slice(0,100);
}
function connect({app,session,BrowserWindow,shell,parent,settings,safe}){
  const home=()=>app.getPath('downloads');
  let history;
  safe('premier:list',()=>recent({game:settings().game,downloads:home()}));
  safe('premier:history',async external=>{
    if(external===true)return shell.openExternal(HISTORY);
    if(history&&!history.isDestroyed()){history.focus();return;}
    const ses=session.fromPartition(STEAM);
    ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    const win=new BrowserWindow({parent,width:1120,height:800,autoHideMenuBar:true,title:'Steam · Premier',
      webPreferences:{partition:STEAM,nodeIntegration:false,contextIsolation:true,sandbox:true,devTools:false,webSecurity:true,allowRunningInsecureContent:false}});
    history=win;
    const send=(info)=>{if(!parent.isDestroyed())parent.webContents.send('premier:update',info);};
    const allowed=value=>{
      try{const u=new URL(value);if(u.username||u.password||u.port)return false;return u.protocol==='https:'&&/^(?:steamcommunity\.com|(?:login|store|help)\.steampowered\.com)$/.test(u.hostname)
        || ['http:','https:'].includes(u.protocol)&&/^replay[\da-z-]*\.(?:valve\.net|steamcontent\.com)$/i.test(u.hostname)&&demo(u.pathname);}
      catch{return false;}
    };
    for(const event of ['will-navigate','will-redirect'])win.webContents.on(event,(e,url)=>{
      if(!allowed(url)){e.preventDefault();return;}
      if(new URL(url).protocol!=='https:'){e.preventDefault();win.webContents.downloadURL(url);}
    });
    win.webContents.setWindowOpenHandler(({url})=>{
      if(allowed(url)&&demo(new URL(url).pathname))win.webContents.downloadURL(url);
      return {action:'deny'};
    });
    function download(e,item,contents){
      if(win.isDestroyed()||contents!==win.webContents)return;
      const name=item.getFilename();
      if(!demo(name)||!allowed(item.getURL())||item.getTotalBytes()>3*1024**3){
        e.preventDefault();send({error:'Загрузка недоступна в окне Steam. Открой историю в браузере.'});return;
      }
      const dir=path.join(home(),'FragFrame Premier');
      const file=path.join(dir,randomUUID().slice(0,8)+'-'+name.replace(/[^\w.-]/g,'_').slice(-110));
      item.setSavePath(file);
      send({download:true});
      item.on('updated',()=>{if(item.getReceivedBytes()>3*1024**3)item.cancel();});
      item.once('done',(_,state)=>{
        if(state==='completed'){send({file});if(!win.isDestroyed())win.close();}
        else send({error:'Загрузка прервана. Попробуй скачать матч в браузере.'});
      });
    }
    ses.on('will-download',download);
    win.on('closed',()=>{ses.removeListener('will-download',download);history=null;});
    try{
      await fs.mkdir(path.join(home(),'FragFrame Premier'),{recursive:true});
      await win.loadURL(HISTORY);
    }catch{if(!win.isDestroyed())win.close();throw Error('Не удалось открыть историю Steam. Выбери «В браузере».');}
  });
}
module.exports={STEAM,HISTORY,room,replayFolder,unpackBz,recent,connect};
