'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {slices}=require('./export.cjs');

// The first overlay is the full take. Every other stem mirrors the corresponding video.
async function publish(job,session,sources,videos,signal){
 const {folder,work}=session, results=[];
 const options={signal,windowsHide:true,maxBuffer:1024*1024};
 const prober=path.join(path.dirname(job.ffmpeg),'ffprobe.exe');
 const render=(args)=>exec(job.ffmpeg,['-hide_banner','-v','error','-y','-nostdin',...args],options);
 const destination=async(group,name)=>{
   const dir=path.join(folder,group);
   await fs.mkdir(dir,{recursive:true});
   return path.join(dir,name);
 };
 for(const [index,source] of sources.entries()){
   for(const file of source.sidecars||[]){
     const dst=await destination('Layers',String(index+1).padStart(4,'0')+' - '+path.basename(file));
     await fs.copyFile(file,dst);results.push(dst);
   }
 }
 if(!job.inputOverlay||!sources.length)return results;
 const put=async(video,frames,make)=>{
   const dst=await destination('Input Overlay',path.basename(video,'.mp4')+' - Input.mov');
   const tmp=path.join(work,'track.partial.mov');
   await make(tmp);
   const {stdout}=await exec(prober,['-v','error','-count_packets','-select_streams','v:0','-show_entries','stream=nb_read_packets,pix_fmt,duration','-of','json',tmp],options);
   const stream=JSON.parse(stdout).streams[0];
   if(+stream?.nb_read_packets!==frames||!stream.pix_fmt.startsWith('yuva')||Math.abs(+stream.duration-frames/job.fps)>.04)
     throw Error('Input Overlay не совпадает с видео '+path.basename(video));
   await fs.rename(tmp,dst);
   results.push(dst);
 };
 let i=0;
 if(job.combine!==false){
   await put(videos[i++],sources.reduce((n,s)=>n+s.frames,0),async tmp=>{
     if(sources.length===1)return fs.copyFile(sources[0].overlay,tmp);
     const list=path.join(work,'concat_overlay.txt');
     await fs.writeFile(list,sources.map(s=>{
       const rel=path.relative(work,s.overlay).replace(/\\/g,'/');
       if(!/^clip_\d+\/input_overlay\.mov$/.test(rel))throw Error('Неверный путь Input Overlay');
       return "file '"+rel+"'\nduration "+(s.frames/job.fps);
     }).join('\n')+'\n');
     await render(['-f','concat','-safe','1','-i',list,'-c','copy',tmp]);
   });
 }
 for(const src of sources){
   for(const {first,last} of slices(src,job.fps)){
     await put(videos[i++],last-first,tmp=>!first&&last===src.frames?fs.copyFile(src.overlay,tmp):
       render(['-i',src.overlay,'-an','-vf','trim=start_frame='+first+':end_frame='+last+',setpts=PTS-STARTPTS',
         '-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le','-vendor','apl0',tmp]));
   }
 }
 return results;
}

// Only completed, verified exports may release the current job's own intermediates.
async function release(session,sources){
 const root=await fs.realpath(session.work);
 for(const src of sources){
   const dir=await fs.realpath(path.dirname(src.file));
   if(path.dirname(dir)!==root||!/^clip_\d+$/.test(path.basename(dir)))throw Error('Неверный каталог захвата');
   const capture=path.join(dir,'capture');
   const st=await fs.lstat(capture).catch(()=>null);
   if(st?.isDirectory()&&!st.isSymbolicLink()&&await fs.realpath(capture)===capture)
     await fs.rm(capture,{recursive:true,force:true});
   for(const f of [src.file,src.overlay,...(src.sidecars||[])].filter(Boolean)){
     if(path.dirname(path.resolve(f))===dir&&['FragFrame.mp4','input_overlay.mov','viewmodel.mov','depth.mp4'].includes(path.basename(f)))
       await fs.rm(f,{force:true});
   }
 }
 // ReShade is copied for each game process. Retain the preset, shader and logs.
 const runtime=path.join(root,'runtime');
 if(await fs.realpath(runtime).catch(()=>null)!==runtime)return;
 for(const entry of await fs.readdir(runtime,{withFileTypes:true})){
   if(!entry.isDirectory()||!/^reshade-\d+$/.test(entry.name))continue;
   const dir=path.join(runtime,entry.name);
   if(await fs.realpath(dir)!==dir)continue;
   for(const name of ['dxgi.dll','ReShade_advancedfx.addon'])await fs.rm(path.join(dir,name),{force:true});
 }
}
module.exports={publish,release};
