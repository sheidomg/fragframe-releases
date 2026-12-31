'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {create,stamp}=require('./workspace.cjs');
const {snapshot,changed}=require('./workspace.js');

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ff-session-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const files=['one.dem','two.dem'].map(f=>path.join(dir,f));
  const demos=files.map(file=>{
    fs.writeFileSync(file,'demo');
    return {path:file,players:[{id:'p'}],events:[{tick:1200}]};
  });
  const stamps=new Map(files.map(f=>[f,stamp(fs.statSync(f))]));
  const parse=async f=>demos.find(d=>d.path===f);
  const settings={pre:2,game:'original',language:'ru'};
  const state={demos,selected:files[1],player:'p',page:'demo',tab:'generator',picked:[1200],
    settings:{...settings,pre:8},clips:[{start:800,end:1400,sel:true,overrides:{skins:true}}],
    editClip:0,clipDraft:{gradeExposure:0.25},skinEditor:'fragment',fsTab:'effects',
    account:{token:'private'},active:{status:'running'},queue:[{status:'running'}],log:['private'],
    busy:true,avatars:{p:'private'},previewing:true};
  const input=snapshot(state,{skin:{slot:'knife',model:507,draft:{paint:576}}});
  return {dir,files,stamps,parse,settings,state,input};
}

test('Сбой процесса: демки, фрагменты, черновики и настройки восстанавливаются без автозапуска записи', async t=>{
  const {dir,stamps,parse,settings,state,input}=fixture(t);
  create(dir).save(input,stamps,settings);
  const next=create(dir);
  const {state:s,rev}=await next.open(parse,{...settings,game:'new'});
  assert.deepEqual(s.demos,state.demos);
  for(const key of ['selected','player','picked','clips','tab','editClip','clipDraft','fsTab'])
    assert.deepEqual(s[key],state[key]);
  assert.equal(s.skin.draft.paint,576);
  assert.equal(s.settings.pre,8);
  assert.equal(s.settings.game,'new');
  for (const key of ['account','active','queue','busy','log','avatars','previewing']) assert(!(key in s));
  assert(!fs.readFileSync(path.join(dir,'workspace-1.json'),'utf8').includes('private'));
  assert.equal(changed(state,{...state,log:[],active:null}),false);
  assert.equal(changed(state,{...state,clips:[]}),true);
  next.ready(rev);
  next.close();
  assert.deepEqual(await create(dir).open(parse,settings),{available:true});
  assert.deepEqual((await create(dir).open(parse,settings,true)).state.clips,state.clips);
});

test('Сбой при восстановлении не зацикливает запуск',async t=>{
  const {dir,stamps,parse,settings,input}=fixture(t);
  create(dir).save(input,stamps,settings);
  await create(dir).open(parse,settings);
  const next=create(dir);
  assert.deepEqual(await next.open(parse,settings),{available:true});
  const result=await next.open(parse,settings,true);
  next.ready(result.rev);
  assert.deepEqual((await create(dir).open(parse,settings)).state.picked,[1200]);
});

test('Последняя копия повреждена, остались временные данные: открывается предыдущая',async t=>{
  const {dir,stamps,parse,settings,input}=fixture(t);
  const store=create(dir);
  store.save(input,stamps,settings);
  store.save({...input,clips:[]},stamps,settings);
  fs.writeFileSync(path.join(dir,'workspace-0.json'),'{');
  fs.writeFileSync(path.join(dir,'workspace-1.json.tmp'),'{"unfinished":');
  const result=await create(dir).open(parse,settings);
  assert.equal(result.state.clips.length,1);
});

test('Смена или удаление демки не переносит нарезку на другой матч',async t=>{
  const {dir,stamps,parse,files,settings,input}=fixture(t);
  create(dir).save(input,stamps,settings);
  fs.appendFileSync(files[1],'changed');
  const result=await create(dir).open(parse,settings);
  assert.deepEqual(result.missing,['two.dem']);
  assert.equal(result.state.selected,files[0]);
  assert.equal(result.state.clips.length,0);
  assert(!result.state.clipDraft);
  fs.unlinkSync(files[0]);
  assert.equal((await create(dir).open(parse,settings,true)).missing.length,2);
});

test('Восстановление формы создания клипов и отмена черновиков', t=>{
  const {state}=fixture(t);
  const drafts={creation:{rounds:[1,3],mode:'moments',pre:4},skin:{model:507}};
  const open=snapshot({...state,modal:true,skinEditor:null},drafts);
  assert.deepEqual(open.creation,drafts.creation);
  assert(!open.skin);
  assert(!snapshot({...state,modal:false},drafts).creation);
});
