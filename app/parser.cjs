'use strict';
// Поток импорта демки: убийства (model.normalize) + раунды, гранаты и ослеплённые (analysis.cjs).
const {parentPort,workerData}=require('node:worker_threads');const fs=require('node:fs');const path=require('node:path');const {normalize}=require('./model.cjs');const an=require('./analysis.cjs');
try{const base=path.join(__dirname,'vendor','parser');const native=fs.readdirSync(base).find(x=>x.endsWith('.node'));if(!native)throw Error('Модуль анализа не установлен');const p=require(path.join(base,native));const file=workerData;const header=p.parseHeader(file);const old=require('./olddemo.cjs');let protocol=0;try{protocol=old.protocol(file);}catch{}let events;try{events=p.parseEvent(file,'player_death',['X','Y','team_num'],['total_rounds_played']);}catch(e){events=p.parseEvent(file,'player_death',[],['total_rounds_played']);}let info=[];try{info=p.parsePlayerInfo(file)}catch{};let result=normalize(header,events,info);result.path=file;if(protocol){result.gameVersion=old.label(protocol);result.oldKind=old.kind(protocol);}result.name=path.basename(file);result.size=fs.statSync(file).size;if(!result.players.length)throw Error('Не удалось получить игроков из этой демки');
  // Расширенный анализ не должен ломать импорт: при ошибке остаются только убийства.
  try{const ev=p.parseEvents(file,['round_start','round_freeze_end','round_end','grenade_thrown','smokegrenade_detonate','smokegrenade_expired','flashbang_detonate','hegrenade_detonate','inferno_startburn','inferno_expire','decoy_started','bomb_planted','bomb_defused','bomb_exploded'],['X','Y','team_num'],['total_rounds_played']);
    const hurt=p.parseEvent(file,'player_hurt',['team_num'],[]).filter(h=>h.weapon==='hegrenade'||h.weapon==='inferno');
    result.roundList=an.rounds(ev,result.maxTick);
    if (result.roundList.length) {
      events=require('./model.cjs').matchDeaths(events,result.roundList);
      Object.assign(result,normalize(header,events,info));
    }
    result.utility=an.utility(ev,hurt,result.roundList);
    const fl=result.utility.filter(u=>u.type==='flash');
    if(fl.length){const before=p.parseTicks(file,['flash_duration','team_num'],fl.map(f=>f.tick-1)),after=p.parseTicks(file,['flash_duration','team_num'],fl.map(f=>f.tick+2));an.flashVictims(fl,before,after);}
    result.bomb=ev.filter(e=>/^bomb_/.test(e.event_name)).map(e=>({type:e.event_name.slice(5),tick:Number(e.tick),player:String(e.user_steamid||''),name:String(e.user_name||'')}));
    for(const pl of result.players){const k=events.find(e=>String(e.attacker_steamid)===pl.id&&an.TEAM[e.attacker_team_num])||events.find(e=>String(e.user_steamid)===pl.id&&an.TEAM[e.user_team_num]);if(k)pl.team=an.TEAM[String(k.attacker_steamid)===pl.id?k.attacker_team_num:k.user_team_num];}
  }catch(e){result.analysisError=String(e.message||e);}
  parentPort.postMessage({result});}catch(e){parentPort.postMessage({error:String(e.message||e)});}
