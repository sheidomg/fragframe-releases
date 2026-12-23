'use strict';
// Анализ демки поверх demoparser2: раунды, гранаты (бросок → разрыв → конец), пострадавшие от гранат,
// флаги убийств и данные 2D-повтора. Чистые функции — тестируются без парсера.
const n=x=>Number.isFinite(Number(x))&&x!==null&&x!==''?Number(x):null;
const id=x=>x&&String(x)!=='0'?String(x):null;
const GRENADES={smokegrenade:'smoke',flashbang:'flash',hegrenade:'he',molotov:'molotov',incgrenade:'molotov',decoy:'decoy'};
const DETONATE={smokegrenade_detonate:'smoke',flashbang_detonate:'flash',hegrenade_detonate:'he',inferno_startburn:'molotov',decoy_started:'decoy'};
const EXPIRE={smokegrenade_expired:'smoke',inferno_expire:'molotov'};
const TEAM={2:'T',3:'CT'};

// Раунды: [начало (round_start), конец фризтайма, конец раунда]. Номер = total_rounds_played+1 на момент события.
function rounds(ev,maxTick){
  const starts=ev.filter(e=>e.event_name==='round_start').map(e=>n(e.tick)).filter(t=>t!==null).sort((a,b)=>a-b);
  const freeze=ev.filter(e=>e.event_name==='round_freeze_end').map(e=>({tick:n(e.tick),r:(n(e.total_rounds_played)??0)+1}));
  const ends=ev.filter(e=>e.event_name==='round_end').map(e=>({tick:n(e.tick),r:n(e.total_rounds_played)??0,winner:String(e.winner||''),reason:String(e.reason||'')}));
  const out=[];
  for(const f of freeze){if(f.tick===null)continue;
    const end=ends.find(e=>e.tick>f.tick);
    const start=[...starts].reverse().find(t=>t<=f.tick)??Math.max(0,f.tick-1280);
    const prev=out.at(-1);if(prev&&prev.n===f.r){// повторный фризтайм: тех. пауза или рестарт после разминки и ножевого
      if(prev.end<f.tick){prev.start=start;prev.end=end?end.tick:maxTick;prev.winner=end?.winner||'';prev.reason=end?.reason||'';}
      prev.freeze=f.tick;continue;}
    out.push({n:f.r,start,freeze:f.tick,end:end?end.tick:maxTick,winner:end?.winner||'',reason:end?.reason||''});}
  return out;
}
const roundOf=(list,tick)=>{let r=null;for(const x of list)if(tick>=x.start)r=x;return r;};

// Гранаты: связываем бросок (grenade_thrown) с ближайшим следующим разрывом того же игрока и типа.
function utility(ev,hurt,roundList){
  const throws=ev.filter(e=>e.event_name==='grenade_thrown'&&GRENADES[e.weapon]).map(e=>({type:GRENADES[e.weapon],player:id(e.user_steamid),name:String(e.user_name||''),team:TEAM[e.user_team_num]||'',throwTick:n(e.tick),tx:n(e.user_X),ty:n(e.user_Y),used:false}));
  const out=[];
  for(const e of ev){const type=DETONATE[e.event_name];if(!type)continue;
    const tick=n(e.tick),player=id(e.user_steamid);if(tick===null)continue;
    const th=throws.filter(t=>!t.used&&t.type===type&&t.player===player&&t.throwTick<=tick&&tick-t.throwTick<64*15).at(-1);
    if(th)th.used=true;
    const r=roundOf(roundList,tick);
    out.push({type,player,name:String(e.user_name||th?.name||''),team:th?.team||'',entity:n(e.entityid),round:r?r.n:null,
      throwTick:th?.throwTick??tick,tx:th?.tx??n(e.x),ty:th?.ty??n(e.y),tick,x:n(e.x),y:n(e.y),
      end:type==='smoke'?tick+64*18:type==='molotov'?tick+64*7:type==='decoy'?tick+64*15:tick+32,victims:[]});}
  // Номера сущностей переиспользуются: берём ПОСЛЕДНИЙ разрыв с тем же entity до события и не дальше 30 с.
  for(const e of ev){const type=EXPIRE[e.event_name];if(!type)continue;const t=n(e.tick),eid=n(e.entityid);
    const u=out.filter(g=>g.type===type&&g.entity!==null&&g.entity===eid&&g.tick<=t&&t-g.tick<64*30&&!g.expired).at(-1);if(u){u.end=t;u.expired=true;}}
  for(const u of out)delete u.expired;
  // Урон: HE — в пределах 4 тиков от разрыва, молотов — за время горения.
  for(const h of hurt){const w=h.weapon==='hegrenade'?'he':h.weapon==='inferno'?'molotov':null;if(!w)continue;
    const t=n(h.tick),a=id(h.attacker_steamid);
    const g=out.find(u=>u.type===w&&u.player===a&&(w==='he'?Math.abs(t-u.tick)<=4:t>=u.tick&&t<=u.end+8));if(!g)continue;
    const v=id(h.user_steamid);let x=g.victims.find(q=>q.id===v);if(!x)g.victims.push(x={id:v,name:String(h.user_name||''),team:TEAM[h.user_team_num]||'',dmg:0});
    x.dmg=Math.min(100,x.dmg+(n(h.dmg_health)||0));}
  return out.sort((a,b)=>a.tick-b.tick);
}

// Ослеплённые: flash_duration игрока выросла между тиком до вспышки и через 2 тика после.
function flashVictims(flashes,before,after){
  const key=r=>r.tick+':'+r.steamid,b=new Map(before.map(r=>[key(r),r]));
  for(const f of flashes){
    for(const r of after.filter(x=>x.tick===f.tick+2)){const p=b.get((f.tick-1)+':'+r.steamid);
      const d=n(r.flash_duration)||0,d0=n(p?.flash_duration)||0;
      if(d>0.3&&d>d0+0.3&&String(r.steamid)!==f.player)f.victims.push({id:String(r.steamid),name:String(r.name||''),team:TEAM[r.team_num]||'',flash:Math.round(d*10)/10});}}
}

// Данные повтора: ряды parseTicks → компактные массивы на игрока (шаг step тиков).
const REPLAY_PROPS=['X','Y','yaw','health','team_num','is_alive','active_weapon_name','flash_duration','armor_value','has_helmet'];
function replayFrames(rows,start,end,step){
  const count=Math.floor((end-start)/step)+1,players=new Map(),weapons=[],wi=new Map();
  const weapon=w=>{w=String(w||'');if(!wi.has(w)){wi.set(w,weapons.length);weapons.push(w);}return wi.get(w);};
  for(const r of rows){const i=Math.round((r.tick-start)/step);if(i<0||i>=count||(r.tick-start)%step)continue;
    const sid=String(r.steamid||'');if(!/^\d{17}$/.test(sid))continue;
    let p=players.get(sid);if(!p){p={id:sid,name:String(r.name||sid),team:'',pos:new Array(count*2).fill(null),yaw:new Array(count).fill(0),hp:new Array(count).fill(0),flash:new Array(count).fill(0),weapon:new Array(count).fill(-1)};players.set(sid,p);}
    if(TEAM[r.team_num])p.team=TEAM[r.team_num];
    const alive=r.is_alive===true&&(n(r.health)||0)>0;
    p.pos[i*2]=alive?Math.round(n(r.X)):null;p.pos[i*2+1]=alive?Math.round(n(r.Y)):null;
    p.yaw[i]=Math.round(n(r.yaw)||0);p.hp[i]=alive?n(r.health)||0:0;p.flash[i]=Math.round((n(r.flash_duration)||0)*10)/10;p.weapon[i]=weapon(r.active_weapon_name);}
  return {start,end,step,count,weapons,players:[...players.values()].filter(p=>p.team)};
}
module.exports={GRENADES,TEAM,rounds,roundOf,utility,flashVictims,replayFrames,REPLAY_PROPS};
