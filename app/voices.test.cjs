'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const D=require('./demofile.cjs'),V=require('./voices.cjs'),W=require('./workshop.cjs'),cap=require('./capture.cjs');
const {vpkList}=require('./skytex.cjs');
const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'ff-voices-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};
const cmd=(c,tick,body)=>Buffer.concat([D.writeVarint(c),D.writeVarint(tick>>>0),D.writeVarint(body.length),body]);
const packet=list=>{const w=new D.BitWriter();for(const [type,data] of list)w.message(type,data);return D.bytesField(3,w.end());};
const demo=(map,extra=[])=>{const head=Buffer.alloc(16);head.write('PBDEMS2\0','latin1');return Buffer.concat([head,
  cmd(D.CMD.fileHeader,-1,D.bytesField(5,Buffer.from(map))),
  cmd(D.CMD.signon,-1,packet([[40,D.bytesField(15,Buffer.from(map))],[51,D.bytesField(1,Buffer.from(map))]])),
  cmd(D.CMD.packet,1,packet([[8,D.bytesField(1,Buffer.from(map))]])),...extra,cmd(D.CMD.stop,9999,Buffer.alloc(0))]);};
const strings=file=>{const out=[];for(const c of D.commands(file)){if(c.cmd===D.CMD.fileHeader)out.push(D.field(D.fields(c.body),5).toString());
  else if([D.CMD.signon,D.CMD.packet].includes(c.cmd))for(const m of D.messages(D.field(D.fields(c.body),3)))out.push(m.type+':'+D.fields(Buffer.from(m.data))[0][2].toString());}return out;};

test('Мастерская: карта меняется во всей копии демки, исходник цел',async t=>{
  const dir=tmp(t),src=path.join(dir,'a.dem'),dst=path.join(dir,'b.dem'),tail=cmd(D.CMD.packet,500,packet([[8,D.bytesField(1,Buffer.from('de_dust2'))]]));
  fs.writeFileSync(src,demo('de_dust2',[tail]));const before=fs.readFileSync(src);
  await W.remapDemo(src,dst,'long_workshop_name');
  assert.deepEqual(strings(dst),['long_workshop_name','40:long_workshop_name','51:long_workshop_name','8:long_workshop_name','8:de_dust2']);
  assert.deepEqual(fs.readFileSync(src),before);
  await W.remapDemo(src,dst,'de_dust2');assert.deepEqual(fs.readFileSync(dst),before);
});
test('Мастерская: имя проверяется, выбор действует только для своей карты',()=>{
  assert.equal(W.forDemo('de_dust2:123/de_dust2_snow','de_dust2'),'123/de_dust2_snow');
  assert.equal(W.forDemo('de_dust2:123/de_dust2_snow','de_mirage'),'');
  assert.equal(W.forDemo('','de_dust2'),'');
  for(const bad of ['123/x','de_dust2:../x','de_dust2:1/../../x','de_dust2:1/a/b','de_dust2:1/a|b','de_dust2:1/a..b']){
    assert.equal(W.parse(bad),null,bad);assert.throws(()=>cap.validateCapture({...cap.defaults,workshopMap:bad}),/Мастерской/);}
  cap.validateCapture({...cap.defaults,workshopMap:'de_dust2:123/de_dust2_snow',separateVoices:true});
});
test('Мастерская: список читает только оглавление, пустые карты отмечены',async t=>{
  const steam=tmp(t),game=path.join(steam,'common','cs','game','bin','win64','cs2.exe'),dir=path.join(steam,'workshop','content','730','77');
  fs.mkdirSync(dir,{recursive:true});
  const z=Buffer.from([0]),entry=Buffer.alloc(18);entry.writeUInt16LE(0x7fff,6);entry.writeUInt16LE(0xffff,16);
  const tree=Buffer.concat([Buffer.from('vpk\0maps\0de_test\0'),entry,z,z,z]),head=Buffer.alloc(28);
  head.writeUInt32LE(0x55aa1234,0);head.writeUInt32LE(2,4);head.writeUInt32LE(tree.length,8);
  fs.writeFileSync(path.join(dir,'77.vpk'),Buffer.concat([head,tree]));
  assert.equal(vpkList(path.join(dir,'77.vpk'),'maps/').length,1);
  fs.writeFileSync(path.join(dir,'publish_data.txt'),'"publish_data" { "title" "Снежная" }');
  const [m]=W.list(game);assert.deepEqual([m.key,m.title,m.empty],['77/de_test','Снежная',true]);
  await assert.rejects(W.prepare({demo:'x.dem',game,key:'77/de_test'},path.join(steam,'out')),/пустая/);
  await assert.rejects(W.prepare({demo:'x.dem',game,key:'78/de_test'},path.join(steam,'out')),/не найдена/);
});
test('Голоса: длина пакетов, место на дорожке, выбор команды',()=>{
  assert.equal(V.samples(Buffer.from([0x70])),480);assert.equal(V.samples(Buffer.from([0x78])),960);assert.equal(V.samples(Buffer.alloc(0)),0);
  const p=tick=>({tick,data:Buffer.from([0x78])}),at=V.place([p(64),p(64),p(65),p(192)],64);
  assert.equal(at[1]-at[0],960);assert.equal(at[2]-at[1],960);assert.equal(at[3]-at[0],96000);
  assert.ok(V.wanted('team',2,2)&&!V.wanted('team',3,2)&&V.wanted('enemy',3,2)&&V.wanted('all',3,2));
  assert.equal(V.wanted('off',2,2),false);
  for(const t of [undefined,0,1])assert.ok(!V.wanted('team',t,2)&&!V.wanted('team',2,t)&&!V.wanted('enemy',t,2),'неизвестная команда не попадает');
  assert.ok(V.loudness(new Float32Array(48000).fill(0.03))>1);assert.equal(V.loudness(new Float32Array(48000)),1);
});
test('Голоса: старый формат остаётся в игре, без речи дорожка пустая',t=>{
  const dir=tmp(t),file=path.join(dir,'a.dem');
  const voice=format=>{const id=Buffer.alloc(9);id[0]=4<<3|1;id.writeBigUInt64LE(76561198000000001n,1);
    return cmd(D.CMD.packet,200,packet([[47,Buffer.concat([D.bytesField(1,Buffer.concat([Buffer.from([1<<3,format]),D.bytesField(2,Buffer.from([1,2,3]))])),id])]]));};
  const args={demo:file,ffmpeg:'нет',dir:path.join(dir,'out'),teams:{},clips:[{start:128,end:256,player:'76561198000000001',mode:'team'}]};
  fs.writeFileSync(file,demo('de_dust2',[voice(0)]));assert.deepEqual(V.build(args),{unsupported:true});
  fs.writeFileSync(file,demo('de_dust2'));const [c]=V.build(args).clips;
  assert.equal(c.players,0);assert.equal(fs.statSync(c.file).size,44+2*48000*2);
});
test('Очередь сжатия: запись не ждёт, ошибка не теряется, захват в работе один',async()=>{
  const log=[],q=require('./finish.cjs')((i,a,e)=>log.push([i,a,e.message])),gate=()=>{let go;const p=new Promise(r=>go=r);return {p,go};};
  const a=gate();let running=0,most=0;const job=(p,fail)=>async()=>{most=Math.max(most,++running);await p;running--;if(fail)throw Error(fail);};
  await q.add(0,1,job(a.p));assert.ok(q.busy());
  let second=false;const next=q.add(1,1,job(Promise.resolve(),'битый')).then(()=>second=true);
  await new Promise(r=>setImmediate(r));assert.equal(second,false);
  a.go();await next;await q.add(2,1,()=>{throw Error('сразу');});await q.settle();await q.settle();
  assert.equal(most,1);assert.equal(q.busy(),false);
  assert.deepEqual(log,[[1,1,'битый'],[2,1,'сразу']]);assert.deepEqual(q.redo.map(x=>x.i),[1,2]);
});
