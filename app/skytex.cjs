'use strict';
// Сборка неба CS2 без Workshop Tools: HDR-панорама (equirect) → кубмапа 6×N (RGBA16F) → .vtex_c + материал sky.vfx .vmat_c.
// Форматы — собственная запись по описанию ValveResourceFormat (MIT), коды проверены на файлах игры:
// VTexFormat RGBA16161616F=10, флаг CUBE_TEXTURE=16, extra COMPRESSED_MIP_SIZE=4, CUBEMAP_RADIANCE_SH=5; ID ссылок — MurmurHash64B.
const fs=require('fs'),path=require('path'),{execFile}=require('child_process');
const kv=require('./kv3.cjs');
const FMT_RGBA16F=10,FMT_BC6H=19,FLAG_CUBE=16,EXTRA_SH=5;

// Направление пикселя грани (конвенция D3D: +X,−X,+Y,−Y,+Z,−Z); s,t ∈ [−1,1]
const FACE=[(s,t)=>[1,-t,-s],(s,t)=>[-1,-t,s],(s,t)=>[s,1,t],(s,t)=>[s,-1,-t],(s,t)=>[s,-t,1],(s,t)=>[-s,-t,-1]];
// Мир Source 2: Z — вверх. ORIENT переводит направление куба в мировое (на случай другой конвенции движка).
const ORIENT=d=>d;

function half(v){if(!(v>0))return 0;if(v>65504)v=65504;const f=new Float32Array([v]),i=new Uint32Array(f.buffer)[0];const e=((i>>>23)&255)-127+15,m=i&0x7fffff;
  if(e<=0){if(e<-10)return 0;return ((m|0x800000)>>>(14-e))>>>0;}if(e>=31)return 0x7bff;return (e<<10)|(m>>>13);}

function decodeHDR(ffmpeg,file,maxW=4096){return new Promise((res,rej)=>{
  execFile(ffmpeg,['-v','error','-i',file,'-vf','scale=w=min(iw\\,'+maxW+'):h=-2:flags=area','-f','rawvideo','-pix_fmt','gbrpf32le','-'],{encoding:'buffer',maxBuffer:600e6,windowsHide:true,timeout:5*60e3},(e,out,err)=>{
    if(e)return rej(Error('FFmpeg не прочитал панораму: '+String(err||e.message).slice(0,300)));
    execFile(ffmpeg.replace(/ffmpeg(\.exe)?$/i,'ffprobe$1'),['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0','-i',file],{windowsHide:true},(e2,so)=>{
      // размер после scale: ширина ≤ maxW, высота = ширина/2 для панорамы 2:1
      const px=out.length/12;let w,h;if(!e2){const [W,H]=String(so).trim().split(',').map(Number);w=Math.min(W,maxW);h=Math.round(px/w);}else{w=Math.round(Math.sqrt(px*2));h=px/w;}
      if(!(w>0&&h>0&&w*h===px))return rej(Error('Неожиданный размер панорамы'));
      const f=new Float32Array(out.buffer,out.byteOffset,out.length/4);res({w,h,G:f.subarray(0,px),B:f.subarray(px,2*px),R:f.subarray(2*px,3*px)});});});});}

function sampler(img){const {w,h,R,G,B}=img;
  return (x,y,z)=>{const lon=Math.atan2(y,x),lat=Math.asin(Math.max(-1,Math.min(1,z)));
    let u=(0.5-lon/(2*Math.PI))*w-0.5,v=(0.5-lat/Math.PI)*h-0.5;v=Math.max(0,Math.min(h-1,v));
    const x0=Math.floor(u),y0=Math.floor(v),fx=u-x0,fy=v-y0,x1=x0+1,y1=Math.min(h-1,y0+1);const X0=((x0%w)+w)%w,X1=((x1%w)+w)%w;
    const a=y0*w+X0,b=y0*w+X1,c=y1*w+X0,d=y1*w+X1,k=(A)=>(A[a]*(1-fx)+A[b]*fx)*(1-fy)+(A[c]*(1-fx)+A[d]*fx)*fy;return [k(R),k(G),k(B)];};}

// Сэмплер из 6 граней скайбокса Source 1 (Z — вверх). Соглашение подобрано замером непрерывности швов на настоящем
// скайбоксе: по кругу вправо идут ft(+X) → lf(−Y) → bk(−X) → rt(+Y); up(+Z) и dn(−Z) со своей ориентацией.
// faces: {ft,bk,lf,rt,up,dn} → {w,h,rgb:Float32Array}.
function facesSampler(faces){
  const pick=(im,u,v)=>{let x=(u+1)/2*im.w-0.5,y=(v+1)/2*im.h-0.5;x=Math.max(0,Math.min(im.w-1,x));y=Math.max(0,Math.min(im.h-1,y));
    const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(im.w-1,x0+1),y1=Math.min(im.h-1,y0+1),fx=x-x0,fy=y-y0,A=im.rgb,w=im.w;
    const g=(i,k)=>A[i*3+k];const a=y0*w+x0,b=y0*w+x1,c=y1*w+x0,d=y1*w+x1;return [0,1,2].map(k=>(g(a,k)*(1-fx)+g(b,k)*fx)*(1-fy)+(g(c,k)*(1-fx)+g(d,k)*fx)*fy);};
  return (x,y,z)=>{const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);
    if(az>=ax&&az>=ay)return z>0?pick(faces.up,x/az,y/az):pick(faces.dn,x/az,-y/az);
    if(ax>=ay)return x>0?pick(faces.ft,-y/ax,-z/ax):pick(faces.bk,y/ax,-z/ax);
    return y<0?pick(faces.lf,-x/ay,-z/ay):pick(faces.rt,x/ay,-z/ay);};}

// L2 сферические гармоники (9 коэффициентов × RGB) по уменьшенной кубмапе
function sh9(sample,n=32){const c=new Float64Array(27);let wsum=0;
  for(let f=0;f<6;f++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){const s=2*(x+0.5)/n-1,t=2*(y+0.5)/n-1;let [dx,dy,dz]=ORIENT(FACE[f](s,t));const l=Math.hypot(dx,dy,dz);dx/=l;dy/=l;dz/=l;
    const dw=4/(Math.pow(1+s*s+t*t,1.5));wsum+=dw;const col=sample(dx,dy,dz);
    const Y=[0.282095,0.488603*dy,0.488603*dz,0.488603*dx,1.092548*dx*dy,1.092548*dy*dz,0.315392*(3*dz*dz-1),1.092548*dx*dz,0.546274*(dx*dx-dy*dy)];
    for(let k=0;k<9;k++)for(let ch=0;ch<3;ch++)c[k*3+ch]+=col[ch]*Y[k]*dw;}
  const norm=4*Math.PI/wsum;return Array.from(c,v=>v*norm);}

// .vtex_c: один мип, 6 граней N×N, RGBA16F; extra: сферические гармоники
async function buildVtex(sample,N,{texconv,tmpDir}={}){
  const face=N*N*8,pix=Buffer.alloc(face*6);let sum=[0,0,0],cnt=0;
  for(let f=0;f<6;f++){const base=f*face;for(let y=0;y<N;y++){if((y&63)===0)await new Promise(r=>setImmediate(r));const t=2*(y+0.5)/N-1;for(let x=0;x<N;x++){const s=2*(x+0.5)/N-1;const [dx,dy,dz]=ORIENT(FACE[f](s,t));const l=Math.hypot(dx,dy,dz);
    const [r,g,b]=sample(dx/l,dy/l,dz/l);const o=base+(y*N+x)*8;pix.writeUInt16LE(half(r),o);pix.writeUInt16LE(half(g),o+2);pix.writeUInt16LE(half(b),o+4);pix.writeUInt16LE(0x3c00,o+6);
    if((x&15)===0&&(y&15)===0){sum[0]+=r;sum[1]+=g;sum[2]+=b;cnt++;}}}}
  const sh=sh9(sample);const refl=sum.map(v=>Math.min(1,v/cnt));
  // DATA: заголовок 40 байт, таблица extra (1×12), данные extra (8 + 27×4)
  const D=Buffer.alloc(40+12+8+27*4);D.writeUInt16LE(1,0);D.writeUInt16LE(FLAG_CUBE,2);refl.forEach((v,k)=>D.writeFloatLE(v,4+k*4));D.writeFloatLE(0,16);
  D.writeUInt16LE(N,20);D.writeUInt16LE(N,22);D.writeUInt16LE(1,24);D[26]=FMT_RGBA16F;D[27]=1;D.writeUInt32LE(0,28);
  D.writeUInt32LE(8,32);D.writeUInt32LE(1,36);// extra-таблица сразу после поля count (offset от адреса поля = 8)
  D.writeUInt32LE(EXTRA_SH,40);D.writeUInt32LE(52-44,44);D.writeUInt32LE(8+27*4,48);// данные extra начинаются на 52
  D.writeUInt32LE(8,52);D.writeUInt32LE(27,56);sh.forEach((v,k)=>D.writeFloatLE(v,60+k*4));
  // Сжатие BC6H (как у стандартных небес игры): 1024² × 6 граней ≈ 6 МБ вместо 50 МБ. Без texconv — несжатый RGBA16F.
  let payload=pix;if(texconv){payload=await bc6h(texconv,pix,N,tmpDir);D[26]=FMT_BC6H;}
  return kv.writeResource([{type:'DATA',data:D}],1,payload);}

// DDS-кубмапа RGBA16F (заголовок DX10) → texconv (DirectXTex, MIT) → BC6H_UF16 → только данные блоков
function ddsCube16F(pix,N){const H=Buffer.alloc(4+124+20);H.write('DDS ',0,'ascii');H.writeUInt32LE(124,4);H.writeUInt32LE(0x1|0x2|0x4|0x1000|0x8,8);
  H.writeUInt32LE(N,12);H.writeUInt32LE(N,16);H.writeUInt32LE(N*8,20);H.writeUInt32LE(1,28);
  H.writeUInt32LE(32,76);H.writeUInt32LE(0x4,80);H.write('DX10',84,'ascii');H.writeUInt32LE(0x1000|0x8,108);H.writeUInt32LE(0xFE00,112);
  H.writeUInt32LE(10,128);H.writeUInt32LE(3,132);H.writeUInt32LE(0x4,136);H.writeUInt32LE(1,140);H.writeUInt32LE(0,144);return Buffer.concat([H,pix]);}
function bc6h(texconv,pix,N,tmpDir){const dir=fs.mkdtempSync(path.join(tmpDir||require('os').tmpdir(),'ffsky-'));const src=path.join(dir,'sky.dds');fs.writeFileSync(src,ddsCube16F(pix,N));
  const run=args=>new Promise((res,rej)=>execFile(texconv,args,{windowsHide:true,timeout:10*60e3,maxBuffer:4e6},(e,so,se)=>e?rej(Error(String(so||'')+String(se||e.message))):res()));
  const out=path.join(dir,'out');fs.mkdirSync(out);const base=['-nologo','-y','-f','BC6H_UF16','-m','1','-o',out,'--',src];
  return run(base).catch(()=>run(['-nogpu',...base])).then(()=>{const b=fs.readFileSync(path.join(out,'sky.dds'));
    const dx10=b.toString('ascii',84,88)==='DX10';const off=4+124+(dx10?20:0);const need=(N/4)*(N/4)*16*6;
    if(dx10&&b.readUInt32LE(128)!==95)throw Error('texconv: неожиданный формат '+b.readUInt32LE(128));
    if(b.length-off!==need)throw Error('texconv: размер BC6H '+(b.length-off)+' вместо '+need);return Buffer.from(b.subarray(off));})
    .finally(()=>fs.rmSync(dir,{recursive:true,force:true}));}

// .vmat_c: шейдер sky.vfx, одна текстура; INSG (сигнатура входа шейдера) берётся из неба самой игры
function buildVmat(matName,texName,insg,{exposure=0,rotation=0}={}){
  const P=(n,v)=>({m_name:n,m_flValue:kv.f32(v)});
  const root={m_materialName:matName,m_shaderName:'sky.vfx',m_intParams:[],m_floatParams:[P('g_flBrightnessExposureBias',exposure),P('g_flRenderOnlyExposureBias',0),P('g_flRotation',rotation)],
    m_vectorParams:[],m_textureParams:[{m_name:'g_tSkyTexture',m_pValue:kv.resource(texName)}],m_dynamicParams:[],m_dynamicTextureParams:[],m_intAttributes:[],m_floatAttributes:[],
    m_vectorAttributes:[],m_textureAttributes:[],m_stringAttributes:[],m_renderAttributesUsed:[]};
  const blocks=[{type:'RERL',data:kv.writeRERL([{id:kv.murmur64(texName),name:texName}])},{type:'DATA',data:kv.writeKV3(root)}];
  if(insg)blocks.push({type:'INSG',data:insg});return kv.writeResource(blocks,1);}

// Материалы, собранные до 1.1.7, не загружались в CS2: ссылка на текстуру была без флага ресурса.
function repairVmat(file){const old=fs.readFileSync(file),blocks=kv.readResource(old).blocks,root=kv.readKV3(blocks.find(b=>b.type==='DATA').data).root;
  const fixed=buildVmat(root.m_materialName,root.m_textureParams[0].m_pValue,blocks.find(b=>b.type==='INSG')?.data);
  if(fixed.equals(old))return false;fs.writeFileSync(file+'.part',fixed);fs.renameSync(file+'.part',file);return true;}

// Чтение одного файла из VPK игры (только чтение), для INSG стандартного неба
function vpkRead(dirFile,want){const b=fs.readFileSync(dirFile);let o=0;const u32=()=>{const v=b.readUInt32LE(o);o+=4;return v;},u16=()=>{const v=b.readUInt16LE(o);o+=2;return v;};
  u32();const ver=u32(),tree=u32();if(ver===2)o+=16;const end=o+tree;const str=()=>{const s=o;while(b[o])o++;const r=b.toString('utf8',s,o);o++;return r;};
  while(o<end){const ext=str();if(!ext)break;for(;;){const p=str();if(!p)break;for(;;){const n=str();if(!n)break;u32();const pre=u16(),arc=u16(),off=u32(),len=u32();u16();const preB=b.subarray(o,o+pre);o+=pre;
    if(p+'/'+n+'.'+ext===want){if(!len)return Buffer.from(preB);const af=dirFile.replace(/_dir\.vpk$/,'_'+String(arc).padStart(3,'0')+'.vpk');const fd=fs.openSync(af,'r');try{const x=Buffer.alloc(len);fs.readSync(fd,x,0,len,off);return Buffer.concat([preB,x]);}finally{fs.closeSync(fd);}}}}}
  return null;}
// Только оглавление: сами карты весят сотни мегабайт
function vpkTree(file){const fd=fs.openSync(file,'r');try{const h=Buffer.alloc(12);fs.readSync(fd,h,0,12,0);if(h.readUInt32LE(0)!==0x55aa1234)throw Error('Это не VPK');const b=Buffer.alloc(Math.min(fs.fstatSync(fd).size,28+h.readUInt32LE(8)));fs.readSync(fd,b,0,b.length,0);return b;}finally{fs.closeSync(fd);}}
// Имена файлов архива, начинающиеся с prefix
function vpkList(dirFile,prefix,index){const b=vpkTree(dirFile);let o=4;const ver=b.readUInt32LE(o),tree=b.readUInt32LE(o+4);o=ver===2?28:12;const end=o+tree,out=[];const str=()=>{const e=b.indexOf(0,o);if(e<0)throw Error('Повреждено оглавление VPK');const r=b.toString('utf8',o,e);o=e+1;return r;};
  while(o<end){const ext=str();if(!ext)break;for(;;){const p=str();if(!p)break;const hit=(p+'/').startsWith(prefix);for(;;){const n=str();if(!n)break;
    if(hit){
      const name=p+'/'+n+'.'+ext;
      out.push(name);
      if(index)index.set(name,{archive:b.readUInt16LE(o+6),offset:b.readUInt32LE(o+8),size:b.readUInt32LE(o+12),preload:b.readUInt16LE(o+4)});
    }
    o+=18+b.readUInt16LE(o+4);
  }}}
  return out;}
const gamePak=game=>{const r=game?path.resolve(game,'..','..','..','..','game','csgo','pak01_dir.vpk'):'';return r&&fs.existsSync(r)?r:'';};
function gameInsg(game){const r=gamePak(game);if(!r)return null;
  const f=vpkRead(r,'materials/skybox/convoy_sky.vmat_c');if(!f)return null;return kv.readResource(f).blocks.find(b=>b.type==='INSG')?.data||null;}

async function build({ffmpeg,game,hdr,outDir,id,size=1024,texconv=''}){
  const img=await decodeHDR(ffmpeg,hdr);return buildFromSampler({sample:sampler(img),game,outDir,id,size,texconv});}
// Общая сборка из любого источника (панорама, 6 граней): <outDir>/<id>_env.vtex_c + <id>.vmat_c; sub — папка внутри materials/
async function buildFromSampler({sample,game,outDir,id,size=1024,texconv='',sub='fragframe'}){
  const tex='materials/'+sub+'/'+id+'_env.vtex',mat='materials/'+sub+'/'+id+'.vmat';
  const vt=await buildVtex(sample,size,{texconv}),vm=buildVmat(mat,tex,gameInsg(game));
  fs.mkdirSync(outDir,{recursive:true});const a=path.join(outDir,id+'_env.vtex_c'),b=path.join(outDir,id+'.vmat_c');
  fs.writeFileSync(a+'.part',vt);fs.writeFileSync(b+'.part',vm);fs.renameSync(a+'.part',a);fs.renameSync(b+'.part',b);
  return {material:mat+'_c',files:[path.basename(a),path.basename(b)],bytes:vt.length};}

// ── Чтение готового .vtex_c (кубмапа): BC6H (в т.ч. со сжатием LZ4 мипов) или RGBA16F → 6 граней Float32 RGB ──
function halfToFloat(h){const s=h>>15?-1:1,e=(h>>10)&31,m=h&1023;if(e===0)return s*m*Math.pow(2,-24);if(e===31)return 0;return s*(1+m/1024)*Math.pow(2,e-15);}
function vtexInfo(buf){const r=kv.readResource(buf);const D=r.blocks.find(x=>x.type==='DATA')?.data;if(!D)throw Error('vtex: нет DATA');
  const info={flags:D.readUInt16LE(2),w:D.readUInt16LE(20),h:D.readUInt16LE(22),depth:D.readUInt16LE(24),fmt:D[26],mips:D[27],tail:r.tail,compressed:null};
  const eo=36+D.readUInt32LE(32),ec=D.readUInt32LE(36);for(let i=0;i<ec;i++){const e=eo-4+i*12;if(e+12>D.length)break;const t=D.readUInt32LE(e),off=e+4+D.readUInt32LE(e+4);
    if(t===4){const m=D.readUInt32LE(off),so=off+4+D.readUInt32LE(off+4),cnt=D.readUInt32LE(off+8);const sz=[];for(let k=0;k<cnt;k++)sz.push(D.readUInt32LE(so+k*4));info.compressed={method:m,sizes:sz};}}
  return info;}
async function decodeVtex(buf,{texconv,tmpDir,maxN=512}={}){const I=vtexInfo(buf);const N=I.w;if(!(I.flags&FLAG_CUBE)||I.h!==N)throw Error('vtex: это не кубмапа');
  // мипы хранятся от мелкого к крупному: берём последний (самый крупный)
  const bpp=I.fmt===FMT_BC6H?null:I.fmt===FMT_RGBA16F?8:0;if(bpp===0)throw Error('vtex: формат '+I.fmt+' не поддерживается для превью');
  const mipBytes=n=>I.fmt===FMT_BC6H?Math.max(1,n>>2)*Math.max(1,n>>2)*16*6:n*n*8*6;
  let data=I.tail;if(I.compressed){const sizes=I.compressed.sizes;let off=0;const parts=[];for(let k=0;k<sizes.length;k++){const n=Math.max(1,N>>(sizes.length-1-k));const chunk=data.subarray(off,off+sizes[k]);off+=sizes[k];
      parts.push(sizes[k]===mipBytes(n)?chunk:kv.lz4Decode(chunk,mipBytes(n)));}data=parts[parts.length-1];}
  else{let off=0;for(let k=I.mips-1;k>=1;k--)off+=mipBytes(Math.max(1,N>>k));data=data.subarray(off,off+mipBytes(N));}
  let px;if(I.fmt===FMT_BC6H){if(!texconv)throw Error('Нет texconv для чтения BC6H');px=await bc6hToHalf(texconv,data,N,tmpDir);}else px=data;
  const step=Math.max(1,Math.ceil(N/maxN)),n=Math.floor(N/step);const faces=[];
  for(let f=0;f<6;f++){const a=new Float32Array(n*n*3);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(f*N*N+(y*step)*N+x*step)*8,o=(y*n+x)*3;a[o]=halfToFloat(px.readUInt16LE(i));a[o+1]=halfToFloat(px.readUInt16LE(i+2));a[o+2]=halfToFloat(px.readUInt16LE(i+4));}faces.push(a);}
  return {N:n,faces,fmt:I.fmt,size:N};}
function bc6hToHalf(texconv,blocks,N,tmpDir){const dir=fs.mkdtempSync(path.join(tmpDir||require('os').tmpdir(),'ffsky-'));const src=path.join(dir,'in.dds');
  const H=Buffer.alloc(148);H.write('DDS ',0,'ascii');H.writeUInt32LE(124,4);H.writeUInt32LE(0x1|0x2|0x4|0x1000|0x80000,8);// 6 граней подряд = обычная 2D-текстура N×6N (тот же порядок блоков), без кубической разметки DDS
  H.writeUInt32LE(N*6,12);H.writeUInt32LE(N,16);H.writeUInt32LE((N/4)*(N*6/4)*16,20);H.writeUInt32LE(1,28);
  H.writeUInt32LE(32,76);H.writeUInt32LE(0x4,80);H.write('DX10',84,'ascii');H.writeUInt32LE(0x1000,108);H.writeUInt32LE(95,128);H.writeUInt32LE(3,132);H.writeUInt32LE(0,136);H.writeUInt32LE(1,140);
  fs.writeFileSync(src,Buffer.concat([H,blocks]));const out=path.join(dir,'out');fs.mkdirSync(out);
  const run=args=>new Promise((res,rej)=>execFile(texconv,args,{windowsHide:true,timeout:5*60e3,maxBuffer:4e6},(e,so,se)=>e?rej(Error(String(so||'')+String(se||e.message))):res()));
  const base=['-nologo','-y','-f','R16G16B16A16_FLOAT','-o',out,'--',src];
  return run(base).catch(()=>run(['-nogpu',...base])).then(()=>{const b=fs.readFileSync(path.join(out,'in.dds'));return Buffer.from(b.subarray(b.toString('ascii',84,88)==='DX10'?148:128));})
    .finally(()=>fs.rmSync(dir,{recursive:true,force:true}));}
// Сэмплер по граням куба в раскладке FACE (обратное к buildVtex)
function cubeSampler({N,faces}){const pick=(f,s,t)=>{const x=Math.max(0,Math.min(N-1,Math.round((s+1)/2*N-0.5))),y=Math.max(0,Math.min(N-1,Math.round((t+1)/2*N-0.5)));const o=(y*N+x)*3,A=faces[f];return [A[o],A[o+1],A[o+2]];};
  return (x,y,z)=>{const ax=Math.abs(x),ay=Math.abs(y),az=Math.abs(z);
    if(ax>=ay&&ax>=az)return x>0?pick(0,-z/ax,-y/ax):pick(1,z/ax,-y/ax);
    if(ay>=az)return y>0?pick(2,x/ay,z/ay):pick(3,x/ay,-z/ay);
    return z>0?pick(4,x/az,-y/az):pick(5,-x/az,-y/az);};}
// Превью: равнопромежуточная панорама W×H (rgb24) → JPEG через ffmpeg
function panorama(sample,W=640,H=320){const o=Buffer.alloc(W*H*3);for(let j=0;j<H;j++){const lat=(0.5-(j+0.5)/H)*Math.PI;for(let i=0;i<W;i++){const lon=(0.5-(i+0.5)/W)*2*Math.PI;
  const c=sample(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));for(let k=0;k<3;k++)o[(j*W+i)*3+k]=Math.max(0,Math.min(255,Math.round(255*c[k])));}}return o;}
function savePreview(ffmpeg,sample,out,W=1024,H=512){const raw=panorama(sample,W,H);return new Promise((res,rej)=>{const p=execFile(ffmpeg,['-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','-','-q:v','4',out],{windowsHide:true,timeout:60e3},e=>e?rej(Error('Превью: '+e.message)):res(out));p.stdin.end(raw);});}

module.exports={facesSampler,build,buildFromSampler,vtexInfo,decodeVtex,cubeSampler,panorama,savePreview,buildVtex,ddsCube16F,buildVmat,repairVmat,sampler,sh9,half,FACE,gameInsg,gamePak,vpkRead,vpkList,decodeHDR};
