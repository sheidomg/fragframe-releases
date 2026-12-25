'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const exec = promisify(require('node:child_process').execFile);

// A map header may contain a workshop path or an arbitrary Windows device name.
function mapFolder(value) {
  const name = String(value || '').split(/[\\/]/).pop().replace(/\.vpk$/i, '')
    .replace(/[^\p{L}\d_-]+/gu, '_').slice(0, 48).replace(/^_+|_+$/g, '');
  return !name || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? 'Unknown' : name;
}
// Вторая копия видео на том же диске не нужна: жёсткая ссылка места не занимает.
async function place(src,dst) {
  await fs.rm(dst,{force:true});
  try { await fs.link(src,dst); } catch { await fs.copyFile(src,dst); }
}
async function createSession(job) {
  const map = mapFolder(job.map);
  const stamp = new Date();
  const local = new Date(stamp.getTime() - stamp.getTimezoneOffset()*60000).toISOString()
    .slice(0,19).replace('T',' ').replace(/:/g,'-');
  const folder = path.join(job.output, map, local + ' ' + crypto.randomBytes(3).toString('hex'));
  await fs.mkdir(path.dirname(folder), {recursive:true});
  await fs.mkdir(folder);
  const work = path.join(job.output, '.FragFrame', map, path.basename(folder));
  await fs.mkdir(work,{recursive:true});
  return {folder, work, map};
}

// Source boundaries were clamped to round, demo and POV death in the planner.
// A burst may share frames between highlights, but appears only once in the reel.
function slices({clip,frames}, fps) {
  const ticks = clip.eventTicks;
  if (!ticks?.length) return [{first:0,last:frames}];
  const before = ticks[0]-clip.start;
  const after = ticks.at(-1)-clip.start;
  return ticks.map((tick,i) => {
    const interval = clip.eventWindows?.[i];
    const valid = Array.isArray(interval) && interval.every(Number.isSafeInteger) &&
      interval[0] <= tick && interval[1] > tick;
    const start = valid ? interval[0] : tick-before;
    const end = valid ? interval[1] : tick + clip.end-clip.start-after;
    const first = Math.max(0,Math.floor((start-clip.start)*fps/64));
    const last = Math.min(frames,Math.ceil((end-clip.start)*fps/64));
    if (first>=last || tick < clip.start || (tick-clip.start)*fps/64 >= last)
      throw Error('Запись не содержит событие на тике ' + tick);
    return {first,last,tick};
  });
}
async function publish(job, session, sources, signal, progress=()=>{}) {
  const {folder,work,map}=session;
  const fps=job.fps;
  const opts={windowsHide:true,signal,maxBuffer:1024*1024};
  const run=async args=>{
    try { await exec(job.ffmpeg,['-v','error','-nostdin','-y',...args],opts); }
    catch(e){throw Error(e.stderr || e.message);}
  };
  const ffprobe=path.join(path.dirname(job.ffmpeg),'ffprobe.exe');
  const verify=async (file,count,audio)=>{
    const {stdout}=await exec(ffprobe,['-v','error','-count_packets','-show_entries',
      'stream=codec_type,width,height,nb_read_packets,duration','-of','json',file],opts);
    const streams=JSON.parse(stdout).streams;
    if (audio && sources.every(s=>s.voices) && streams.filter(s=>s.codec_type==='audio').length!==2) throw Error('Нет дорожки голосов: '+path.basename(file));
    const v=streams.find(s=>s.codec_type==='video'), a=streams.find(s=>s.codec_type==='audio');
    if (!v || v.width+'x'+v.height!==job.resolution || +v.nb_read_packets!==count ||
        !Number.isFinite(+v.duration) || Math.abs(v.duration-count/fps)>0.05 ||
        !!a!==audio || (a && (!Number.isFinite(+a.duration) || Math.abs(a.duration-v.duration)>0.25)))
      throw Error('Ошибка проверки кадров или звука при экспорте ' + path.basename(file));
  };
  const results=[];
  async function save(name,make) {
    signal?.throwIfAborted();
    const tmp=path.join(work,'export.partial.mp4'), dest=path.join(folder,name+'.mp4');
    try {
      await make(tmp);
      signal?.throwIfAborted();
      await fs.rename(tmp,dest);
      results.push(dest);
      progress(dest);
    } finally { await fs.rm(tmp,{force:true}).catch(()=>{}); }
  }
  let n=0;
  for (const src of sources) {
    const round=String(Number(src.clip.round)||0).padStart(2,'0');
    for (const {first,last,tick} of slices(src,fps)) {
      const title=String(++n).padStart(4,'0')+' - R'+round+(src.clip.full?'':tick==null?' - Clip':' - T'+tick);
      await save(title,async tmp=>{
        if (!first && last===src.frames) return place(src.file,tmp);
        const duration=(last-first)/fps;
        await run(['-ss',String(first/fps),'-i',src.file,'-t',String(duration),'-map','0:v:0',
          ...require('./quality.js').args(job),
          ...(src.audio?['-map','0:a','-c:a','aac','-b:a','192k']:['-an']),
          '-movflags','+faststart',tmp]);
        await verify(tmp,last-first,src.audio);
      });
    }
  }
  if (job.combine !== false && sources.length) {
    const incomplete=sources.length!==job.clips.length;
    await save('0000 - '+map+(incomplete?' - Partial':' - Full'),async tmp=>{
      if (sources.length===1) return place(sources[0].file,tmp);
      const need=(await Promise.all(sources.map(s=>fs.stat(s.file)))).reduce((n,s)=>n+s.size,0);
      const disk=await fs.statfs(work).catch(()=>null);
      if (disk && need*1.02>disk.bavail*disk.bsize)
        throw Error('Отдельные файлы готовы, но для общего видео не хватает места: нужно '+(need/2**30).toFixed(1)+' ГБ');
      const audio=sources.some(s=>s.audio);
      const list=[],temp=[];
      try {
        for (const [i,s] of sources.entries()) {
          let file=s.file;
          const duration=String(s.frames/fps);
          if (audio && !s.audio) {
            file=path.join(work,'silence_'+i+'.mp4');
            temp.push(file);
            await run(['-i',s.file,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-map','0:v','-map','1:a',
              '-c:v','copy','-c:a','aac','-t',duration,file]);
          }
          const rel=path.relative(work,file).replace(/\\/g,'/');
          if (!/^(clip_\d+\/FragFrame|silence_\d+)\.mp4$/.test(rel)) throw Error('Неверный путь к фрагменту');
          list.push("file '"+rel+"'",'duration '+duration);
        }
        const manifest=path.join(work,'concat.txt');
        await fs.writeFile(manifest,list.join('\n')+'\n');
        await run(['-f','concat','-safe','1','-i',manifest,
          ...(sources.every(s=>s.voices)?['-map','0','-metadata:s:a:0','handler_name=Игра / Game','-metadata:s:a:1','handler_name=Голоса / Voices']:[]),'-c','copy','-movflags','+faststart',tmp]);
        await verify(tmp,sources.reduce((sum,s)=>sum+s.frames,0),audio);
      } finally {for(const file of temp) await fs.rm(file,{force:true}).catch(()=>{});}
    });
    results.unshift(results.pop());
  }
  return results;
}
// Последний готовый ролик для предпросмотра цветокоррекции: <карта>/<дата id>/NNNN….mp4 и старая раскладка FragFrame_*/clip_NNN.
function latestVideo(output) {
  const {readdirSync,statSync}=require('node:fs');
  const list=dir=>{try{return readdirSync(dir,{withFileTypes:true});}catch{return [];}};
  let best=null;
  const consider=(file,name)=>{
    try{const t=statSync(file).mtimeMs;if(!best||t>best.t)best={file,name,t};}catch{}
  };
  for(const top of list(output)){
    if(!top.isDirectory()||top.name.startsWith('.'))continue;
    const legacy=/^FragFrame_/.test(top.name);
    for(const sub of list(path.join(output,top.name))){
      if(!sub.isDirectory())continue;
      const dir=path.join(output,top.name,sub.name);
      if(legacy)consider(path.join(dir,'FragFrame.mp4'),top.name);
      else if(/^\d{4}-\d\d-\d\d \d\d-\d\d-\d\d [\da-f]{6}$/.test(sub.name))
        for(const f of list(dir))if(f.isFile()&&/^\d{4} - .*\.mp4$/.test(f.name))consider(path.join(dir,f.name),top.name+' · '+f.name);
    }
  }
  return best;
}
module.exports={mapFolder,createSession,slices,publish,latestVideo};
