'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {batch,create}=require('./feedback.cjs');
const {tips,lookup}=require('./i18n-help.js');
const server='https://example.test';
const version='1.8.2';
const done={status:'done',outputs:['file.mp4']};
test('Feedback only on success, explicit, minimal payload, duplicate and retry handling',async()=>{
  const sent=[];
  const api=create({server,version,fetchImpl:async(url,{body})=>{
    sent.push(JSON.parse(body));
    assert.equal(url,server+'/feedback');
    if(sent.length===1)throw Error('offline');
    return {ok:true,json:async()=>({ok:true})};
  }});
  for(const job of [{...done,status:'error'},{...done,status:'stopped'},{...done,failedClips:1},{...done,outputs:[]}])
    assert.equal(api.offer(job),undefined);
  const review={id:api.offer(done),stars:4,comment:'  test 76561198000000001  '};
  for(const stars of [0,null,5.5,6]) assert.equal(await api.send({...review,stars}),false);
  assert.equal(await api.send({...review,comment:'x'.repeat(301)}),false);
  assert.equal(sent.length,0);
  assert.equal(await api.send(review),false);
  assert.deepEqual(await Promise.all([api.send(review),api.send(review)]),[true,false]);
  assert.equal(await api.send(review),false);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[0],sent[1]);
  assert.deepEqual(Object.keys(sent[0]).sort(),['comment','eid','sender','stars','version']);
  assert.equal(sent[0].comment,'test <steamid>');
});
test('Log bursts do not trigger a write per line and completion is immediate',async()=>{
  let calls=0;
  const b=batch(()=>calls++,10);
  for(let i=0;i<10000;i++)b.schedule();
  assert.equal(calls,0);
  b.flush();
  assert.equal(calls,1);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(calls,1);
  b.schedule();
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(calls,2);
});
test('Beginner tips cover fragment controls with Russian and English text',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const source=fs.readFileSync(path.join(__dirname,'fragment-settings.js'),'utf8');
  for(const [,label] of source.matchAll(/\b(?:check|field|block|numf|slider|linkField|colorRow|rng)\('([^']+)'/g)){
    assert(lookup(label),label);
  }
  assert.match(source,/window\.FFHint\('Карта'\)/);
  assert(tips.size>=160);
  for(const [label,[ru,en]] of tips){
    assert(/[а-яё]/i.test(ru)&&en.length>10&&!/[а-яё]/i.test(en),label);
  }
  assert(lookup('DOF (ReShade)')[0].includes('Soft'));
  assert(lookup('Bloom · ReShade: 90%'));
});
