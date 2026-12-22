'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const radar=require('./radar.cjs'),mat=require('./materials.cjs'),quality=require('./quality.js');
const cap=require('./capture.cjs'),{environment}=require('./record.cjs');
const base=cap.defaults;
test('CQ, CRF и частота без размытия меняются независимо',()=>{
 let s={...base,captureFps:60,fps:60};
 s=quality.update(s,'crf',1);
 a.deepEqual(quality.args(s).slice(-8),['-b:v','0','-cq','1','-maxrate','240M','-bufsize','240M']);
 s=quality.update(s,'encoder','cpu');
 s=quality.update(s,'crf',0);
 a.deepEqual(quality.args(s).slice(-2),['-crf','0']);
 a.equal(quality.update(s,'encoder','nvenc').crf,1);
 a.equal(quality.update(s,'fps',120).captureFps,120);
 for(const crf of [-1,36,NaN,'auto'])a.throws(()=>quality.args({...s,crf}));
});
test('Читаются только числовые параметры радара из профиля',()=>{
 const data=radar.parse('"cl_radar_scale" "0.443463"\n"cl_radar_rotate" "false"\n"cl_radar_scale" "7"\n"cl_hud_radar_scale" "1; quit"\n"bind" "1"');
 a.deepEqual(data,{cl_radar_scale:.443463,cl_radar_rotate:0});
 a.equal(radar.account('76561197960265729'),'1');
 a.equal(radar.account('../../test'),undefined);
 a.deepEqual(radar.commands({radarMode:'player'}),['cl_drawhud_force_radar 0']);
 a.equal(require('./reshade.cjs').sessions([{...base,radarMode:'round'},{...base,radarMode:'player'}]).length,2);
});
test('До перемотки применяется окружение без запуска захвата',()=>{
 const sent=[];
 environment(c=>sent.push(c),{...base,skyColorEnabled:true,skyColor:'#abcd00',bloom:1},true);
 a.ok(sent.includes('mirv_sky color 171 205 0 255'));
 a.ok(sent.includes('mirv_reshade enabled 1'));
 a.ok(!sent.some(s=>s.includes('mirv_streams')));
 environment(c=>sent.push(c),base,true);
 a.equal(sent.at(-1),'mirv_reshade enabled 0');
});
function tga(ch,v){
 const b=Buffer.alloc(18+ch*128*128,v);
 b.fill(0,0,18);b[2]=2;b[12]=128;b[14]=128;b[16]=ch*8;b[17]=32;
 return b;
}
test('Пистолет отделён от основного оружия, капли не затрагивают руки',()=>{
 const gun=tga(4,255),blank=tga(4,0),raw=tga(3,120);
 const opts={...base,hudMode:'none',resolution:'128x128'};
 for(const matPistol of ['fire','blood','toxic','galaxy','gold','diamond','sakura','void']){
   const o={...opts,matPistol};
   cap.validateCapture({...o,resolution:base.resolution});
   const frame=Buffer.from(raw);
   a.deepEqual(mat.paint(frame,[gun,blank,blank],o,1),[0,0,0,16384]);
   a.notDeepEqual(frame,raw);
   a.deepEqual(mat.paint(frame,[gun,blank,gun],o,1),[0,0,0,0]);
 }
});
test('Удаление временных файлов ограничено сессией',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'fragframe115-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const session=await require('./export.cjs').createSession({output:root,map:'de_test'});
 const dir=path.join(session.work,'clip_001'),file=path.join(dir,'FragFrame.mp4');
 await fs.mkdir(path.join(dir,'capture'),{recursive:true});
 await fs.writeFile(file,'test');
 const final=path.join(session.folder,'0000.mp4');await fs.writeFile(final,'final');
 const {release}=require('./tracks.cjs');
 await a.rejects(release(session,[{file:final}]));
 await release(session,[{file}]);
 a.deepEqual(await fs.readdir(dir),[]);
 a.equal(await fs.readFile(final,'utf8'),'final');
});
