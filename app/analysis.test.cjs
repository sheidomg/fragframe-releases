'use strict';
const test=require('node:test'),assert=require('node:assert');const an=require('./analysis.cjs');
const A='76561198000000001',B='76561198000000002';
const ev=[{event_name:'round_start',tick:100},{event_name:'round_freeze_end',tick:500,total_rounds_played:0},{event_name:'round_end',tick:3000,total_rounds_played:1,winner:'CT',reason:'t_killed'},
  {event_name:'round_start',tick:3200},{event_name:'round_freeze_end',tick:3600,total_rounds_played:1},
  {event_name:'grenade_thrown',tick:900,weapon:'hegrenade',user_steamid:A,user_name:'a',user_team_num:2,user_X:0,user_Y:0},
  {event_name:'hegrenade_detonate',tick:1000,user_steamid:A,user_name:'a',x:100,y:50,entityid:7},
  {event_name:'grenade_thrown',tick:1100,weapon:'smokegrenade',user_steamid:B,user_name:'b',user_team_num:3,user_X:5,user_Y:5},
  {event_name:'smokegrenade_detonate',tick:1200,user_steamid:B,user_name:'b',x:1,y:2,entityid:9},
  {event_name:'smokegrenade_expired',tick:2300,entityid:9},
  {event_name:'grenade_thrown',tick:3700,weapon:'smokegrenade',user_steamid:B,user_name:'b',user_team_num:3,user_X:5,user_Y:5},{event_name:'smokegrenade_detonate',tick:3800,user_steamid:B,x:1,y:2,entityid:9},{event_name:'smokegrenade_expired',tick:4900,entityid:9},
  {event_name:'grenade_thrown',tick:1300,weapon:'flashbang',user_steamid:A,user_name:'a',user_team_num:2,user_X:0,user_Y:0},
  {event_name:'flashbang_detonate',tick:1350,user_steamid:A,user_name:'a',x:3,y:3,entityid:11}];
test('rounds from freeze/end events',()=>{
  const r=an.rounds(ev,9000);assert.deepStrictEqual(r.map(x=>[x.n,x.start,x.freeze,x.end,x.winner]),[[1,100,500,3000,'CT'],[2,3200,3600,9000,'']]);
  assert.strictEqual(an.roundOf(r,3300).n,2);});
test('utility links throw, detonation, expiry, damage and flash',()=>{
  const r=an.rounds(ev,9000);
  const u=an.utility(ev,[{weapon:'hegrenade',tick:1001,attacker_steamid:A,user_steamid:B,user_name:'b',user_team_num:3,dmg_health:40},{weapon:'ak47',tick:1001,attacker_steamid:A,user_steamid:B,dmg_health:99}],r);
  const he=u.find(x=>x.type==='he'),sm=u.find(x=>x.type==='smoke'),fl=u.find(x=>x.type==='flash');
  assert.strictEqual(he.throwTick,900);assert.deepStrictEqual(he.victims,[{id:B,name:'b',team:'CT',dmg:40}]);
  assert.strictEqual(sm.end,2300);assert.strictEqual(u.filter(x=>x.type==='smoke')[1].end,4900);assert.strictEqual(sm.round,1);
  an.flashVictims([fl],[{tick:1349,steamid:B,flash_duration:0},{tick:1349,steamid:A,flash_duration:0}],[{tick:1352,steamid:B,name:'b',team_num:3,flash_duration:2.4},{tick:1352,steamid:A,name:'a',team_num:2,flash_duration:3}]);
  assert.deepStrictEqual(fl.victims,[{id:B,name:'b',team:'CT',flash:2.4}]);});
test('replay frames: dead players have no position',()=>{
  const rows=[{tick:0,steamid:A,name:'a',team_num:2,X:10.4,Y:20,yaw:90,health:100,is_alive:true,active_weapon_name:'AK-47',flash_duration:0},
    {tick:4,steamid:A,name:'a',team_num:2,X:0,Y:0,yaw:90,health:0,is_alive:false,active_weapon_name:'',flash_duration:0},{tick:4,steamid:'0',X:1}];
  const f=an.replayFrames(rows,0,8,4);assert.strictEqual(f.count,3);const p=f.players[0];
  assert.deepStrictEqual(p.pos.slice(0,4),[10,20,null,null]);assert.strictEqual(f.weapons[p.weapon[0]],'AK-47');assert.strictEqual(f.players.length,1);});
