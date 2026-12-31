'use strict';
const n = (x) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : null);
// The game increments total_rounds_played at round_end. The next round
// actually starts later. Only discard warmup when round one is known.
function matchDeaths(raw, rounds) {
  if (!rounds?.length) return raw;
  const first = rounds[0];
  const out = [];
  for (const e of raw) {
    const tick = n(e.tick);
    if (tick !== null && first.n === 1 && tick < first.start) continue;
    const r = rounds.findLast(x => x.start <= tick);
    if (r && tick > r.end && n(e.total_rounds_played) === r.n)
      out.push({ ...e, total_rounds_played:r.n-1 });
    else out.push(e);
  }
  return out;
}
function normalize(header, raw, info = []) {
  const players = new Map();
  const player = (id, name) => {
    if (!id || String(id) === '0') return null;
    id = String(id);
    if (!players.has(id)) players.set(id, { id, name: name || id, k: 0, d: 0, a: 0 });
    let p = players.get(id);
    if (name) p.name = name;
    return p;
  };
  for (const x of Array.isArray(info) ? info : []) player(x.steamid || x.steam_id, x.name);
  let events = [];
  const deaths = [];
  for (const e of raw || []) {
    const tick = n(e.tick);
    if (tick === null || tick < 0) continue;
    const a = player(e.attacker_steamid, e.attacker_name),
      v = player(e.user_steamid, e.user_name),
      s = player(e.assister_steamid, e.assister_name);
    if (v) {
      v.d++;
      deaths.push({ tick, id: v.id });
    }
    if (!a || !v || a.id === v.id) continue;
    a.k++;
    if (s && s.id !== a.id && s.id !== v.id) s.a++;
    events.push({
      tick,
      round: (n(e.total_rounds_played) ?? 0) + 1,
      attacker: a.id,
      attackerName: a.name,
      victim: v.id,
      victimName: v.name,
      assist: s?.name || '',
      weapon: String(e.weapon || 'unknown'),
      hs: e.headshot === true || e.headshot === 1,
      noscope: e.noscope === true,
      wallbang: (n(e.penetrated) || 0) > 0,
      smoke: e.thrusmoke === true,
      blind: e.attackerblind === true,
      flashAssist: e.assistedflash === true,
      air: e.attackerinair === true,
      aTeam: e.attacker_team_num === 2 ? 'T' : e.attacker_team_num === 3 ? 'CT' : '',
      vTeam: e.user_team_num === 2 ? 'T' : e.user_team_num === 3 ? 'CT' : '',
      x: n(e.attacker_X),
      y: n(e.attacker_Y),
      vx: n(e.user_X),
      vy: n(e.user_Y),
    });
  }
  events.sort((a, b) => a.tick - b.tick);
  return {
    map: header.map_name || header.mapName || 'Unknown',
    players: [...players.values()].sort((a, b) => b.k - a.k),
    events,
    deaths,
    rounds: Math.max(0, ...events.map((x) => x.round)),
    maxTick: Math.max(n(header.playback_ticks) || 0, 0, ...events.map((x) => x.tick)),
    tickRate: 64,
  };
}
function plan(events, opts = {}) {
  const rate = 64,
    pre = Math.max(0, Math.min(30, Number(opts.pre ?? 4))),
    post = Math.max(1, Math.min(30, Number(opts.post ?? 3)));
  const out = [];
  const counts = new Map();
  const group = e => e.round + ':' + e.attacker;
  for (const e of events) if (e.tick >= 128) counts.set(group(e), (counts.get(group(e)) || 0) + 1);
  const previous = new Map();
  for (const e of [...events].sort((a, b) => a.tick - b.tick)) {
    const round = opts.roundList?.find((r) => r.n === e.round && r.start <= e.tick);
    const start = Math.max(128, round?.start || 0, Math.floor(e.tick - pre * rate));
    let end = Math.ceil(e.tick + post * rate);
    if (opts.maxTick > e.tick) end = Math.min(end, opts.maxTick);
    const next = opts.roundList?.find(r => r.start > e.tick);
    if (next) end = Math.min(end, next.start);
    if (start > e.tick || end <= e.tick) continue;
    const key = group(e);
    const last = previous.get(key);
    const series = opts.merge && opts.killSeries !== false;
    const join = last && (series
      ? counts.get(key) >= 3 || e.tick - last.tick <= 6 * rate
      : start <= last.clip.end);
    if (opts.merge && join) {
      const { clip } = last;
      clip.end = Math.max(clip.end, end);
      clip.kills++;
      if (series && opts.trackEvents) clip.continuous = true;
      last.tick = e.tick;
      if (opts.trackEvents) {
        clip.eventTicks.push(e.tick);
        clip.eventWindows.push([start,end]);
      }
    } else {
      const clip = { start, end, round: e.round, kills: 1, ...(opts.trackEvents ? { eventTicks: [e.tick], eventWindows: [[start,end]] } : {}) };
      previous.set(key, { tick: e.tick, clip });
      out.push(clip);
    }
  }
  return out;
}
// One grenade may create several victim clips at exactly the same tick.
function planPicks(d, picks, type, pov, options) {
  const victimView = type==='kill' ? pov==='enemy' : pov==='player';
  const byPlayer = new Map(), out = [];
  const wanted = new Set(picks.map(p => p.tick + ':' + p.victim));
  const names = new Map(d.players.map(p => [p.id, p.name]));
  const opts = { ...options, maxTick:d.maxTick, roundList:d.roundList, trackEvents:true,
    killSeries:type==='kill' && !victimView };
  for (const e of d.events) {
    if (!wanted.delete(e.tick + ':' + e.victim)) continue;
    const id = victimView ? e.victim : e.attacker;
    if (!/^\d{17}$/.test(id) || !names.has(id)) continue;
    if (victimView) {
      const [c] = plan([e],opts);
      if (c) out.push(clipWindow({ ...c, pov:id, povName:names.get(id), victimView:true,
        killer:e.attacker, killerName:names.get(e.attacker) || e.attackerName }, d, id));
    } else {
      if (!byPlayer.has(id)) byPlayer.set(id,[]);
      byPlayer.get(id).push(e);
    }
  }
  for (const [id,events] of byPlayer)
    for (const c of plan(events,opts)) out.push({...c,pov:id,povName:names.get(id)});
  if (!out.length) throw Error('Нет моментов с доступным игроком для POV');
  return out.sort((a,b)=>a.start-b.start);
}
// Only shorten a tail after the last requested event. Allow the death notice
// to appear before the game hands the camera to a different player.
function clipWindow(c, d, player) {
  const who = String(c.pov || player);
  if (!d.players.some((p) => p.id === who)) throw Error('POV отсутствует в демке');
  const ticks = c.eventTicks;
  if (!ticks?.length) return c;
  const events = d.events.filter((e) => e.round === c.round && (e.attacker === who || e.victim === who));
  if (
    !Array.isArray(ticks) ||
    ticks.some((t) => !Number.isSafeInteger(t) || t < c.start || t >= c.end || !events.some((e) => e.tick === t))
  )
    throw Error('Событие за границами фрагмента или выбран другой игрок');
  const last = Math.max(...ticks);
  const death = events.find((e) => e.victim === who && e.tick >= Math.min(...ticks) && e.tick < c.end);
  if (!death) return c;
  if (death.tick < last) throw Error('Выбранный игрок погиб до последнего события. Раздели фрагменты или смени POV.');
  return { ...c, end: Math.min(c.end, death.tick + 16), cutOnDeath: death.tick };
}
// Весь матч игрока: от конца закупки до смерти. Выживший виден до конца раунда и ещё SURVIVED тиков.
const FALL = 128,
  SURVIVED = 192;
function fullRounds(d, player, { lead = 5, rounds = null } = {}) {
  if (!d.players.some((p) => p.id === player)) throw Error('Игрок не найден в демке');
  if (!Number.isFinite(lead) || lead < 0 || lead > 20) throw Error('Секунд до старта: 0–20');
  const list = [...(d.roundList || [])].sort((a, b) => a.freeze - b.freeze),
    out = [];
  list.forEach((r, i) => {
    if (rounds && !rounds.includes(r.n)) return;
    if (![r.start, r.freeze, r.end].every(Number.isSafeInteger) || r.end <= r.freeze) return;
    const next = list[i + 1];
    const limit = Math.min(r.end + SURVIVED, next ? next.start : Infinity, d.maxTick || Infinity);
    const death = (d.deaths || []).find((x) => x.id === player && x.tick >= r.freeze && x.tick < limit);
    const start = Math.max(128, r.start, r.freeze - Math.round(lead * 64)),
      end = death ? Math.min(death.tick + FALL, next ? next.start : Infinity, d.maxTick || Infinity) : limit;
    if (end - start < 64) return;
    out.push({
      start,
      end,
      round: r.n,
      kills: d.events.filter((e) => e.attacker === player && e.tick >= start && e.tick < end).length,
      pov: player,
      povName: d.players.find((p) => p.id === player).name,
      full: true,
      stream: true,
      survived: !death,
    });
  });
  return out;
}
module.exports = { normalize, plan, planPicks, clipWindow, fullRounds, matchDeaths };
