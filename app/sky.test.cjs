'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
const sky=require('./sky.cjs'),kv=require('./kv3.cjs'),st=require('./skytex.cjs');
test('sky: каталог 146 как в CS.CHRONO, источники GameBanana, всё личное',()=>{
  const c=sky.CATALOG;assert.equal(c.skies.length,146);const ids=new Set(c.skies.map(x=>x.id));assert.equal(ids.size,146);
  const cats=new Set(c.categories.map(x=>x.id));
  for(const x of c.skies){assert.match(x.id,sky.ID_RE);assert.ok(x.name);assert.ok(cats.has(x.cat),x.id);assert.equal(x.dist,false);
    assert.match(x.page,/^https:\/\/gamebanana\.com\/mods\/\d+$/);assert.ok(x.file.id>0&&x.file.size>0&&/^[0-9a-f]{32}$/.test(x.file.md5),x.id);assert.match(x.file.name,/\.(7z|zip|rar)$/i);}
  assert.equal(c.skies.find(x=>x.id==='cold_valley').name,'Cold valley');assert.equal(c.skies.find(x=>x.id==='sky1_02').mod,7110);
  assert.ok(!JSON.stringify(c).match(/polyhaven/i));});
test('sky: библиотека, проверка ID, очистка старой коллекции Poly Haven',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ffsky-'));fs.mkdirSync(path.join(dir,'autumn_field'));fs.writeFileSync(path.join(dir,'autumn_field','autumn_field_4k.hdr'),'x');
  const s=sky.create(dir);assert.equal(s.cleanupLegacy(''),1);assert.ok(!fs.existsSync(path.join(dir,'autumn_field')));
  const L=s.list();assert.equal(L.skies.length,146);assert.ok(L.skies.every(x=>!x.installed&&!x.dist));
  for(const bad of ['../x','a b','A','x;rm','',"a\"b"])assert.throws(()=>s.preview(bad));
  assert.throws(()=>s.install('no_such_sky',{}),/каталог/);await assert.rejects(s.install('cold_valley',{hlae:'',ffmpeg:''}),/HLAE/);
  s.fav('cold_valley',true);assert.ok(sky.create(dir).list().skies.find(x=>x.id==='cold_valley').fav);
  fs.rmSync(dir,{recursive:true,force:true});});
test('vtf: декодирование BGR888 и сэмплер граней скайбокса',()=>{const vtf=require('./vtf.cjs');
  const w=4,hh=4,H=Buffer.alloc(80);H.write('VTF\0',0,'latin1');H.writeUInt32LE(7,4);H.writeUInt32LE(2,8);H.writeUInt32LE(80,12);H.writeUInt16LE(w,16);H.writeUInt16LE(hh,18);H.writeUInt16LE(1,24);
  H.writeInt32LE(3,52);H[56]=1;H.writeInt32LE(-1,57);H.writeUInt16LE(1,63);const px=Buffer.alloc(w*hh*3);for(let i=0;i<w*hh;i++){px[i*3]=0;px[i*3+1]=128;px[i*3+2]=255;}
  const im=vtf.decode(Buffer.concat([H,px]));assert.equal(im.w,4);assert.ok(Math.abs(im.rgb[0]-1)<1e-6&&Math.abs(im.rgb[1]-128/255)<1e-6&&im.rgb[2]===0);
  const face=v=>({w:2,h:2,rgb:new Float32Array(12).fill(v)});const F={ft:face(.1),bk:face(.2),lf:face(.3),rt:face(.4),up:face(.5),dn:face(.6)};const smp=st.facesSampler(F);
  assert.equal(smp(1,0,0)[0].toFixed(1),'0.1');assert.equal(smp(-1,0,0)[0].toFixed(1),'0.2');assert.equal(smp(0,-1,0)[0].toFixed(1),'0.3');assert.equal(smp(0,1,0)[0].toFixed(1),'0.4');
  assert.equal(smp(0,0,1)[0].toFixed(1),'0.5');assert.equal(smp(0,0,-1)[0].toFixed(1),'0.6');});
test('skytex: cubeSampler обратен раскладке граней buildVtex',()=>{const N=4;const faces=[0,1,2,3,4,5].map(f=>new Float32Array(N*N*3).fill(f));const smp=st.cubeSampler({N,faces});
  assert.deepEqual([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(d=>smp(...d)[0]),[0,1,2,3,4,5]);});
test('kv3: ID ссылок = MurmurHash64B как в файлах игры',()=>{
  assert.equal(kv.murmur64('materials/skybox/convoy_sky_001_exr_cd9c7418.vtex').toString(16),'664cec9f4911ad54');});
test('kv3: запись и чтение материала неба',()=>{
  const b=st.buildVmat('materials/fragframe/x.vmat','materials/fragframe/x_env.vtex',null);const r=kv.readResource(b);
  assert.deepEqual(r.blocks.map(x=>x.type),['RERL','DATA']);assert.equal(r.size,b.length);
  const ref=kv.readRERL(r.blocks[0].data)[0];assert.equal(ref.name,'materials/fragframe/x_env.vtex');assert.equal(ref.id,kv.murmur64(ref.name));
  const m=kv.readKV3(r.blocks[1].data).root;assert.equal(m.m_shaderName,'sky.vfx');assert.equal(m.m_textureParams[0].m_pValue,'materials/fragframe/x_env.vtex');
  assert.equal(m.m_floatParams[0].m_flValue.type,kv.T.FLOAT);});
test('skytex: кубмапа RGBA16F, размеры и заголовок',async()=>{
  const N=8,b=await st.buildVtex(()=>[1,0.5,0.25],N);const r=kv.readResource(b);const D=r.blocks[0].data;
  assert.equal(r.blocks[0].type,'DATA');assert.equal(D.readUInt16LE(2),16);assert.equal(D.readUInt16LE(20),N);assert.equal(D[26],10);assert.equal(D[27],1);
  assert.equal(r.tail.length,N*N*8*6);assert.equal(r.tail.readUInt16LE(0),0x3c00);assert.equal(r.tail.readUInt16LE(2),0x3800);
  assert.equal(st.half(65504*2),0x7bff);assert.equal(st.half(-1),0);});
test('skytex: заголовок DDS-кубмапы RGBA16F для texconv',()=>{
  const d=st.ddsCube16F(Buffer.alloc(4*4*8*6),4);assert.equal(d.toString('ascii',0,4),'DDS ');assert.equal(d.toString('ascii',84,88),'DX10');
  assert.equal(d.readUInt32LE(128),10);assert.equal(d.readUInt32LE(136),4);assert.equal(d.length,148+4*4*8*6);});
test('demotools: команда загрузки безопасна',()=>{const dt=require('./demotools.cjs');
  assert.equal(dt.loadCommand('C:\\a b\\DemoTools2.dll'),'mirv_loadlibrary "C:/a b/DemoTools2.dll"');
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'ffdt2-'));const f=dt.install(d);assert.ok(fs.existsSync(f));assert.ok(fs.existsSync(path.join(d,'LICENSE')));fs.rmSync(d,{recursive:true,force:true});});
