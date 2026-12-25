'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const D=require('./demofile.cjs'),O=require('./olddemo.cjs');
const num=(n,v)=>Buffer.concat([D.writeVarint(n<<3),D.writeVarint(v)]);
const cmd=(c,tick,b)=>Buffer.concat([D.writeVarint(c),D.writeVarint(tick),D.writeVarint(b.length),b]);
const packet=list=>{const w=new D.BitWriter();for(const [t,d] of list)w.message(t,Buffer.from(d));return D.bytesField(3,w.end());};
function demo(file,v,packets){
  const head=Buffer.alloc(16);head.write('PBDEMS2\0','latin1');
  fs.writeFileSync(file,Buffer.concat([head,cmd(1,0xffffffff,Buffer.concat([D.bytesField(1,Buffer.from('PBDEMS2\0')),num(2,v)])),...packets,cmd(0,900,Buffer.alloc(0))]));
}
const read=file=>[...D.commands(file)].map(c=>{let b=c.body;if(c.cmd===13)b=D.field(D.fields(b),2);const d=c.cmd===7||c.cmd===13?D.field(D.fields(b),3):null;return [c.cmd,c.tick,d&&[...D.messages(d)].map(m=>[m.type,m.data.toString()])];});
test('какие демки игра открывает сама, какие надо переделать',()=>{
  assert.equal(O.label(14126),'1.41.2.6');
  for(const [v,k] of [[13947,'unsupported'],[13948,'upgrade'],[14074,'upgrade'],[14141,'upgrade'],[14142,'unsupported'],[14150,'native'],[14202,'native'],[0,'native']])assert.equal(O.kind(v),k,String(v));
});
test('устаревшее сообщение убирается только из копии, остальное не меняется',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ff-old-')),src=path.join(dir,'a.dem'),out=path.join(dir,'copy');
  try{
    const keep=[[4,'tick'],[55,'entities'],[400,'event']],full=Buffer.concat([D.bytesField(1,Buffer.from('tables')),D.bytesField(2,packet([[55,'full'],[138,'x']]))]);
    demo(src,14155,[cmd(7,10,packet([keep[0],[138,'decals'],keep[1],keep[2]])),cmd(7,20,packet(keep)),cmd(13,30,full)]);
    const before=fs.readFileSync(src),r=await O.prepare(src,out);
    assert.notEqual(r.demo,src);assert.ok(fs.readFileSync(src).equals(before));
    assert.deepEqual(read(r.demo).slice(1),[[7,10,keep],[7,20,keep],[13,30,[[55,'full']]],[0,900,null]]);
    demo(src,14155,[cmd(7,20,packet(keep))]);assert.deepEqual(await O.prepare(src,out),{demo:src});assert.ok(!fs.existsSync(out),'лишней копии нет');
    demo(src,14202,[cmd(7,10,packet([[138,'x']]))]);assert.equal((await O.prepare(src,out)).demo,src,'новые демки не трогаем');
    demo(src,13900,[]);await assert.rejects(O.prepare(src,out),/1\.39\.0\.0 новая CS2 не открывает/);
    // Битая старая демка: понятная ошибка, копия не остаётся
    demo(src,14126,[]);await assert.rejects(O.prepare(src,out),/Не удалось переделать старую демку/);assert.ok(!fs.existsSync(out));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
