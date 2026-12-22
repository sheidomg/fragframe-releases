'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const f=require('./faceit.cjs');
const PID='11111111-2222-3333-4444-555555555555',MID='1-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
test('summarize: result, score, map and player stats',()=>{
  const m={match_id:MID,finished_at:1700000000,status:'FINISHED',voting:{map:{pick:['de_mirage']}},results:{winner:'faction2',score:{faction1:9,faction2:13}},
    teams:{faction1:{name:'team_a',roster:[{player_id:'x'}]},faction2:{name:'team_me',roster:[{player_id:PID}]}},demo_url:['https://demos.faceit-cdn.net/x.dem.zst']};
  const s={rounds:[{teams:[{players:[{player_id:PID,player_stats:{Kills:'25',Deaths:'14',Assists:'4',ADR:'98.2','Headshots %':'52'}}]}]}]};
  const r=f.summarize(m,s,PID);
  assert.deepStrictEqual([r.map,r.result,r.score,r.k,r.d,r.a,r.adr,r.hs,r.hasDemo,r.enemy],['de_mirage','win','13:9',25,14,4,98.2,52,true,'team_a']);
  assert.ok(r.url.startsWith('https://www.faceit.com/'));});
test('input validation',()=>{
  assert.ok(f.NICK_RE.test('s1mple_')&&!f.NICK_RE.test('a b')&&!f.NICK_RE.test('x"; rm'));
  assert.ok(f.KEY_RE.test(PID)&&!f.KEY_RE.test('abc'));assert.ok(f.MATCH_RE.test(MID)&&!f.MATCH_RE.test('../x'));});
test('unpack .dem.zst and .dem.gz',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ffz-')),data=Buffer.from('PBDEMS2\0'+'x'.repeat(5000));
  fs.writeFileSync(path.join(dir,'a.dem.zst'),zlib.zstdCompressSync(data));fs.writeFileSync(path.join(dir,'b.dem.gz'),zlib.gzipSync(data));
  const out=path.join(dir,'out');fs.mkdirSync(out);
  for(const n of ['a.dem.zst','b.dem.gz']){const r=await f.unpack(path.join(dir,n),out);assert.ok(r.endsWith('.dem'));assert.deepStrictEqual(fs.readFileSync(r),data);}
  fs.writeFileSync(path.join(dir,'bad.dem.zst'),Buffer.from('not zstd'));await assert.rejects(f.unpack(path.join(dir,'bad.dem.zst'),out),/распаковать/);
  assert.ok(!fs.existsSync(path.join(out,'bad.dem.part')));});
test('key store encrypts and validates',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ffk-'));const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>Buffer.from(b).reverse().toString()};
  const s=f.store(dir,safe);assert.throws(()=>s.set({key:'bad'}));s.set({key:PID});
  assert.deepStrictEqual(s.status(),{hasKey:true,hasDownloadToken:false,encryption:true});
  assert.ok(!fs.readFileSync(path.join(dir,'faceit.bin'),'utf8').includes(PID));s.set({key:''});assert.strictEqual(s.status().hasKey,false);});
test('API errors map to clear messages; download without scope explains fallback',async()=>{
  const real=global.fetch;try{
    global.fetch=async()=>({status:400,ok:false,text:async()=>'{"error":"invalid_token"}'});await assert.rejects(f.player(PID,'nick'),e=>e.code==='BAD_KEY');
    await assert.rejects(f.player('','nick'),/ключ FACEIT/);
    global.fetch=async(url,init)=>url.includes('/download/')?{status:403,ok:false}:{status:200,ok:true,json:async()=>({match_id:MID,demo_url:['https://demos.faceit-cdn.net/cs2/x.dem.zst']})};
    await assert.rejects(f.download({key:PID},MID,os.tmpdir()),e=>e.code==='NO_DOWNLOAD_SCOPE');
    global.fetch=async()=>({status:200,ok:true,json:async()=>({player_id:'not-an-id'})});await assert.rejects(f.player(PID,'nick'),/ID игрока/);
  }finally{global.fetch=real;}});
