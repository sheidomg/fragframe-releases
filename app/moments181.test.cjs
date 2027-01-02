'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {plan, planPicks, victimClips, clipWindow} = require('./model.cjs');
const {slices} = require('./export.cjs');
const {clipOptions} = require('./record.cjs');
const ids = Array.from({length:6}, (_, i)=>String(76561197960265729n + BigInt(i)));
const players = ids.map((id,i)=>({id,name:'ABCDEF'[i]}));
const events = [20,29,38,48,59].map((s,i)=>({tick:s*64,round:1,attacker:ids[0],victim:ids[i+1]}));
const demo = {events,players};
const opts = {merge:true,pre:10,post:10,trackEvents:true};

test('Each kill renews only the post timer. Expiry starts a separate clip despite overlapping lead-ins',()=>{
  const clips = plan([...events].reverse(),opts);
  assert.deepEqual(clips.map(c=>[c.start/64,c.end/64,c.kills]),[[10,48,3],[38,58,1],[49,69,1]]);
  assert.deepEqual(slices({clip:clips[0],frames:1140},30),[{first:0,last:1140,tick:1280}]);
  assert.equal(plan(events,{...opts,post:9,pre:30}).length,5);
  assert.equal(plan(events,{...opts,post:9.5,pre:0}).length,3);
  assert.equal(plan(events,{...opts,merge:false}).length,5);
  assert.equal(plan(events,{...opts,mergeMode:'round'}).length,1);
  const pair = [events[0],{...events[1],tick:30*64-1}];
  assert.equal(plan(pair,opts).length,1);
  assert.equal(plan([pair[0],{...pair[1],round:2}],opts).length,2);
  assert.equal(plan([pair[0],{...pair[1],attacker:ids[2]}],opts).length,2);
  assert.equal(plan(pair,{...opts,maxTick:31*64})[0].end,31*64);
});

test('Switching a series to victim POV uses each individual lead-in and retains overrides and full rounds',()=>{
  const clips = planPicks(demo,events,'kill','player',opts);
  clips[0].overrides={recordAudio:true};
  const original = structuredClone(clips), full = {full:true,round:2};
  const switched = victimClips(demo,[...clips,full],ids[0],false);
  assert.deepEqual(switched.slice(0,5).map(c=>[c.pov,c.start,c.end]),events.map(e=>[e.victim,e.tick-640,e.tick+160]));
  assert.deepEqual(switched[2].overrides,clips[0].overrides);
  assert.equal(switched.at(-1),full);
  assert.deepEqual(clips,original);
  const both = victimClips(demo,clips,ids[0],true);
  assert.equal(both.length,8);
  assert.deepEqual(victimClips(demo,both,ids[0],true),both);
  assert.deepEqual(victimClips(demo,both,ids[0],false),switched.slice(0,5));
  for (const pov of [undefined,ids[0],ids[3]])
    assert.throws(()=>clipWindow({...switched[0],pov},demo,ids[0]),/Камера/);
  assert.throws(()=>clipOptions({player:ids[0]},{...switched[0],pov:undefined}),/Камера/);
});

test('One selected victim of a same-tick multi-kill stays selected after changing cameras',()=>{
  const d={players,events:events.slice(0,2).map(e=>({...e,tick:1500}))};
  const clips=planPicks(d,[d.events[1]],'kill','player',opts);
  assert.deepEqual(victimClips(d,clips,ids[0],false).map(c=>c.pov),[ids[2]]);
  assert.equal(victimClips(d,plan(d.events,opts),ids[0],false).length,2);
});

test('A death with no attacker ends the POV, and earlier rounds do not affect it',()=>{
  const [clip]=planPicks(demo,events.slice(0,3),'kill','player',opts);
  const d={...demo,deaths:[{id:ids[0],tick:1000},{id:ids[0],tick:44*64},{id:ids[0],tick:40*64}]};
  assert.equal(clipWindow(clip,d,ids[0]).end,40*64+16);
  d.deaths.push({id:ids[0],tick:32*64});
  assert.throws(()=>clipWindow(clip,d,ids[0]),/погиб/);
});
