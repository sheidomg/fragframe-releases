'use strict';
(()=>{
function args({encoder='cpu',crf=8,plainNvenc=false}) {
  if(!['nvenc','cpu'].includes(encoder)||!Number.isInteger(crf)||crf<0||crf>35)
    throw Error('Качество должно быть целым числом от 0 до 35');
  if(encoder==='cpu') return ['-c:v','libx264','-preset','medium','-crf',String(crf)];
  // NVENC CQ 0 is automatic. Do not silently use the default average bitrate.
  // Без maxrate драйвер сам держит потолок около 55 Мбит/с, и качество ниже 12 ничего не меняет.
  if(plainNvenc) return ['-c:v','h264_nvenc','-preset','p5','-rc','vbr','-b:v','0','-cq',String(crf)];
  return ['-c:v','h264_nvenc',...HIGH,'-rc','vbr','-b:v','0','-cq',String(crf),...RATE];
}
const HIGH=['-preset','p7','-tune','hq','-multipass','fullres','-spatial-aq','1'],RATE=['-maxrate','240M','-bufsize','240M'];
const COLOR=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv'];
// Старые видеокарты и драйверы: те же аргументы без режимов, которых может не быть
function fallback(o,list){
  if((o.encoder||'cpu')!=='nvenc'||o.plainNvenc)return null;
  const i=list.indexOf('h264_nvenc')+1,out=[...list];
  out.splice(i,HIGH.length,'-preset','p5');
  const k=out.indexOf('-maxrate');out.splice(k,RATE.length);
  return out;
}
function update(o,k,v){
  const next={...o,[k]:v};
  const key=e=>e==='cpu'?'qualityCpu':'qualityNvenc';
  if(k==='encoder'&&v!==o.encoder){next[key(o.encoder)]=o.crf;next.crf=o[key(v)]??8}
  if(k==='fps' && (o.captureFps===o.fps||o.captureFps<v))next.captureFps=v;
  if(k==='captureFps' && v<o.fps)next.captureFps=o.fps;
  if(k==='crf')next[key(o.encoder)]=v;
  return next;
}
// Only widen narrower sources on export. Keep the CS2 capture size unchanged.
function outputSize({resolution,stretch169}) {
  if (stretch169!==true || !/^\d{3,4}x\d{3,4}$/.test(resolution)) return resolution;
  const [w,h]=resolution.split('x').map(Number);
  if (!w || !h || w*9>=h*16) return resolution;
  const height = [720,1080,1440,2160].find(size=>size>=h && size<=h*1.5)
    || Math.min(4320,Math.ceil(h/18)*18);
  return (height/9*16)+'x'+height;
}
if(typeof module!=='undefined'&&module.exports)module.exports={args,update,fallback,COLOR,outputSize};
else window.FFQuality={update,outputSize};
})();
