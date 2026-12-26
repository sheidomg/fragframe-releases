'use strict';
// Post-process local HLAE layers. No game files or third-party materials are installed.
const fs = require('node:fs/promises'),
  path = require('node:path');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const groups = ['Weapon', 'Knife', 'Gloves', 'Pistol'];
const defaults = {};
for (const [i, g] of groups.entries()) {
  defaults['mat' + g] = 'original';
  defaults['mat' + g + 'Color'] = ['#00e7ff', '#f048aa', '#9075ff','#38afff'][i];
  defaults['mat' + g + 'Glow'] = 4 / 6;
}
// Three stops per finish in BGR order. The user's tint modulates the highlights.
const finishes = {
  fire:[[5,9,57],[4,58,250],[58,230,255]],
  blood:[[10,3,27],[21,12,151],[70,50,253]],
  toxic:[[28,29,5],[42,178,54],[41,253,212]],
  galaxy:[[53,9,21],[172,37,96],[255,197,72]],
  gold:[[6,32,90],[32,164,218],[203,249,255]],
  diamond:[[97,48,31],[220,161,87],[255,253,227]],
  sakura:[[78,19,82],[164,100,226],[242,226,255]],
  void:[[17,5,8],[66,18,42],[240,72,172]],
};
const styles = ['original','neon','shift','metal','plasma',...Object.keys(finishes)];
const pistols = ['cz75a','deagle','elite','fiveseven','glock18','hkp2000','p250','revolver','tec9','usp_silencer'];
function texture(mode,x,y,t,l,wave,plasma,light){
  switch(mode){
    case 'fire': return .48+.34*Math.sin(29*y+plasma*3+9*t)+.18*plasma;
    case 'blood': return .15+.75*Math.abs(Math.cos(wave*.27+plasma*.6))**4;
    case 'toxic': return .18+.8*(1-Math.abs(plasma))**2;
    case 'galaxy': return .37+.23*Math.cos(wave)+.21*plasma+.5*light;
    case 'gold': return .1+l+.47*light;
    case 'diamond': return .13+.62*Math.abs(Math.cos(Math.floor(y*53)*4+Math.floor(x*55+y*19)+l*3))+.35*light;
    case 'sakura': return .46+.29*Math.sin(wave*.62)+.24*Math.max(0,plasma)**3;
    case 'void': return .1+.9*Math.abs(Math.cos(wave*.66+plasma))**25;
  }
}
function validate(o) {
  for (const g of groups) {
    const k = 'mat' + g;
    if (k in o && !styles.includes(o[k])) throw Error('Неизвестный материал ' + g);
    if (k + 'Color' in o && !/^#[a-f0-9]{6}$/i.test(o[k + 'Color'])) throw Error('Цвет материала: #RRGGBB');
    const v = o[k + 'Glow'];
    if (v !== undefined && (!Number.isFinite(v) || v < 0 || v > 2)) throw Error('Свечение: от 0 до 2');
  }
}
const enabled = (o) => groups.some((g) => o['mat' + g] && o['mat' + g] !== 'original');
function layers(o) {
  if (!enabled(o)) return [];
  const out = ['ffviewmodel', 'ffhand'];
  const active = m => m && m!=='original';
  if (active(o.matWeapon)||active(o.matKnife)) out.push('ffknife');
  if (active(o.matWeapon)||active(o.matPistol)) out.push('ffpistol');
  if (o.hudMode !== 'none') out.push('ffblack', 'ffwhite');
  return out;
}
function estimate(o, c) {
  const [w, h] = o.resolution.split('x').map(Number);
  const bytes =
    3 + layers(o).reduce((n, k) => n + (['ffblack', 'ffwhite'].includes(k) ? 3 : 4), 0) + (o.recordDepth ? 4 : 0);
  return w * h * bytes * (Math.ceil(((c.end - c.start) * o.fps) / 64) + 3) * 1.05;
}
function commands(o) {
  const out = [];
  for (const layer of layers(o)) {
    if (layer === 'ffviewmodel' && o.recordViewmodel) continue;
    const type = layer === 'ffblack' ? 'hudBlack' : layer === 'ffwhite' ? 'hudWhite' : 'viewModelMatte';
    out.push('mirv_streams add ' + type + ' ' + layer);
    if (layer === 'ffhand')
      out.push('mirv_streams edit ffhand actionFilter addEx "modelName=\\*weapons/models/\\*" "action=noDraw"');
    if (layer === 'ffpistol')
      for (const name of pistols)
        out.push('mirv_streams edit ffpistol actionFilter addEx "modelName=\\*weapons/models/'+name+'/\\*" "action=noDraw"');
    if (layer === 'ffknife')
      out.push('mirv_streams edit ffknife actionFilter addEx "modelName=\\*weapons/models/knife/\\*" "action=noDraw"');
  }
  return out;
}
function tga(buf, w, h, channels) {
  if (
    buf[1] ||
    buf[2] !== 2 ||
    buf.readUInt16LE(12) !== w ||
    buf.readUInt16LE(14) !== h ||
    buf[16] !== channels * 8 ||
    (buf[17] & 0x30) !== 32 ||
    buf.length < 18 + buf[0] + w * h * channels
  )
    throw Error('Неверный формат или размер слоя HLAE');
  return buf.subarray(18 + buf[0]);
}
function material(o, g) {
  const k = 'mat' + g,
    mode = o[k];
  if (!mode || mode === 'original') return null;
  const color = (o[k + 'Color'] ?? defaults[k + 'Color'])
    .slice(1)
    .match(/../g)
    .reverse()
    .map((v) => parseInt(v, 16));
  return { mode, color, glow: o[k + 'Glow'] ?? defaults[k + 'Glow'] };
}
// Compare full and exclusion passes to keep occluded surfaces out of the picture.
function same(a, b, p) {
  return (
    Math.abs(a[p + 3] - b[p + 3]) <= 3 &&
    Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]) <= 12
  );
}
function paint(frame, mattes, o, time) {
  const [w, h] = o.resolution.split('x').map(Number),
    pixels = tga(frame, w, h, 3);
  const image = Object.fromEntries(
    layers(o).map((name, i) => {
      const b = mattes[i],
        channels = b[16] / 8;
      if (![3, 4].includes(channels)) throw Error('Формат маски HUD');
      return [name, tga(b, w, h, name === 'ffblack' || name === 'ffwhite' ? channels : 4)];
    }),
  );
  const { ffviewmodel: full, ffhand: hand, ffknife: noKnife, ffpistol:noPistol, ffblack: black, ffwhite: white } = image;
  const stride = black ? mattes.at(-1)[16] / 8 : 0;
  const palette = groups.map((g) => material(o, g));
  const size = Math.ceil(w / 4),
    rows = Math.ceil(h / 4);
  const aura = palette.some((m) => m?.mode === 'neon' && m.glow) ? new Float32Array(size * rows * 3) : null;
  const count = groups.map(()=>0);
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const coverage = full[p + 3] / 255;
    let a = coverage;
    if (a && black) {
      const k = i * stride;
      a *= Math.max(0, (white[k] - black[k] + white[k + 1] - black[k + 1] + white[k + 2] - black[k + 2]) / 765);
    }
    if (a < 0.03) continue;
    const group = same(full, hand, p) ? 2 : noKnife && !same(full, noKnife, p) ? 1 : noPistol && !same(full,noPistol,p) ? 3 : 0;
    const m = palette[group];
    if (!m) continue;
    count[group]++;
    const x = (i % w) / h,
      y = Math.floor(i / w) / h;
    const l = Math.min(1, (full[p] * 0.114 + full[p + 1] * 0.587 + full[p + 2] * 0.299) / (255 * coverage));
    const wave = 11 * x + 7 * y + time * 2.7 + 4 * l;
    const light = Math.pow(Math.max(0, Math.sin(15 * y - 5 * x + 9 * l)), 8);
    const plasma = Math.sin(30 * x + 6 * Math.cos(17 * y - time * 2) + time * 3 + 9 * l);
    const stops = finishes[m.mode];
    const phase = stops ? Math.max(0,Math.min(1,texture(m.mode,x,y,time,l,wave,plasma,light)))*2 : 0;
    for (let c = 0; c < 3; c++) {
      const v = m.color[c],
        glow = m.glow;
      let value;
      if (stops) {
        const k=phase>=1?1:0;
        const tint=stops[k][c]+(stops[k+1][c]-stops[k][c])*(phase-k);
        value=tint*(.38+.96*l+.36*glow)*(.88+.12*v/255)+light*(24+glow*33);
      } else if (m.mode === 'metal') value = v * (0.14 + l * 1.6) + 210 * light + glow * 45 * l;
      else if (m.mode === 'shift') value = (v * 0.5 + 125 * (1 + Math.cos(wave + c * 2.094))) * (0.4 + l + glow * 0.42);
      else if (m.mode === 'plasma')
        value = v * (0.09 + 0.55 * l + (0.35 + glow) * Math.pow(0.5 + 0.5 * plasma, 3)) + light * 36;
      else value = v * (0.26 + 1.35 * l + glow * 0.68) + 90 * l * l;
      if (aura && m.mode === 'neon') {
        const k = (Math.floor(i / w / 4) * size + Math.floor((i % w) / 4)) * 3 + c;
        aura[k] += (a * v * m.glow) / 16;
      }
      const j = 3 * i + c;
      pixels[j] = Math.max(0, Math.min(255, Math.round(pixels[j] * (1 - a * 0.86) + value * a * 0.86)));
    }
  }
  if (aura) halo(pixels, aura, w, h, size, rows, black, white, stride);
  return count;
}
// Two separable blur passes on a quarter-size emission map, sampled bilinearly.
function halo(pixels, light, w, h, width, height, black, white, stride) {
  const temp = new Float32Array(light.length),
    radius = Math.max(2, Math.round(h / 220));
  function blur(src, dst, lines, length, step, pitch) {
    for (let n = 0; n < lines; n++)
      for (let c = 0; c < 3; c++) {
        let total = 0;
        const base = n * pitch + c;
        for (let x = -radius; x < length; x++) {
          if (x + radius < length) total += src[base + (x + radius) * step];
          if (x > radius) total -= src[base + (x - radius - 1) * step];
          if (x >= 0) dst[base + x * step] = total / (2 * radius + 1);
        }
      }
  }
  for (let n = 0; n < 2; n++) {
    blur(light, temp, height, width, 3, width * 3);
    blur(temp, light, width, height, width * 3, 3);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = 3 * ((y >> 2) * width + (x >> 2));
      const dx = x >> 2 < width - 1 ? 3 : 0,
        dy = y >> 2 < height - 1 ? 3 * width : 0;
      const u = (x % 4) / 4,
        v = (y % 4) / 4;
      const a = black ? Math.max(0, white[i * stride] - black[i * stride]) / 255 : 1;
      for (let c = 0; c < 3; c++) {
        const p = k + c,
          j = 3 * i + c;
        const e =
          (1 - v) * ((1 - u) * light[p] + u * light[p + dx]) + v * ((1 - u) * light[p + dy] + u * light[p + dy + dx]);
        pixels[j] = Math.min(255, Math.round(pixels[j] + a * 0.48 * e));
      }
    }
}
async function encode(o, frames, args, signal, log) {
  const selected = layers(o),
    totals = groups.map(()=>0);
  async function* generate() {
    for (const [i, f] of frames.entries()) {
      signal?.throwIfAborted();
      const names = selected.map((d) => path.join(path.dirname(f), d, path.basename(f)));
      const [frame, ...mattes] = await Promise.all([f, ...names].map((p) => fs.readFile(p)));
      paint(frame, mattes, o, i / o.fps).forEach((v, k) => (totals[k] += v));
      const [w, h] = o.resolution.split('x').map(Number);
      yield tga(frame, w, h, 3).subarray(0, w * h * 3);
    }
  }
  const ff = spawn(o.ffmpeg, args, { windowsHide: true, signal, stdio: ['pipe', 'ignore', 'pipe'] });
  require('./export.cjs').calm(ff.pid);
  let error = '';
  ff.stderr.on('data', (b) => (error = (error + b).slice(-4096)));
  const exit = new Promise((resolve, reject) => {
    ff.once('error', reject);
    ff.once('close', (code) => (code === 0 ? resolve() : reject(Error(error || 'FFmpeg ' + code))));
  });
  const result = await Promise.allSettled([pipeline(generate(), ff.stdin, { signal }), exit]);
  for (const r of result) if (r.status === 'rejected') throw r.reason;
  log('Материалы · пиксели за клип: ' + groups.map((g, k) => g + ' ' + totals[k]).join(', '), 'materials.rendered');
}
module.exports = { estimate, defaults, validate, enabled, layers, commands, encode, paint };
