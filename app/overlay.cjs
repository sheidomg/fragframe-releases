'use strict';
// Input overlay: нажатия игрока из демки (demoparser2 parseTicks) -> прозрачное видео ProRes 4444 (.mov)
// для наложения в видеоредакторе. Рисуется FFmpeg (drawbox/drawtext), CS2 не нужен.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {Worker}=require('node:worker_threads');

const TICKRATE=64;
// Раскладка в условных единицах (масштабируется overlayScale). base — всегда, extra — Shift/Ctrl/Space.
const KEYS=[
  {id:'W',prop:'FORWARD',x:190,y:10,w:60,h:60,base:true},
  {id:'A',prop:'LEFT',x:120,y:80,w:60,h:60,base:true},
  {id:'S',prop:'BACK',x:190,y:80,w:60,h:60,base:true},
  {id:'D',prop:'RIGHT',x:260,y:80,w:60,h:60,base:true},
  {id:'SHIFT',prop:'WALK',x:0,y:10,w:110,h:60,base:false},
  {id:'CTRL',prop:'DUCK',x:0,y:80,w:110,h:60,base:false},
  {id:'SPACE',prop:'JUMP',x:120,y:150,w:200,h:45,base:false},
  {id:'LMB',prop:'FIRE',x:340,y:10,w:35,h:60,base:true,mouse:true},
  {id:'RMB',prop:'RIGHTCLICK',x:375,y:10,w:35,h:60,base:true,mouse:true}];
const MOUSE={x:340,y:10,w:70,h:130};
const CANVAS={w:420,h:205};
const PROPS=[...new Set(KEYS.map(k=>k.prop))];
const EXTRAS=['pressed','always'];

function validateOverlay(j){
  if(typeof j.inputOverlay!=='boolean')throw Error('Input overlay: некорректный флаг');
  if(!EXTRAS.includes(j.overlayExtras))throw Error('Input overlay: режим дополнительных кнопок');
  if(typeof j.overlayColor!=='string'||!/^#[0-9a-f]{6}$/i.test(j.overlayColor))throw Error('Input overlay: цвет #RRGGBB');
  if(![1,1.5,2,3].includes(j.overlayScale))throw Error('Input overlay: масштаб 1, 1.5, 2 или 3');
}

// rows: [{tick, steamid, FORWARD:true,...}] -> {id:[[t0,t1],...]} в секундах от начала клипа
function intervalsFromRows(rows,steamid,start,end){
  const byTick=new Map();
  for(const r of rows)if(String(r.steamid)===String(steamid)&&r.tick>=start&&r.tick<=end)byTick.set(r.tick,r);
  const out={};
  for(const k of KEYS){const list=[];let open=null;
    for(let t=start;t<=end;t++){const r=byTick.get(t),on=!!(r&&r[k.prop]);
      if(on&&open===null)open=t;
      if(!on&&open!==null){list.push([(open-start)/TICKRATE,(t-start)/TICKRATE]);open=null;}}
    if(open!==null)list.push([(open-start)/TICKRATE,(end-start)/TICKRATE]);
    out[k.id]=list;}
  return out;
}

const hex=c=>'0x'+c.slice(1).toLowerCase();
const r2=n=>Math.round(n*1000)/1000;
const expr=list=>list.map(([a,b])=>`between(t,${r2(a)},${r2(b)})`).join('+');

// Строит filtergraph. fontfile — абсолютный путь к .ttf (экранируется для FFmpeg).
function buildFilter(intervals,o,duration,fps,fontfile){
  validateOverlay(o);
  const s=o.overlayScale,W=Math.round(CANVAS.w*s/2)*2,H=Math.round(CANVAS.h*s/2)*2;
  const font=fontfile.replace(/\\/g,'/').replace(/:/g,'\\:');
  const R=v=>Math.round(v*s),line=Math.max(2,R(2.5));
  const f=[`color=c=black@0.0:s=${W}x${H}:r=${fps}:d=${r2(duration)},format=rgba`];
  const box=(k,color,t,en)=>f.push(`drawbox=x=${R(k.x)}:y=${R(k.y)}:w=${R(k.w)}:h=${R(k.h)}:color=${color}:t=${t}:replace=1`+(en?`:enable='${en}'`:''));
  const text=(k,label,en)=>f.push(`drawtext=fontfile='${font}':text='${label}':fontsize=${R(k.h>50&&k.w<80?24:18)}:fontcolor=white:x=${R(k.x)}+(${R(k.w)}-text_w)/2:y=${R(k.y)}+(${R(k.h)}-text_h)/2`+(en?`:enable='${en}'`:''));
  // корпус мыши
  f.push(`drawbox=x=${R(MOUSE.x)}:y=${R(MOUSE.y)}:w=${R(MOUSE.w)}:h=${R(MOUSE.h)}:color=black@0.6:t=fill:replace=1`);
  for(const k of KEYS){
    const pressed=expr(intervals[k.id]||[]);
    const onlyPressed=!k.base&&o.overlayExtras==='pressed';
    if(onlyPressed&&!pressed)continue;
    const vis=onlyPressed?pressed:'';
    if(!k.mouse)box(k,'black@0.6','fill',vis);
    if(pressed)box(k,hex(o.overlayColor)+'@1.0','fill',pressed);
    box(k,k.base||o.overlayExtras==='pressed'?'white@0.95':'white@0.45',line,vis);
    if(!k.mouse)text(k,k.id,vis);
  }
  f.push(`drawbox=x=${R(MOUSE.x)}:y=${R(MOUSE.y)}:w=${R(MOUSE.w)}:h=${R(MOUSE.h)}:color=white@0.95:t=${line}:replace=1`);
  return {graph:f.join(',')+'[v]',width:W,height:H};
}

function findFont(){for(const f of ['arialbd.ttf','segoeuib.ttf','arial.ttf']){const p=path.join(process.env.WINDIR||'C:\\Windows','Fonts',f);if(fs.existsSync(p))return p;}throw Error('Не найден шрифт для Input overlay');}

function exec(file,args,signal){return new Promise((res,rej)=>cp.execFile(file,args,{windowsHide:true,maxBuffer:8*1024*1024,signal},(e,out,err)=>e?rej(Error(String(err||e.message).slice(-1500))):res(out)));}

// Рендер одного клипа в ProRes 4444 с альфа-каналом.
async function render(ffmpeg,intervals,o,out,duration,fps,signal){
  const frames=Math.max(1,Math.round(duration*fps));
  const {graph}=buildFilter(intervals,o,(frames+1)/fps,fps,findFont());
  const script=out+'.filter.txt';
  fs.writeFileSync(script,graph,'utf8');
  try{await exec(ffmpeg,['-hide_banner','-y','-/filter_complex',script,'-map','[v]','-frames:v',String(frames),
    '-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le','-vendor','apl0',out],signal);}
  finally{try{fs.unlinkSync(script)}catch{}}
  if(!fs.existsSync(out)||fs.statSync(out).size<1000)throw Error('Input overlay: FFmpeg не создал файл');
  return out;
}

// Нажатия игрока по диапазонам тиков — в отдельном потоке, чтобы не блокировать окно.
function extractButtons(file,steamid,ranges){
  return new Promise((resolve,reject)=>{
    const w=new Worker(path.join(__dirname,'overlay-worker.cjs'),{workerData:{file,steamid,ranges,props:PROPS}});
    const timer=setTimeout(()=>{w.terminate();reject(Error('Чтение нажатий не завершилось за 5 минут'))},300000);
    w.once('message',m=>{clearTimeout(timer);w.terminate();m.error?reject(Error(m.error)):resolve(m.result)});
    w.once('error',e=>{clearTimeout(timer);reject(e)});
    w.once('exit',c=>{clearTimeout(timer);reject(Error('Чтение нажатий прервано, код '+c))});
  });
}

// У каждого фрагмента свой POV: нажатия берутся у того игрока, на котором стоит камера.
async function extractForClips(file,player,clips,read=extractButtons){
  const out=new Array(clips.length);
  for(const id of new Set(clips.map(c=>c.pov||player))){
    const at=clips.map((c,i)=>(c.pov||player)===id?i:-1).filter(i=>i>=0);
    const data=await read(file,id,at.map(i=>[clips[i].start,clips[i].end]));
    at.forEach((i,n)=>{out[i]=data[n];});
  }
  return out;
}

module.exports={extractForClips,KEYS,MOUSE,CANVAS,PROPS,EXTRAS,validateOverlay,intervalsFromRows,buildFilter,render,extractButtons,findFont};
