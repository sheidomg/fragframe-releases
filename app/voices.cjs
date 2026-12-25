// Голоса игроков прямо из демки: отдельная дорожка, совпадающая с клипом по длине.
// В игре при этом голоса выключены, поэтому в основной дорожке остаётся только звук матча.
const { Worker } = require('node:worker_threads'),
  { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  path = require('node:path'),
  D = require('./demofile.cjs');
const VOICE_DATA = 47,
  OPUS = 2,
  RATE = 48000,
  TICK = 64;
const DELAY = Math.round(0.085 * RATE), // запас на неровную доставку пакетов, как в самой игре
  AHEAD = 3 * TICK;

// Длина пакета Opus в отсчётах 48 кГц (RFC 6716, раздел 3.1)
function samples(p) {
  if (!p.length) return 0;
  const c = p[0] >> 3,
    code = p[0] & 3;
  const frame = c < 12 ? [480, 960, 1920, 2880][c & 3] : c < 16 ? [480, 960][c & 1] : [120, 240, 480, 960][c & 3];
  const n = frame * (code === 0 ? 1 : code < 3 ? 2 : (p[1] || 0) & 63);
  return n > 5760 ? 0 : n;
}
const CRC = new Uint32Array(256).map((_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
function page(data, seq, pos, flags) {
  const lace = [];
  for (let n = data.length; ; n -= 255) {
    lace.push(Math.min(255, n));
    if (n < 255) break;
  }
  const b = Buffer.alloc(27 + lace.length + data.length);
  b.write('OggS', 0, 'latin1');
  b[5] = flags;
  b.writeBigUInt64LE(BigInt(pos), 6);
  b.writeUInt32LE(1, 14);
  b.writeUInt32LE(seq, 18);
  b[26] = lace.length;
  Buffer.from(lace).copy(b, 27);
  data.copy(b, 27 + lace.length);
  let c = 0;
  for (const x of b) c = ((c << 8) ^ CRC[((c >>> 24) ^ x) & 255]) >>> 0;
  b.writeUInt32LE(c, 22);
  return b;
}
function ogg(packets) {
  const head = Buffer.alloc(19);
  head.write('OpusHead', 0, 'latin1');
  head[8] = 1;
  head[9] = 1;
  head.writeUInt32LE(RATE, 12);
  const tags = Buffer.concat([Buffer.from('OpusTags\x09\0\0\0FragFrame', 'latin1'), Buffer.alloc(4)]);
  const out = [page(head, 0, 0, 2), page(tags, 1, 0, 0)];
  let pos = 0;
  packets.forEach((p, i) => out.push(page(p, i + 2, (pos += samples(p)), i === packets.length - 1 ? 4 : 0)));
  return Buffer.concat(out);
}
// Голосовые пакеты демки в пределах клипов
function read(file, clips) {
  const from = Math.min(...clips.map((c) => c.start)) - AHEAD,
    to = Math.max(...clips.map((c) => c.end));
  const out = [];
  let other = 0;
  for (const c of D.commands(file)) {
    if (c.cmd !== D.CMD.packet || c.tick < from) continue;
    if (c.tick > to) break;
    if (!clips.some((x) => c.tick >= x.start - AHEAD && c.tick < x.end)) continue;
    const d = D.field(D.fields(c.body), 3);
    if (!d) continue;
    for (const m of D.messages(d)) {
      if (m.type !== VOICE_DATA) continue;
      const list = D.fields(Buffer.from(m.data)),
        audio = D.field(list, 1),
        id = D.field(list, 4);
      if (!Buffer.isBuffer(audio) || !Buffer.isBuffer(id) || id.length !== 8) continue;
      const a = D.fields(audio),
        data = D.field(a, 2);
      if (!data?.length) continue;
      if (D.field(a, 1) !== OPUS) {
        other++;
        continue;
      }
      // Несколько пакетов в одном сообщении: в поле 8 лежат концы каждого
      const count = D.field(a, 7) || 1,
        ends = D.field(a, 8);
      const cuts = count > 1 && Buffer.isBuffer(ends) && ends.length === count * 4 ? Array.from({ length: count }, (_, i) => ends.readUInt32LE(i * 4)) : [data.length];
      let at = 0;
      for (const end of cuts) {
        if (end > at && end <= data.length) out.push({ tick: c.tick, player: id.readBigUInt64LE().toString(), data: data.subarray(at, end) });
        at = end;
      }
    }
  }
  return { packets: out, other };
}
// Место каждого пакета на дорожке: речь идёт подряд, после паузы — снова по времени демки
function place(packets, start) {
  let head = -Infinity;
  return packets.map((p) => {
    const t = Math.round(((p.tick - start) / TICK) * RATE);
    if (head < t) head = t + DELAY;
    const at = head;
    head += samples(p.data);
    return at;
  });
}
function decode(ffmpeg, packets) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-v', 'error', '-f', 'ogg', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1'], {
    input: ogg(packets),
    maxBuffer: 1 << 30,
    windowsHide: true,
  });
  if (r.error || r.status !== 0) throw Error('Голоса не распаковались: ' + (r.error?.message || String(r.stderr).trim().slice(0, 200)));
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
}
// Тихих игроков поднимаем до обычной громкости речи, как это делает игра. Паузы в расчёт не идут
function loudness(pcm) {
  let sum = 0,
    n = 0;
  for (let i = 0; i + 480 <= pcm.length; i += 480) {
    let e = 0;
    for (let k = i; k < i + 480; k++) e += pcm[k] * pcm[k];
    if (e / 480 > 1e-5) {
      sum += e;
      n += 480;
    }
  }
  return n ? Math.max(0.5, Math.min(5, 0.13 / Math.sqrt(sum / n))) : 1;
}
const soft = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((Math.abs(x) - 0.7) / 0.29)));
function mix(ffmpeg, packets, clip) {
  const total = Math.round(((clip.end - clip.start) / TICK) * RATE),
    out = new Float32Array(total);
  for (const id of new Set(packets.map((p) => p.player))) {
    const own = packets.filter((p) => p.player === id && samples(p.data)),
      at = place(own, clip.start);
    if (!own.length) continue;
    const pcm = decode(ffmpeg, own.map((p) => p.data));
    const gain = loudness(pcm);
    let from = 0;
    own.forEach((p, i) => {
      const n = samples(p.data);
      for (let k = Math.max(0, -at[i]); k < n && at[i] + k < total && from + k < pcm.length; k++) out[at[i] + k] += pcm[from + k] * gain;
      from += n;
    });
  }
  for (let i = 0; i < total; i++) out[i] = soft(out[i]);
  return out;
}
function wav(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + pcm.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  return b;
}
// Без известной команды человек не попадает в запись: лучше пропустить голос, чем выдать противника
const side = (t) => t === 2 || t === 3;
const wanted = (mode, team, own) => mode === 'all' || (side(team) && side(own) && (mode === 'team' ? team === own : mode === 'enemy' && team !== own));

// clips: [{start,end,player,mode}] → [{file,players}] для каждого клипа. Работает в потоке voices-worker.cjs
function build({ demo, clips, ffmpeg, dir, teams }) {
  const { packets, other } = read(demo, clips);
  if (!packets.length && other) return { unsupported: true };
  fs.mkdirSync(dir, { recursive: true });
  return {
    clips: clips.map((c, i) => {
      const at = teams[c.start] || {};
      const own = packets.filter(
        (p) => p.tick >= c.start - AHEAD && p.tick < c.end && ((p.player === c.player && c.mode === 'team') || wanted(c.mode, at[p.player], at[c.player])),
      );
      const file = path.join(dir, 'voices_' + (i + 1) + '.wav');
      fs.writeFileSync(file, wav(mix(ffmpeg, own, c)));
      return { file, players: new Set(own.map((p) => p.player)).size };
    }),
  };
}
function prepare(data, signal) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'voices-worker.cjs'), { workerData: data });
    const stop = () => {
      w.terminate();
      reject(Error('Остановлено пользователем'));
    };
    signal?.addEventListener('abort', stop, { once: true });
    const end = (fn, x) => {
      signal?.removeEventListener('abort', stop);
      fn(x);
      w.terminate();
    };
    w.once('message', (m) => (m.error ? end(reject, Error(m.error)) : end(resolve, m.result)));
    w.once('error', (e) => end(reject, e));
    w.once('exit', () => end(reject, Error('Чтение голосов прервано')));
  });
}
module.exports = { samples, ogg, place, loudness, wav, wanted, build, prepare };
