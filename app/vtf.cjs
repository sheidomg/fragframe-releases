'use strict';
// Декодер VTF (Source 1) — собственная реализация по открытой спецификации формата (Valve Developer Wiki: VTF).
// Нужен для импорта старых скайбоксов (6 граней *_ft/_bk/_lf/_rt/_up/_dn.vtf) в формат неба CS2.
// Возвращает самый крупный mip первого кадра как Float32Array RGB. 8-битные значения по умолчанию кладутся как есть (0..1),
// без линеаризации sRGB: так небо в CS2 совпадает по яркости с эталонными готовыми небесами (проверено сравнением куба).
// {linear:true} — перевести 8-бит из sRGB в линейный цвет.
const FMT={RGBA8888:0,ABGR8888:1,RGB888:2,BGR888:3,I8:5,IA88:6,ARGB8888:11,BGRA8888:12,DXT1:13,DXT3:14,DXT5:15,BGRX8888:16,DXT1A:20,RGBA16161616F:24,RGBA16161616:25};
const BPP={0:4,1:4,2:3,3:3,5:1,6:2,11:4,12:4,16:4,24:8,25:8};
const BLOCK={13:8,20:8,14:16,15:16};

function mipSize(fmt,w,h){if(BLOCK[fmt])return Math.max(1,(w+3)>>2)*Math.max(1,(h+3)>>2)*BLOCK[fmt];if(!BPP[fmt])throw Error('VTF: формат '+fmt+' не поддерживается');return w*h*BPP[fmt];}

const LIN=new Float32Array(256).map((_,i)=>{const c=i/255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);});
const RAW=new Float32Array(256).map((_,i)=>i/255);let s2l=RAW;
function halfToFloat(h){const s=h>>15?-1:1,e=(h>>10)&31,m=h&1023;if(e===0)return s*m*Math.pow(2,-24);if(e===31)return m?NaN:s*Infinity;return s*(1+m/1024)*Math.pow(2,e-15);}

function rgb565(c){return [((c>>11)&31)*255/31,((c>>5)&63)*255/63,(c&31)*255/31];}
function decodeDXT(buf,off,w,h,fmt,out){const bs=BLOCK[fmt];const bw=Math.max(1,(w+3)>>2),bh=Math.max(1,(h+3)>>2);
  for(let by=0;by<bh;by++)for(let bx=0;bx<bw;bx++){const o=off+(by*bw+bx)*bs,co=fmt===13||fmt===20?o:o+8;
    const c0=buf.readUInt16LE(co),c1=buf.readUInt16LE(co+2),bits=buf.readUInt32LE(co+4);const a=rgb565(c0),b=rgb565(c1);
    const pal=[a,b,(c0>c1||fmt===14||fmt===15)?a.map((v,k)=>(2*v+b[k])/3):a.map((v,k)=>(v+b[k])/2),(c0>c1||fmt===14||fmt===15)?a.map((v,k)=>(v+2*b[k])/3):[0,0,0]];
    for(let py=0;py<4;py++)for(let px=0;px<4;px++){const x=bx*4+px,y=by*4+py;if(x>=w||y>=h)continue;const c=pal[(bits>>(2*(py*4+px)))&3];const p=(y*w+x)*3;
      out[p]=s2l[Math.round(c[0])];out[p+1]=s2l[Math.round(c[1])];out[p+2]=s2l[Math.round(c[2])];}}}

function decode(buf,{linear=false}={}){s2l=linear?LIN:RAW;
  if(buf.toString('ascii',0,4)!=='VTF\0')throw Error('Не VTF');const major=buf.readUInt32LE(4),minor=buf.readUInt32LE(8),hdr=buf.readUInt32LE(12);
  if(major!==7||minor>5)throw Error('VTF: версия '+major+'.'+minor+' не поддерживается');
  const w=buf.readUInt16LE(16),h=buf.readUInt16LE(18),flags=buf.readUInt32LE(20),frames=buf.readUInt16LE(24),firstFrame=buf.readUInt16LE(26);
  const fmt=buf.readInt32LE(52),mips=buf[56],lowFmt=buf.readInt32LE(57),lw=buf[61],lh=buf[62];const depth=minor>=2?Math.max(1,buf.readUInt16LE(63)):1;
  const faces=(flags&0x4000)?(minor<5&&firstFrame===0xffff?7:6):1;if(w>8192||h>8192)throw Error('VTF: слишком большой');
  let dataOff;
  if(minor>=3){const n=buf.readUInt32LE(68);for(let i=0;i<n;i++){const e=80+i*8;const tag=buf.readUInt32LE(e)&0xffffff;if(tag===0x30)dataOff=buf.readUInt32LE(e+4);}
    if(dataOff===undefined)throw Error('VTF: нет данных изображения');}
  else{const low=lowFmt>=0&&lw&&lh?mipSize(lowFmt,lw,lh):0;dataOff=hdr+low;}
  // mips от мелкого к крупному; внутри mip: кадры × грани × срезы
  let off=dataOff;for(let m=mips-1;m>=1;m--){const mw=Math.max(1,w>>m),mh=Math.max(1,h>>m);off+=mipSize(fmt,mw,mh)*frames*faces*Math.max(1,depth>>m);}
  const need=mipSize(fmt,w,h);if(off+need>buf.length)throw Error('VTF: файл обрезан');
  const out=new Float32Array(w*h*3);
  if(BLOCK[fmt])decodeDXT(buf,off,w,h,fmt,out);
  else if(fmt===24||fmt===25){for(let i=0;i<w*h;i++){const p=off+i*8;for(let k=0;k<3;k++){const v=buf.readUInt16LE(p+k*2);out[i*3+k]=fmt===24?halfToFloat(v):v/65535*16;}}}
  else{const bpp=BPP[fmt];const ord={0:[0,1,2],1:[3,2,1],2:[0,1,2],3:[2,1,0],11:[1,2,3],12:[2,1,0],16:[2,1,0]}[fmt];
    for(let i=0;i<w*h;i++){const p=off+i*bpp;if(fmt===5||fmt===6){const v=s2l[buf[p]];out[i*3]=out[i*3+1]=out[i*3+2]=v;continue;}
      out[i*3]=s2l[buf[p+ord[0]]];out[i*3+1]=s2l[buf[p+ord[1]]];out[i*3+2]=s2l[buf[p+ord[2]]];}}
  return {w,h,fmt,rgb:out};}

module.exports={decode,FMT,mipSize};
