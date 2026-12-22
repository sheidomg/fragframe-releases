'use strict';
// CS2 для записи запускается с чистой папкой настроек и сама подбирает графику под FPS в игре.
// Для ролика FPS не важен: берём файл видеонастроек пользователя (в нём модель видеокарты) и поднимаем качество.
const fs = require('node:fs'),
  path = require('node:path');
const QUALITY = {
  shaderquality: 1,
  r_texturefilteringquality: 5,
  msaa_samples: 8,
  r_csgo_cmaa_enable: 0,
  // 3 не помещается в атлас теней CS2: часть теней пропадает (failed to allocate shadow)
  videocfg_shadow_quality: 2,
  videocfg_dynamic_shadows: 1,
  videocfg_texture_detail: 2,
  videocfg_particle_detail: 3,
  videocfg_ao_detail: 3,
  videocfg_hdr_detail: -1,
  videocfg_fsr_detail: 0,
};
function find(root) {
  const base = path.join(root, 'userdata');
  let best = null;
  try {
    for (const id of fs.readdirSync(base)) {
      const file = path.join(base, id, '730', 'local', 'cfg', 'cs2_video.txt');
      try {
        const time = fs.statSync(file).mtimeMs;
        if (!best || time > best.time) best = { file, time };
      } catch {}
    }
  } catch {}
  return best?.file || '';
}
function build(text, width, height) {
  const values = {
    ...QUALITY,
    // На 4K восьмикратное сглаживание не помещается в память обычных видеокарт
    ...(width * height > 3000000 ? { msaa_samples: 4 } : {}),
    defaultres: width,
    defaultresheight: height,
    fullscreen: 0,
    nowindowborder: 0,
    mat_vsync: 0,
    r_low_latency: 0,
  };
  let out = String(text).replace(/("Autoconfig"\s+)"[^"]*"/i, '$1"0"');
  for (const [k, v] of Object.entries(values))
    out = out.replace(new RegExp('("setting\\.' + k + '"\\s+)"[^"]*"', 'i'), '$1"' + v + '"');
  return out;
}
// Возвращает false, если своего файла нет: тогда CS2 подберёт настройки сама, как раньше.
function prepare(usrDir, resolution, root = require('./steam.cjs').root()) {
  const cfg = path.join(usrDir, 'cfg');
  fs.mkdirSync(cfg, { recursive: true });
  const source = root && find(root);
  if (!source) return false;
  const [w, h] = resolution.split('x').map(Number);
  fs.writeFileSync(path.join(cfg, 'cs2_video.txt'), build(fs.readFileSync(source, 'utf8'), w, h));
  return true;
}
module.exports = { QUALITY, find, build, prepare };
