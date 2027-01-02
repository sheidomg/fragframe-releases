'use strict';
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const net = require('node:net');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const {
  validateCapture,
  captureCommands,
  visualCommands,
  povCommands,
  keys,
  pickFragment,
  hudModeOf,
} = require('./capture.cjs');
const stream = require('./stream.cjs');
const { outputSize } = require('./quality.js');
function resize(j) {
  const size=outputSize(j);
  return size===j.resolution ? '' : 'scale='+size.replace('x',':')+':flags=lanczos,setsar=1';
}
const materials = require('./materials.cjs'),
  scene = require('./scene.cjs');
const snow = require('./snow.cjs');
const voices = require('./voices.cjs'),
  workshop = require('./workshop.cjs'),
  olddemo = require('./olddemo.cjs');
const overlay = require('./overlay.cjs');
const reshade = require('./reshade.cjs');
const pov = require('./pov.cjs');
const demotools = require('./demotools.cjs');
const { mandatoryCommands, planClip, schedule } = require('./timeline.cjs');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const quote = (s) => {
  if (typeof s !== 'string' || !s || /[";\r\n\0]/.test(s)) throw Error('Недопустимый путь');
  return '"' + s.replace(/\\/g, '/') + '"';
};

const wantsPov = (o) => o.povHud && hudModeOf(o) === 'demo';
function clipOptions(j, c) {
  if (c.victimView && (!/^\d{17}$/.test(c.pov) || c.pov === c.killer))
    throw Error('Камера жертвы не совпадает с событием. Создай фрагмент заново.');
  const x = { ...j, player: c.pov || j.player };
  Object.assign(x, pickFragment(c.overrides));
  // With the full POV HUD CS2 already draws the killer, weapon and avatar.
  if(c.victimView && !wantsPov(x) && x.povDeathFeedback!==false && hudModeOf(x)!=='none' && Number.isSafeInteger(c.eventTicks?.[0])) {
    x.killerCard={name:x.playerNames?.[c.killer]||c.killerName,death:(c.eventTicks[0]-c.start)/64,
      tail:(c.end-c.eventTicks[0])/64};
  }
  if (c.stream === true || (c.continuous && c.end - c.start >= 20 * 64)) x.stream = true;
  validateCapture(x);
  return x;
}
function validate(j) {
  for (const [p, b] of [
    [j.game, 'cs2.exe'],
    [j.hlae, 'hlae.exe'],
    [j.ffmpeg, 'ffmpeg.exe'],
  ])
    if (!p || path.basename(p).toLowerCase() !== b || !fs.existsSync(p)) throw Error('Укажи ' + b + ' в настройках');
  if (!fs.existsSync(j.demo) || path.extname(j.demo).toLowerCase() !== '.dem') throw Error('Демка не найдена');
  if (!fs.existsSync(path.join(path.dirname(j.hlae), 'x64', 'AfxHookSource2.dll')))
    throw Error('В HLAE отсутствует AfxHookSource2.dll');
  if (!fs.existsSync(path.join(path.dirname(j.ffmpeg), 'ffprobe.exe')))
    throw Error('Нужен ffprobe.exe рядом с ffmpeg.exe');
  if (!j.output) throw Error('Выбери папку сохранения');
  quote(j.demo);
  quote(j.output);
  if (!/^\d{17}$/.test(j.player) || BigInt(j.player) < 76561197960265728n || BigInt(j.player) > 76561202255233023n)
    throw Error('SteamID игрока недоступен');
  validateCapture(j);
  overlay.validateOverlay(j);
  if (!Number.isInteger(j.crf) || j.crf < 0 || j.crf > 35 || !['cpu', 'nvenc'].includes(j.encoder))
    throw Error('Недопустимый кодировщик или качество');
  if (
    !Array.isArray(j.clips) ||
    !j.clips.length ||
    j.clips.some(
      (c) =>
        !Number.isSafeInteger(c.start) ||
        !Number.isSafeInteger(c.end) ||
        c.start < 128 ||
        c.end <= c.start ||
        c.end - c.start > 64000 ||
        (c.stream !== undefined && typeof c.stream !== 'boolean') ||
        (c.pov !== undefined && !/^\d{17}$/.test(String(c.pov))),
    )
  )
    throw Error('Некорректные фрагменты');
  for (const c of j.clips) clipOptions(j, c);
}
const delivery_ = require('./export.cjs');
const leftovers = require('./leftovers.cjs');
function exec(file, args, signal) {
  return new Promise((resolve, reject) => {
    const p = cp.execFile(file, args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024, signal }, (e, out, err) =>
      e ? reject(Error(err || e.message)) : resolve(out),
    );
    if (/ffmpeg\.exe$/i.test(file)) calm(p.pid);
  });
}
// Сжатие идёт с пониженным приоритетом: игра и компьютер остаются отзывчивыми
const calm = delivery_.calm;
const gameRunning = async (signal) =>
  /cs2\.exe/i.test(await exec('tasklist.exe', ['/FI', 'IMAGENAME eq cs2.exe', '/NH'], signal));
// Игру человека не закрываем: ждём, пока он закроет её сам, и продолжаем без повторного нажатия.
async function waitGameClosed({ signal, wait, report, log, running = gameRunning, limit = 600000 }) {
  if (!(await running(signal))) return;
  report({ phase: 'Закрой CS2, запись начнётся сама' });
  log('CS2 открыта. Закрой её, запись начнётся сама', 'game.wait');
  for (let t = 0; t < limit; t += 2000) {
    await wait(2000);
    if (await running(signal)) continue;
    await wait(3000);
    report({ phase: '' });
    return;
  }
  throw Error('Закрой CS2 перед записью');
}
// Проверяем видеокарту на том же размере и частоте: сначала лучшие настройки, потом простые, и только затем процессор.
async function pickEncoder(j, log, signal, run = exec) {
  if (j.encoder !== 'nvenc') return;
  let first;
  for (const plainNvenc of [false, true]) {
    try {
      await run(j.ffmpeg, ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=' + outputSize(j) + ':r=' + j.fps,
        '-frames:v', '1', ...require('./quality.js').args({ ...j, plainNvenc }), '-pix_fmt', 'yuv420p', '-f', 'null', '-'], signal);
      if (plainNvenc) {
        j.plainNvenc = true;
        log('Видеокарта не приняла настройки высокого качества, кодирую в обычном режиме · ' + first, 'encoder.plain');
      }
      return;
    } catch (e) {
      signal?.throwIfAborted();
      first ||= String(e.message).trim().split(/\r?\n/).slice(0, 2).join(' | ').slice(0, 300);
    }
  }
  j.encoder = 'cpu';
  j.crf = Number.isInteger(j.qualityCpu) && j.qualityCpu >= 0 && j.qualityCpu <= 35 ? j.qualityCpu : 12;
  log('NVENC недоступен. Выбран CPU · x264 CRF ' + j.crf + ' · ' + first, 'encoder.fallback');
}
async function files(dir) {
  let out = [];
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    let p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await files(p)));
    else if (e.isFile()) out.push(p);
  }
  return out;
}
// Водяной знак FragFrame Free: фиксированный текст, системный шрифт (без пользовательских строк в фильтре)
function fontOption() {
  const fd = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
  const f = ['segoeuib.ttf', 'arialbd.ttf', 'arial.ttf'].map((n) => path.join(fd, n)).find((x) => fs.existsSync(x));
  return f ? "fontfile='" + f.replace(/\\/g, '/').replace(/:/g, '\\:') + "':" : '';
}
function killerFilter(j) {
  const c=j.killerCard;
  if(!c||!Number.isFinite(c.death)||!Number.isFinite(c.tail)||c.death<0||c.tail<=0)return '';
  // Names in downloaded demos are untrusted. Keep them out of filter syntax.
  const name=Array.from(String(c.name||'').replace(/[^\p{L}\p{M}\p{N}_. -]/gu,' ').replace(/ +/g,' ').trim()).slice(0,26).join('');
  if(!name)return '';
  const when=(c.death+Math.min(.55,c.tail/4)).toFixed(4);
  const label=(j.language==='en'?'KILLED BY  ':'УБИЛ  ')+name;
  return 'drawtext='+fontOption()+"text='"+label+"':expansion=none:fontsize=h/34:fontcolor=white:"+
    "box=1:boxcolor=0x101923@0.88:boxborderw=10|18|10|18:x=(w-tw)/2:y=h*0.815-th/2:enable='gte(t,"+when+")'";
}
function watermarkFilter() {
  const ff=fontOption();
  return (
    'drawtext=' +
    ff +
    "text='FragFrame Free':fontcolor=white@0.6:fontsize=h/24:x=w-tw-h/36:y=h-th-h/36:shadowcolor=black@0.55:shadowx=2:shadowy=2"
  );
}
async function checkSize(j, file, signal, log) {
  const { width, height } = await probe(j, file, signal);
  const size = width + 'x' + height;
  log('Исходный захват HLAE: ' + size + ' / ' + j.resolution, 'capture.size');
  if (size !== j.resolution)
    throw Error('HLAE захватил ' + size + ' вместо ' + j.resolution + '. Проверь доступные размеры окна CS2.');
}
async function encode(j, dir, log, signal) {
  let all = (await files(dir)).filter((p) => {
    const parts = p.split(path.sep);
    return (
      !parts.includes('ffdepth') &&
      !parts.some((n) => ['ffviewmodel', 'ffhand', 'ffknife', 'ffpistol', 'ffblack', 'ffwhite'].includes(n))
    );
  });
  let frames = all
    .filter((p) => /\.(tga|png|bmp)$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  let wav = j.recordAudio && all.find((p) => /\.wav$/i.test(p));
  let input = all.find((p) => /\.(avi|mov|mkv|mp4)$/i.test(p));
  let args = ['-hide_banner', '-y'];
  const compose = materials.enabled(j);
  if (compose && input) throw Error('Для материалов нужна последовательность TGA');
  if (input) {
    args.push('-i', input);
  } else {
    if (!frames.length) throw Error('HLAE не создал видео или кадры');
    let first = frames[0],
      m = path.basename(first).match(/^(.*?)(\d+)(\.[^.]+)$/);
    if (!m) throw Error('Не удалось определить последовательность кадров');
    if (
      frames.some(
        (p, i) =>
          path.dirname(p) !== path.dirname(first) ||
          path.basename(p) !== m[1] + String(Number(m[2]) + i).padStart(m[2].length, '0') + m[3],
      )
    )
      throw Error('Последовательность кадров неполная или неоднородная');
    if (compose)
      args.push(
        '-f',
        'rawvideo',
        '-framerate',
        String(j.fps),
        '-pixel_format',
        'bgr24',
        '-video_size',
        j.resolution,
        '-i',
        'pipe:0',
      );
    else
      args.push(
        '-framerate',
        String(j.fps),
        '-start_number',
        String(Number(m[2])),
        '-i',
        path.join(path.dirname(first), m[1] + '%0' + m[2].length + 'd' + m[3]),
      );
  }
  await checkSize(j, input || frames[0], signal, log);
  if (j.voiceTrack && !j.separateVoices) {
    if (!wav) throw Error('HLAE не записал звук игры');
    const stereo = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
    args.push('-i', wav, '-i', j.voiceTrack, '-filter_complex');
    args.push(`[1:a]${stereo}[g];[2:a]${stereo}[v];[g][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.98:level=0:latency=1[a]`);
    args.push('-map', '0:v:0', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k');
  } else if (j.voiceTrack) {
    if (!wav) throw Error('HLAE не записал звук игры');
    args.push('-i', wav, '-i', j.voiceTrack, '-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0', '-c:a', 'aac', '-b:a', '192k');
    args.push('-metadata:s:a:0', 'handler_name=Игра / Game', '-metadata:s:a:1', 'handler_name=Голоса / Voices', '-disposition:a:0', 'default', '-disposition:a:1', '0');
  } else if (wav) args.push('-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k');
  else if (input && j.recordAudio) args.push('-map', '0:v:0', '-map', '0:a?', '-c:a', 'aac');
  else args.push('-an');
  if (wav || (input && j.recordAudio)) args.push('-ar','48000','-ac','2');
  let out = path.join(dir, 'FragFrame.partial.mp4');
  {
    const gf = require('./grade.cjs').filter(j);
    if (gf) log('Цветокоррекция: ' + gf);
    const vf = gf ? [gf.replace(/,format=yuv420p$/, ',format=gbrp')] : [];
    const scale = outputSize(j)===j.resolution ? '' : outputSize(j).replace('x',':')+':';
    // Без явной матрицы HD-видео кодируется как BT.601, а плеер читает BT.709: цвета уходят
    vf.push('scale='+scale+'out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int', 'format=yuv420p','setsar=1');
    const tag=killerFilter(j);
    if(tag)vf.push(tag);
    if (j.watermark) vf.push(watermarkFilter());
    args.push('-vf', vf.join(','));
  }
  args.push(
    '-r',
    String(j.fps),
    ...require('./quality.js').args(j),
    ...require('./quality.js').COLOR,
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    out,
  );
  log('Кодирование MP4 '+j.encoder+' '+(j.encoder==='nvenc'?'CQ':'CRF')+' '+j.crf+' · ' + j.fps + ' FPS: ' + out);
  const run = (a) => (compose ? materials.encode(j, frames, a, signal, log) : exec(j.ffmpeg, a, signal));
  try {
    await run(args);
  } catch (e) {
    const plain = require('./quality.js').fallback(j, args);
    if (signal?.aborted || !plain) throw e;
    log('Видеокарта не приняла настройки высокого качества, кодирую в обычном режиме', 'encode.fallback');
    await run(plain);
  }
  if ((await fsp.stat(out)).size < 1000) throw Error('MP4 пуст');
  return out;
}
// Закрытие файлов захвата: размеры перестали расти 1,5 с подряд (HLAE дописывает кадры/WAV после mirv_streams record end)
async function waitClosed(dir, signal, log = () => {}, timeoutMs = 90000) {
  const snap = async () => {
    let n = 0,
      b = 0;
    for (const f of await files(dir)) {
      if (/FragFrame(\.partial)?\.mp4$/i.test(f)) continue;
      try {
        const st = await fsp.stat(f);
        n++;
        b += st.size;
      } catch {}
    }
    return n + ':' + b;
  };
  let prev = '',
    stable = 0;
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (signal?.aborted) throw Error('Остановлено пользователем');
    const cur = await snap();
    if (cur === prev && !cur.startsWith('0:')) stable += 500;
    else stable = 0;
    prev = cur;
    if (stable >= 1500) {
      log('Этап capture.closed: файлы закрыты (' + cur.split(':')[0] + ' файлов)', 'capture.closed');
      return;
    }
    await delay(500);
  }
  throw Error('Файлы захвата не закрылись за ' + timeoutMs / 1000 + ' с');
}
// Проверка готового клипа через FFprobe: разрешение, FPS, точное число кадров, длительность и синхронизация звука
async function probe(j, file, signal) {
  const fp = path.join(path.dirname(j.ffmpeg), 'ffprobe.exe');
  const data = JSON.parse(
    await exec(
      fp,
      [
        '-v',
        'error',
        '-count_packets',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,nb_read_packets,pix_fmt',
        '-of',
        'json',
        file,
      ],
      signal,
    ),
  );
  const v = (data.streams || [])[0];
  if (!v) throw Error('Нет видеопотока в ' + path.basename(file));
  return {
    frames: Number(v.nb_read_packets),
    width: v.width,
    height: v.height,
    alpha: /a/.test(String(v.pix_fmt).replace(/^gbr/, '')) && /yuva|rgba|argb|gbrap|bgra/.test(v.pix_fmt),
  };
}
async function verifyOutput(j, file, c, signal, log = () => {}) {
  const probe = path.join(path.dirname(j.ffmpeg), 'ffprobe.exe');
  if (!fs.existsSync(probe)) throw Error('Нужен ffprobe.exe рядом с ffmpeg.exe для проверки результата');
  const data = JSON.parse(
    await exec(
      probe,
      [
        '-v',
        'error',
        '-count_packets',
        '-show_entries',
        'stream=codec_type,width,height,avg_frame_rate,duration,nb_read_packets,sample_rate,channels',
        '-of',
        'json',
        file,
      ],
      signal,
    ),
  );
  const v = (data.streams || []).find((x) => x.codec_type === 'video'),
    au = (data.streams || []).find((x) => x.codec_type === 'audio');
  if (!v) throw Error('Нет видеопотока');
  const [w, h] = outputSize(j).split('x').map(Number);
  const [a, b] = String(v.avg_frame_rate).split('/').map(Number);
  if (v.width !== w || v.height !== h || Math.abs(a / b - j.fps) > 0.01)
    throw Error(
      'Фактическое разрешение или FPS отличаются от заданных (' +
        v.width +
        'x' +
        v.height +
        ', ' +
        (a / b).toFixed(2) +
        ')',
    );
  const expected = (c.end - c.start) / 64,
    frames = Number(v.nb_read_packets),
    want = Math.round(expected * j.fps);
  v.frames = frames;
  v.hasAudio = !!au;
  if (!Number.isFinite(frames) || Math.abs(frames - want) > Math.max(3, Math.round(j.fps * 0.1)))
    throw Error('Кадров ' + frames + ', ожидалось ' + want + ': возможная ошибка Sampler или перемотки');
  if (c.eventTicks?.some((t) => t >= c.start + (frames * 64) / j.fps))
    throw Error('Видео обрывается до выбранного события');
  let audio = 'без звука';
  if (j.recordAudio) {
    if (!au) throw Error('Звук включён, но аудиопоток не найден');
    if (j.voiceTrack && data.streams.filter((x) => x.codec_type === 'audio').length !== 2) throw Error('Нет дорожки голосов');
    const ad = Number(au.duration),
      vd = Number(v.duration) || frames / j.fps;
    const diff = (ad - vd) * 1000;
    const tol = Math.max(57, 2000 / j.fps);
    audio =
      'звук ' +
      au.sample_rate +
      ' Гц, ' +
      au.channels +
      ' кан., ' +
      ad.toFixed(3) +
      ' с, рассинхрон ' +
      diff.toFixed(1) +
      ' мс (допуск ' +
      tol.toFixed(0) +
      ')';
    if (!Number.isFinite(ad) || Math.abs(diff) > Math.max(tol, 250))
      throw Error('Звук и видео расходятся на ' + diff.toFixed(0) + ' мс');
  }
  log(
    'FFprobe: ' + v.width + 'x' + v.height + ', ' + frames + '/' + want + ' кадров, ' + a / b + ' FPS, ' + audio,
    'capture.verified',
  );
  return v;
}
async function encodeDepth(j, dir, log, signal) {
  const all = (await files(dir)).filter((p) => p.split(path.sep).includes('ffdepth'));
  const input = all.find((p) => /\.(avi|mov|mkv|mp4)$/i.test(p)),
    frames = all
      .filter((p) => /\.(tga|png|bmp|exr)$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!input && !frames.length) {
    log('Поток глубины не найден в папке клипа');
    return null;
  }
  const out = path.join(dir, 'depth.mp4');
  let args = ['-hide_banner', '-y'];
  if (input) args.push('-i', input);
  else {
    const m = path.basename(frames[0]).match(/^(.*?)(\d+)(\.[^.]+)$/);
    if (!m) throw Error('Не удалось определить кадры глубины');
    args.push(
      '-framerate',
      String(j.fps),
      '-start_number',
      String(Number(m[2])),
      '-i',
      path.join(path.dirname(frames[0]), m[1] + '%0' + m[2].length + 'd' + m[3]),
    );
  }
  if (resize(j)) args.push('-vf',resize(j));
  args.push('-an', '-r', String(j.fps), '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-pix_fmt', 'yuv420p', out);
  log('Кодирование глубины: ' + out);
  await exec(j.ffmpeg, args, signal);
  return out;
}
// Viewmodel отдельно: поток HLAE viewModelMatte (HLAE ≥ 2.192.2) → ProRes 4444 с альфой (viewmodel.mov), тот же FPS и число кадров
async function encodeViewmodel(j, dir, log, signal, mainFrames) {
  const all = (await files(dir)).filter((p) => p.split(path.sep).includes('ffviewmodel'));
  const input = all.find((p) => /\.(avi|mov|mkv|mp4)$/i.test(p)),
    frames = all
      .filter((p) => /\.(tga|png|bmp|exr)$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!input && !frames.length) {
    log('Поток viewmodel не найден в папке клипа (HLAE не создал ffviewmodel)', 'capture.warning');
    return null;
  }
  const out = path.join(dir, 'viewmodel.mov');
  let args = ['-hide_banner', '-y'];
  if (input) args.push('-i', input);
  else {
    const m = path.basename(frames[0]).match(/^(.*?)(\d+)(\.[^.]+)$/);
    if (!m) throw Error('Не удалось определить кадры viewmodel');
    args.push(
      '-framerate',
      String(j.fps),
      '-start_number',
      String(Number(m[2])),
      '-i',
      path.join(path.dirname(frames[0]), m[1] + '%0' + m[2].length + 'd' + m[3]),
    );
  }
  await checkSize(j, input || frames[0], signal, log);
  args.push(
    '-an',
    '-vf',
    resize(j) || 'setsar=1',
    '-r',
    String(j.fps),
    '-c:v',
    'prores_ks',
    '-profile:v',
    '4444',
    '-pix_fmt',
    'yuva444p10le',
    '-vendor',
    'apl0',
    out,
  );
  log('Кодирование viewmodel (ProRes 4444, альфа): ' + out);
  await exec(j.ffmpeg, args, signal);
  const v = await probe(j, out, signal);
  if (Number.isFinite(mainFrames) && Math.abs(v.frames - mainFrames) > 1)
    log('Предупреждение: viewmodel ' + v.frames + ' кадров, основное видео ' + mainFrames, 'capture.warning');
  else log('Viewmodel: ' + v.frames + ' кадров, ' + v.width + 'x' + v.height + ', альфа ' + (v.alpha ? 'есть' : 'нет'));
  return out;
}
async function run(j, report, signal) {
  validate(j);
  j = {
    ...j,
    anyDepth: j.clips.some((c) => clipOptions(j, c).recordDepth),
    ...scene.flags(j.clips.map((c) => clipOptions(j, c))),
    anyViewmodel: j.clips.some((c) => clipOptions(j, c).recordViewmodel),
    anyCompactHud: j.clips.some(c=>clipOptions(j,c).compactHud),
    anyPanorama: j.clips.some((c) => {
      const o = clipOptions(j, c);
      return o.panoramaNoBlur || o.panoramaNoTextShadow;
    }),
    resetNames: [...new Set(j.clips.flatMap((c) => Object.keys(clipOptions(j, c).playerNames)))],
  };
  let buttons = null;
  let logFile = '';
  const t0 = Date.now();
  let lastStage = 'validating',
    stageTick = -1,
    gamePid = 0;
  const log = (s, stage) => {
    if (stage) {
      lastStage = stage;
    }
    report({ log: '[+' + ((Date.now() - t0) / 1000).toFixed(1) + ' с] ' + s });
    if (logFile)
      try {
        fs.appendFileSync(logFile, new Date().toISOString() + ' ' + s + '\n');
        fs.appendFileSync(
          path.join(path.dirname(logFile), 'events.jsonl'),
          JSON.stringify({
            time: new Date().toISOString(),
            elapsedMs: Date.now() - t0,
            stage: stage || null,
            tick: stageTick,
            message: String(s).slice(0, 2000),
          }) + '\n',
        );
      } catch {}
  };
  const check = () => {
    if (signal.aborted) throw Error('Остановлено пользователем');
  };
  const wait = async (ms) => {
    for (let i = 0; i < ms; i += 250) {
      check();
      await delay(Math.min(250, ms - i));
    }
  };
  await waitGameClosed({ signal, wait, report, log });
  const server = net.createServer();
  await new Promise((r, x) => {
    server.once('error', x);
    server.listen(0, '127.0.0.1', r);
  });
  const port = server.address().port;
  await new Promise((r) => server.close(r));
  const [w, h] = j.resolution.split('x');
  const delivery = require('./export.cjs');
  const exportSession = await delivery.createSession(j);
  const root = exportSession.work;
  logFile = path.join(root, 'render.log');
  report({ workFolder: root, resultFolder: exportSession.folder });
  await pickEncoder(j, log, signal);
  if (j.inputOverlay) {
    log('Input overlay: чтение нажатий игрока из демки');
    buttons = new Array(j.clips.length);
    for (const id of new Set(j.clips.map((c) => c.pov || j.player))) {
      const indices = j.clips.map((c, i) => ((c.pov || j.player) === id ? i : -1)).filter((i) => i >= 0);
      const data = await overlay.extractButtons(
        j.demo,
        id,
        indices.map((i) => [j.clips[i].start, j.clips[i].end]),
      );
      indices.forEach((index, n) => {
        buttons[index] = data[n];
      });
    }
  }
  const tracks = require('./tracks.cjs');
  let voiceTracks = null;
  log(
    'FragFrame ' +
      require('./package.json').version +
      ' | ' +
      j.resolution +
      ' | ' +
      j.captureFps +
      ' -> ' +
      j.fps +
      ' FPS',
  );
  const ffDir = path.join(path.dirname(j.hlae), 'ffmpeg');
  await fsp.mkdir(ffDir, { recursive: true });
  try {
    await fsp.writeFile(path.join(ffDir, 'ffmpeg.ini'), '[Ffmpeg]\nPath=' + j.ffmpeg, 'utf8');
  } catch (e) {
    log('FFmpeg registration: ' + e.message);
  }
  let hook = path.join(path.dirname(j.hlae), 'x64', 'AfxHookSource2.dll');
  j.povHook = null;
  if (workshop.forDemo(j.workshopMap, j.map) || j.clips.some((c) => wantsPov(clipOptions(j, c)) || scene.needed(clipOptions(j, c)))) {
    hook = pov.install(j.hlae);
    j.povHook = hook;
    if (j.clips.some((c) => scene.snow(clipOptions(j, c)) > 0)) snow.install(j.hlae);
    log('Сборка HLAE с mirv_pov (HUD как у игрока, эффекты поверхностей, движение камеры; HLAE ' + pov.HLAE_VERSION + ') ' + hook);
  } else {
    // Та же сборка умеет растягивать окно больше экрана. Без неё запись идёт на обычном HLAE
    try {
      hook = pov.install(j.hlae);
      j.povHook = hook;
    } catch (e) {
      log('Обычная сборка HLAE: ' + e.message);
    }
  }
  // Голоса берём из демки и сами отбираем по команде, а в игре выключаем: её фильтр пропускал противников
  {
    const list = j.clips.map((c) => ({ c, o: clipOptions(j, c) }));
    const on = list.map(({ o }) => j.separateVoices || (o.recordAudio && o.recordVoices));
    if (on.some(Boolean)) {
      const made = await voices.prepare(
        {
          demo: j.demo,
          ffmpeg: j.ffmpeg,
          dir: path.join(root, 'runtime', 'voices'),
          clips: list.map(({ c, o }, i) => ({ start: c.start, end: c.end, player: o.player, mode: on[i] ? o.povVoice || 'team' : 'off' })),
        },
        signal,
      );
      if (made.unsupported) log('В этой демке голоса в старом формате: их пишет сама игра', 'voices.warning');
      else {
        voiceTracks = made.clips.map((x, i) => (on[i] ? x : null));
        const who = voiceTracks.map((x) => (x ? x.players : '-')).join(', ');
        log('Голоса из демки' + (j.separateVoices ? ' отдельной дорожкой' : '') + ', игроков по клипам: ' + who, 'voices.ready');
      }
    }
    j = {
      ...j,
      clips: j.clips.map((c, i) => ({
        ...c,
        overrides: { ...c.overrides, ...(j.separateVoices ? { recordAudio: true } : {}), recordVoices: !voiceTracks && on[i] },
      })),
    };
  }
  let playDemo = j.demo,
    addonArgs = [];
  const workshopKey = workshop.forDemo(j.workshopMap, j.map),
    workshopRoot = path.join(root, 'runtime', 'workshop'),
    oldRoot = path.join(root, 'runtime', 'olddemo');
  const ready = await olddemo.prepare(j.demo, oldRoot, {
    signal,
    progress: (p) => log('Старая демка: перевожу в формат новой CS2 · ' + p + '%', 'demo.upgrade'),
  });
  playDemo = ready.demo;
  if (ready.version) log('Старая демка: подготовлена копия для новой игры (CS2 ' + ready.version + ')', 'demo.ready');
  if (workshopKey) {
    const m = await workshop.prepare({ demo: playDemo, game: j.game, key: workshopKey }, workshopRoot, signal).catch(async (e) => {
      await olddemo.clean(oldRoot).catch(() => {});
      throw e;
    });
    playDemo = m.demo;
    addonArgs = ['-addEnv', 'FRAGFRAME_ADDON=' + m.addon];
    log('Карта из Мастерской: ' + m.from + ' → ' + m.map, 'workshop.ready');
  }
  const outputs = [], sources = [], published = [],
    failed = [];
  const summary = {
    app: 'FragFrame',
    version: require('./package.json').version,
    electron: process.versions.electron,
    node: process.versions.node,
    hlae: pov.HLAE_VERSION,
    pov: !!j.povHook,
    reshade: false,
    resolution: j.resolution,
    fps: j.fps,
    captureFps: j.captureFps,
    encoder: j.encoder,
    clips: j.clips.length,
    completed: 0,
    failed: [],
    status: 'RUNNING',
    startedAt: new Date(t0).toISOString(),
  };
  // The add-on exposes an enable switch only. A different .ini needs a new runtime.
  const sessions = reshade.sessions(j.clips.map((c) => clipOptions(j, c)));
  try {
    while (sessions.length) {
      const session = sessions.shift();
      const { first, end: stop, preset: rc } = session;
      if (session.recovery) {
        check();
        const running = await exec('tasklist.exe', ['/FI', 'IMAGENAME eq cs2.exe', '/NH'], signal);
        if (/cs2\.exe/i.test(running)) throw Error('CS2 потеряла связь, но не закрылась. Повторный запуск отменён.');
        log('Повторный запуск CS2 с клипа ' + (first + 1), 'playback.restart');
      }
      check();
      let rsArgs = [];
      j.reshadeOn = false;
      j.dt2Failed = false;
      {
        if (rc) {
          try {
            const r = reshade.prepare(rc, path.join(root, 'runtime', 'reshade-' + first));
            rsArgs = r.args;
            j.reshadeOn = true;
            summary.reshade = true;
            j.reshadeDir = r.dir;
            log(
              'ReShade ' +
                reshade.VERSION +
                ' + ReShade_advancedfx ' +
                reshade.ADDON_VERSION +
                ': окружение/DOF (' +
                r.dir +
                '). Пресет подготовлен.',
            );
          } catch (e) {
            throw Error('ReShade недоступен: ' + e.message);
          }
        }
      }
      if (j.clips.some((c) => stream.active(clipOptions(j, c)))) log('FFmpeg для записи: ' + stream.link(j.hlae, j.ffmpeg));
      const usrDir = path.join(root, 'runtime', 'usrlocalcsgo-' + first);
      await fsp.mkdir(usrDir, { recursive: true });
      log('Изоляция настроек CS2 (USRLOCALCSGO): ' + usrDir);
      seedGraphics(usrDir, j.resolution, log);
      const launch = () => cp.spawn(
        j.hlae,
        [
          '-customLoader',
          '-noGui',
          '-autoStart',
          '-noConfig',
          '-afxDisableSteamStorage',
          '-hookDllPath',
          hook,
          ...rsArgs,
          '-programPath',
          j.game,
          '-cmdLine',
          `-steam -insecure -novid -sw -width ${w} -height ${h} -console -netconport ${port} +sv_lan 1 +demo_ui_mode 0`,
          '-addEnv',
          'SteamClientLaunch=1',
          '-addEnv',
          'SteamGameId=730',
          '-addEnv',
          'SteamAppId=730',
          '-addEnv',
          'USRLOCALCSGO=' + usrDir,
          ...addonArgs,
        ],
        { cwd: path.dirname(j.hlae), windowsHide: false, stdio: 'ignore' },
      );
      let socket;
      let child = null;
      for (let attempt = 1; !socket; attempt++) {
        child ||= launch();
        gamePid = child.pid;
        log('Запуск CS2 / HLAE в офлайн-режиме (-insecure)', 'launch');
        try {
          socket = await connectGame(child, port, wait, signal);
        } catch (e) {
          // HLAE закрылась, а игра не появилась: обычно помогает повторный запуск
          if (attempt > 1 || signal.aborted || !e.relaunch) throw e;
          log(e.message + ' Повторяем запуск один раз.', 'launch.retry');
          await wait(4000);
          // Игра могла появиться с опозданием: вторую копию не открываем
          if (!(await gameRunning(signal))) child = null;
        }
      }
      log('Консоль CS2 подключена', 'console.connected');
      let clipLog = null,
        colorConfirmed = false;
      let tail = '',
        lines = [],
        closed = false;
      socket.on('error', () => (closed = true));
      socket.on('close', () => (closed = true));
      socket.on('data', (b) => {
        tail += b.toString();
        let a = tail.split(/\r?\n/);
        tail = a.pop();
        if (tail.length > 1024 * 1024) tail = '';
        if(logFile && a.length) {
          try { fs.appendFileSync(logFile,a.map(l=>'CS2: '+l.trim()+'\n').join('')); } catch {}
        }
        for (const l of a) {
          lines.push(l.trim());
          if (l.includes('[mirv_pov_hud] colour: cl_hud_color')) colorConfirmed = true;
          if (clipLog && /^(FRAGFRAME_|mirv_pov |\[mirv_pov_hud\]|AFXERROR|\[fatal\])/.test(l.trim())) clipLog.push(l.trim());
          if (/AFXERROR|unknown command|FRAGFRAME_/i.test(l)) report({ log: l.trim() });
        }
        if (lines.length > 10000) lines = lines.slice(-5000);
      });
      let send = (s) => {
        check();
        if (closed) throw Error('Консоль CS2 отключена');
        socket.write(s + '\n');
      };
      const status = async (ms = 4000) => {
        const m = 'FRAGFRAME_' + crypto.randomBytes(6).toString('hex');
        send('fragframe_status ' + m);
        const end = Date.now() + ms;
        while (Date.now() < end) {
          for (let k = lines.length - 1; k >= 0 && k >= lines.length - 400; k--) {
            const l = lines[k];
            if (l.includes(m + '_STATUS ') && !l.includes('echo ')) {
              const [, pl, pa, t] = l.slice(l.indexOf(m)).split(/\s+/);
              const r = { playing: pl === '1', paused: pa === '1', tick: Number(t) };
              if (Number.isFinite(r.tick)) stageTick = r.tick;
              return r;
            }
          }
          await wait(100);
        }
        return null;
      };
      const waitFor = async (name, pred, ms, every = 1000, soft = false) => {
        const end = Date.now() + ms;
        let last = null;
        while (Date.now() < end) {
          check();
          if (closed) throw Error('CS2 отключился на этапе «' + name + '»');
          last = await status();
          if (last && pred(last)) return last;
          await wait(every);
        }
        if (soft) return null;
        throw Error(
          'Тайм-аут этапа «' +
            name +
            '»' +
            (last ? ' (играет ' + (last.playing ? 'да' : 'нет') + ', тик ' + last.tick + ')' : ' (игра не отвечает)'),
        );
      };
      const seekPaused = (tick, limit) => holdSeek({ tick, limit, send, status, wait, log });
      const abort = () => {
        if (!closed)
          socket.write('mirv_streams record end; mirv_cmd clear; fragframe_spec 0; host_framerate 0; demo_pause\n');
      };
      signal.addEventListener('abort', abort, { once: true });
      try {
        await fsp.writeFile(
          path.join(root, 'job.json'),
          JSON.stringify(
            { name: j.name, player: j.player, clips: j.clips, ...Object.fromEntries(keys.map((k) => [k, j[k]])) },
            null,
            2,
          ),
        );
        send('mirv_script_load ' + quote(path.join(__dirname, 'fragframe_spec.js')));
        log('Ждём загрузки CS2 и скрипта FRAGFRAME', 'script.load');
        {
          const end = Date.now() + 180000;
          let retryAt=Date.now()+15000;
          while (
            Date.now() < end &&
            !scriptReady(lines) &&
            !lines.some((l) => /Unknown command 'mirv_script_load'/.test(l))
          ) {
            check();
            if (closed)
              throw Error(
                lines.some((l) => /Failed to connect with local Steam Client|Steam is probably not running/.test(l))
                  ? 'Steam не запущен. Открой Steam, войди в аккаунт и повтори запись'
                  : 'CS2 закрылся во время запуска',
              );
            if(Date.now()>=retryAt){
              send('mirv_script_load ' + quote(path.join(__dirname, 'fragframe_spec.js')));
              retryAt=Infinity;
            }
            await wait(250);
          }
        }
        if (!scriptReady(lines)) {
          if (lines.some((l) => /Unknown command 'mirv_script_load'/.test(l)))
            throw Error(
              'Хук HLAE не загрузился в CS2' +
                (j.povHook
                  ? ' (сборка mirv_pov для «HUD как у игрока»). Выключи «HUD как у игрока» и повтори, приложи отчёт'
                  : '') +
                '. CS2 запущен без HLAE',
            );
          throw Error('HLAE не подтвердил загрузку скрипта FRAGFRAME');
        }
        log('Хук HLAE загружен, скрипт FRAGFRAME готов', 'hook.ready');
        const firstOptions = clipOptions(j, j.clips[first]);
        send('demo_ui_mode 0');
        environment(send, firstOptions, false);
        if (j.povHook) {
          await gameWindow({ send, lines: () => lines, resolution: j.resolution, log, wait });
          mutedAvatars(send, log);
        }
        send('playdemo ' + quote(playDemo));
        log('playdemo отправлен — ждём фактического воспроизведения (это не подтверждение)', 'playback.requested');
        const ds = await waitFor('начало воспроизведения демки', (x) => x.playing && x.tick > 0, 180000);
        log('Этап demo.started: демка воспроизводится, тик ' + ds.tick, 'demo.started');
        // Tick 1 can be the paused loading world, before the map has a valid view.
        await waitForDemoFrames(send,status,wait);
        log('Демка воспроизводится, рендер активен', 'playback.ready');
        // Загрузка карты могла вернуть окно к размеру экрана
        if (j.povHook) await gameWindow({ send, lines: () => lines, resolution: j.resolution, log, wait });
        environment(send, firstOptions, j.reshadeOn);
        lockDemo(send, firstOptions);
        await wait(session.recovery ? 5000 : 2000);
        if (lines.some((l) => /mirv_fragframe_rain .*supported=-1/.test(l)))
          log('Мокрое оружие недоступно в этой версии CS2: запись пойдёт с сухим оружием');
        if (
          j.clips.slice(first, stop).some((c) => {
            const o = clipOptions(j, c);
            return o.skins || (o.nadeCam && c.nades && c.nades.length);
          })
        ) {
          try {
            const cmd = demotools.loadCommand(require('./skin-loadout.cjs').prepare(firstOptions));
            log('DemoTools2 ' + demotools.VERSION + ' (скины/камера гранат) — ' + cmd);
            send(cmd);
            await waitForSkins(lines, wait);
            log('DemoTools2 готов к записи', 'skins.ready');
          } catch (e) {
            log('DemoTools2 недоступен (скины и камера гранат выключены): ' + e.message);
            j.dt2Failed = true;
            if (j.clips.slice(first, stop).some((c) => clipOptions(j, c).skins)) throw e;
          }
        }
        send('demo_pause');
        for (const cmd of mandatoryCommands(j.hud)) {
          log(cmd);
          send(cmd);
        }
        if (!session.recovery || j.clips.slice(first, stop).some(c=>clipOptions(j,c).skins))
          await warmSkins(j.clips[first].start, { seek: seekPaused, send, wait, log });
        let samplerCreated = false;
        const streams = new Set(),
          streamCreated = new Set();
        const finish = require('./finish.cjs')((i, attempt, e) => {
          if (!signal.aborted) log('Клип ' + (i + 1) + ': ошибка (попытка ' + attempt + '): ' + e.message, 'sequence.failed');
        });
        const recordClip = async (i, attempt) => {
          check();
          let c = j.clips[i],
            opts = clipOptions(j, c),
            dir = path.join(root, 'clip_' + String(i + 1).padStart(3, '0'));
          await fsp.rm(dir, { recursive: true, force: true });
          await fsp.mkdir(dir, { recursive: true });
          report({ clip: i + 1, total: j.clips.length, phase: attempt > 1 ? 'retry' : 'recording' });
          let marker = 'FRAGFRAME_' + crypto.randomBytes(8).toString('hex');
          const needPov = wantsPov(opts);
          {
            // Кадры пишутся без сжатия. Сетевые диски могут не сообщать свободное место.
            const live = stream.active(opts);
            if (live) {
              // Вторая попытка идёт через процессор: старая видеокарта могла не принять полный цвет
              if (attempt > 1) opts.streamEngine = 'cpu';
              log('Длинный клип: видео сжимается во время записи (' + stream.engine(opts) + ')', 'stream.ready');
            }
            const bytes = live ? stream.estimate(opts, c) : materials.estimate(opts, c);
            const tight = async () => (await fsp.statfs(dir).then((x) => x.bavail * x.bsize, () => Infinity)) < bytes;
            // Кадры прошлого клипа ещё сжимаются и занимают место
            if (finish.busy() && (await tight())) await finish.settle();
            if (await tight())
              throw Error(
                'Мало места на диске для клипа: нужно около ' +
                  Math.ceil(bytes / 2 ** 30) + ' ГБ, свободно ' +
                  Math.floor(await fsp.statfs(dir).then((x) => (x.bavail * x.bsize) / 2 ** 30)) + ' ГБ',
              );
          }
          const timeline = planClip(c, opts.player, marker, opts.captureFps, {
            pov: needPov,
            color: opts.povHudColor ?? 8,
            hideChat: !!opts.clearChat,
            warmup: opts.renderWarmupTicks || 192,
            nadeCam:
              opts.nadeCam && !j.dt2Failed
                ? {
                    distance: opts.nadeCamDistance,
                    height: opts.nadeCamHeight,
                    smooth: opts.nadeCamSmooth,
                    fov: opts.nadeCamFov,
                  }
                : null,
          });
          if (c.cutOnDeath)
            log(
              'Клип ' +
                (i + 1) +
                ': игрок погибает на тике ' +
                c.cutOnDeath +
                ' — запись до ' +
                c.end +
                ' (после смерти у игрока нет вида от первого лица)',
            );
          log(
            'Клип ' +
              (i + 1) +
              ': перемотка к тику ' +
              timeline.seek +
              ', игрок на тике ' +
              timeline.actions[0].tick +
              ', прогрев ' +
              timeline.warmup +
              ' тиков, запись ' +
              c.start +
              '–' +
              c.end,
          );
          await fsp.writeFile(path.join(dir, 'timeline.json'), JSON.stringify(timeline, null, 2));
          clipLog = [];
          send('mirv_cmd clear; host_framerate 0; demo_pause');
          if (j.povHook && !needPov) send('mirv_pov 0');
          environment(send, opts, j.reshadeOn);
          if(opts.radarMode==='player'){
            const n = Object.keys(require('./radar.cjs').resolve(opts)).length;
            log(n ? 'Радар игрока · параметров '+n : 'В демке нет настроек радара игрока. Масштаб '+(opts.radarScale??'CS2'), 'radar.profile');
          }
          lockDemo(send, opts);
          log('Этап seek.begin: тик ' + timeline.seek, 'seek.begin');
          const firstTick = Math.min(...timeline.actions.map((a) => a.tick));
          const sk = await seekPaused(timeline.seek, firstTick - 4);
          log('Этап seek.reached: тик ' + sk.tick + ', пауза подтверждена', 'seek.reached');
          // Select before releasing pause. The scheduled selection validates
          // the same controller with a fresh marker once snapshots are live.
          lockDemo(send, opts);
          send('mirv_cmd enabled 1');
          for (const name of streams) send('mirv_streams remove ' + name);
          streams.clear();
          for (const cmd of captureCommands({ ...opts, anyDepth: false, anyViewmodel: false })) {
            if (cmd.startsWith('mirv_streams add ')) streams.add(cmd.split(' ').at(-1));
            if (cmd.startsWith('mirv_streams settings add sampler ')) {
              if (samplerCreated) continue;
              samplerCreated = true;
            }
            if (cmd.startsWith('mirv_streams settings add ffmpeg ')) {
              const name = cmd.split(' ')[4];
              if (streamCreated.has(name)) continue;
              streamCreated.add(name);
            }
            log(cmd);
            send(cmd);
          }
          for (const cmd of visualCommands(opts)) {
            log(cmd);
            send(cmd);
          }
          if (needPov)
            for (const cmd of povCommands(opts).slice(1)) {
              log(cmd);
              send(cmd);
            }
          if (j.reshadeOn) {
            if (reshade.needed(opts)) reshade.assertReady(j.reshadeDir);
            const cmd = 'mirv_reshade enabled ' + (reshade.needed(opts) ? 1 : 0);
            log(cmd);
            send(cmd);
          }
          send('mirv_streams record name ' + quote(path.join(dir, 'capture')));
          for (const cmd of schedule(timeline)) {
            log(cmd);
            send(cmd);
          }
          // Пока отправлялись команды, демка не должна была уйти вперёд: иначе выбор игрока и mirv_pov 1 попадут на прошедшие тики
          {
            // Large stream setups and shader compilation may hold the game thread.
            // A lost console reply is safe to retry while no capture has started.
            const s = await status() || await status(12000);
            if (!s?.playing) throw Error('CS2 не подтвердила состояние перед стартом записи');
            if (!s.paused || s.tick > firstTick - 2) {
              throw Error('Пауза потеряна до старта. Требуется повторная подготовка клипа');
            }
          }
          send('demo_resume');
          log('Воспроизведение: прогрев ' + timeline.warmup + ' тиков, ждём подтверждения игрока', 'warmup');
          const resumedAt = Date.now();
          let setupAt = 0;
          let nextPoll = resumedAt + 5000;
          const progress = watchPlayback(resumedAt);
          const seen = new Set();
          const stage = (k, t, st) => {
            if (!seen.has(k) && clipLog.includes(marker + k)) {
              seen.add(k);
              log(t, st);
              return true;
            }
            return false;
          };
          while (!clipLog.includes(marker + '_END')) {
            check();
            stage('_PLAYER', 'Этап: игрок выбран, идёт прогрев рендера', 'player.ready');
            if (
              stage(
                '_SETUP',
                'Этап setup: тик ' + (c.start - 3) + ', прогрев завершён, запись через 3 тика',
                'setup.ready',
              )
            )
              setupAt = Date.now();
            stage('_START', 'Этап capture.start: запись началась (тик ' + c.start + ')', 'capture.start');
            // FFmpeg не открыл файл или упал: дописывать длинный раунд впустую незачем
            const fatal = stream.active(opts) && clipLog.find((l) => l.startsWith('[fatal]'));
            if (fatal) throw Error('FFmpeg остановил запись видео: ' + fatal.slice(0, 200));
            if (clipLog.includes(marker + '_NOT_READY')) throw Error('До начала записи не подтверждена камера игрока');
            if (!seen.has('_PLAYER') && Date.now() - resumedAt > 120000)
              throw Error('Тайм-аут: игрок не выбран за 120 с после старта воспроизведения');
            if (seen.has('_PLAYER') && !seen.has('_SETUP') && Date.now() - resumedAt > 180000)
              throw Error('Тайм-аут: демка не дошла до тика подготовки ' + (c.start - 3));
            if (setupAt && !seen.has('_START') && Date.now() - setupAt > 60000)
              throw Error('Тайм-аут: запись не началась после прогрева');
            if (clipLog.includes(marker + '_PLAYER_NOT_FOUND')) throw Error('Игрок не найден по SteamID64 в демке');
            if (closed) throw Error('CS2 отключился');
            if (Date.now() >= nextPoll) {
              const playback = await status(2500);
              if (clipLog.includes(marker + '_END')) break;
              const resume = progress(playback, Date.now(), c.end);
              if (resume) {
                log('Незапланированная пауза на тике ' + playback.tick + ', продолжаем', 'playback.resume');
                send('demo_resume');
              } else if (playback) log('Воспроизведение · тик ' + playback.tick + ' / ' + c.end, 'playback.progress');
              nextPoll = Date.now() + 5000;
            }
            await wait(250);
          }
          if (!clipLog.includes(marker + '_PLAYER')) throw Error('Не подтверждён выбор игрока');
          if (!clipLog.includes(marker + '_START')) throw Error('Не подтверждено начало записи');
          if (j.reshadeOn && reshade.needed(opts) && clipLog.some((l) => /AFXERROR: ReShade/.test(l)))
            throw Error('HLAE не видит аддон ReShade');
          stageTick = c.end;
          const problem = startProblem(clipLog, marker, needPov);
          if (problem) throw Error(problem);
          if (needPov) {
            log('Подтверждены камера игрока и включение mirv_pov', 'pov.ready');
            if (opts.povHudColor !== 0 && !colorConfirmed)
              log('Нет подтверждения изменения класса цвета Panorama', 'capture.warning');
          }
          log('Этап capture.close: запись завершена (тик ' + c.end + '), ждём закрытия файлов', 'capture.close');
          await waitClosed(dir, signal, log);
          // CS2 не ждёт сжатия: готовый захват обрабатывается, пока пишется следующий момент.
          if (finish.busy()) report({ phase: 'processing' });
          await finish.add(i, attempt, () => finishClip(i, c, opts, dir));
        };
        const finishClip = async (i, c, opts, dir) => {
          const partial = await encode({ ...opts, voiceTrack: voiceTracks?.[i]?.file }, dir, log, signal);
          const vr = await verifyOutput({ ...opts, voiceTrack: !!j.separateVoices && !!voiceTracks }, partial, c, signal, log);
          const output = path.join(dir, 'FragFrame.mp4');
          await fsp.rm(output, { force: true });
          await fsp.rename(partial, output);
          let keep = !!j.keepCapture;
          if (!j.keepCapture && materials.enabled(opts)) {
            // Only transient masks created by this run. Keep source frames and any requested viewmodel export.
            for (const file of await files(path.join(dir, 'capture'))) {
              const layer = path.basename(path.dirname(file));
              if (
                materials.layers(opts).includes(layer) &&
                !(layer === 'ffviewmodel' && opts.recordViewmodel) &&
                /^\d+\.tga$/i.test(path.basename(file))
              )
                await fsp.unlink(file).catch(() => {});
            }
          }
          const clipExtras = [];
          if (opts.recordDepth) {
            const d = await encodeDepth(opts, dir, log, signal);
            if (d) clipExtras.push(d);
          }
          if (opts.recordViewmodel) {
            try {
              const v = await encodeViewmodel(opts, dir, log, signal, vr.frames);
              if (v) clipExtras.push(v);
            } catch (e) {
              summary.retainCapture = keep = true;
              log('Viewmodel не сохранён. Оставлены исходники · ' + e.message, 'capture.warning');
            }
          }
          if (buttons) {
            const ov = await overlay.render(
              j.ffmpeg,
              buttons[i],
              j,
              path.join(dir, 'input_overlay.mov'),
              vr.frames / j.fps,
              j.fps,
              signal,
            );
            log('Input overlay: ' + ov);
            // Published alongside matching clips after the video boundaries are verified.
          }
          // MP4 проверен, слои сохранены: исходники больше не нужны. Иначе 30 клипов занимают около 100 ГБ до конца записи.
          if (!keep) await leftovers.dropCapture(dir).catch((e) => log('Не удалось очистить временные файлы: ' + e.message, 'cleanup.warning'));
          log(
            'Этап sequence.complete: клип ' + (i + 1) + ' опубликован (' + vr.frames + ' кадров) ' + output,
            'sequence.complete',
          );
          outputs.push(output);
          sources.push({file:output,clip:c,frames:vr.frames,audio:vr.hasAudio,voices:!!j.separateVoices&&!!voiceTracks,sidecars:clipExtras,overlay:buttons?path.join(dir,'input_overlay.mov'):null});
        };
        const settleEncoding = async () => {
          // A paused CS2 can saturate the GPU while NVENC finishes the queue.
          // This session has an isolated profile. Restore before any retake.
          const limit = !closed && finish.busy() && j.encoder === 'nvenc';
          if (limit) { try { send('fps_max 30'); } catch {} }
          try { await finish.settle(); }
          finally { if (limit && !closed) { try { send('fps_max 0'); } catch {} } }
        };
        try {
          for (let i = first; i < stop; i++) {
            let err = null;
            for (let attempt = 1; attempt <= 2; attempt++) {
              try {
                if (attempt > 1) log('Клип ' + (i + 1) + ': повторная попытка', 'retry');
                await recordClip(i, attempt);
                err = null;
                break;
              } catch (e) {
                if (signal.aborted) throw e;
                err = e;
                log('Клип ' + (i + 1) + ': ошибка (попытка ' + attempt + '): ' + e.message, 'sequence.failed');
                try {
                  send('mirv_streams record end; mirv_cmd clear; fragframe_spec 0; host_framerate 0; demo_pause');
                } catch {}
                if (closed || /Мало места на диске|HLAE захватил/.test(e.message)) break;
                await wait(2000);
              }
            }
            if (err) {
              if (closed && !signal.aborted && !session.recovery) {
                sessions.unshift({ ...session, first: i, recovery: true });
                log(
                  'Потеряно соединение с CS2. Сохраняем готовые клипы и повторим незавершённый один раз.',
                  'playback.disconnected',
                );
                break;
              }
              failed.push({ clip: i + 1, error: err.message });
              if (closed) {
                for (let k = i + 1; k < stop; k++) failed.push({ clip: k + 1, error: 'пропущен: CS2 закрылся' });
                break;
              }
            }
          }
        } finally {
          report({ phase: 'encoding' });
          await settleEncoding();
        }
        // Клипы, которые не прошли проверку после записи: ещё одна попытка, пока CS2 открыта
        for (let k = 0; k < finish.redo.length; k++) {
          const { i, attempt, error } = finish.redo[k];
          check();
          if (attempt > 1 || closed || /HLAE захватил/.test(error.message)) {
            failed.push({ clip: i + 1, error: error.message });
            continue;
          }
          log('Клип ' + (i + 1) + ': повторная попытка', 'retry');
          try {
            await recordClip(i, 2);
          } catch (e) {
            if (signal.aborted) throw e;
            failed.push({ clip: i + 1, error: e.message });
          }
          await settleEncoding();
        }
      } catch(e) {
        // The per-clip loop handles failures after preparation. Recover a connection
        // lost during loading only once and never replay a completed clip.
        if (!closed || signal.aborted || session.recovery || sources.some(s=>s.clip===j.clips[first])) throw e;
        sessions.unshift({...session,recovery:true});
        log('CS2 закрылась при загрузке демки. Повторяем запуск один раз.', 'playback.disconnected');
      } finally {
        signal.removeEventListener('abort', abort);
        if (!closed)
          socket.write(
            'mirv_streams record end; mirv_cmd clear; fragframe_spec 0; host_framerate 0; demo_pause; '+(j.povHook?'mirv_pov 0; ':'')+'quit\n',
          );
        socket.end();
        for (let attempt = 0; attempt < 30; attempt++) {
          await delay(1000);
          try {
            const p = await exec('tasklist.exe', ['/FI', 'IMAGENAME eq cs2.exe', '/NH']);
            if (!/cs2\.exe/i.test(p)) break;
          } catch {
            break;
          }
        }
      }
    }
    const order = (s) => j.clips.indexOf(s.clip);
    sources.sort((a, b) => order(a) - order(b));
    failed.sort((a, b) => a.clip - b.clip);
    summary.completed = outputs.length;
    summary.failed = failed;
    if (failed.length) {
      report({ outputs: [...outputs], failedClips: failed.length });
      const msg =
        'Записано ' +
        outputs.length +
        ' из ' +
        j.clips.length +
        '. Ошибки: ' +
        failed.map((f) => '#' + f.clip + ' ' + f.error).join('; ');
      log(msg, 'partial');
      if (!outputs.length) throw Error(msg);
      report({ error: msg });
    }
    report({ phase: 'Сборка видео' });
    log('Экспорт в ' + exportSession.folder, 'export.start');
    const videos = await delivery.publish(j, exportSession, sources, signal, file => published.push(file), (text, quiet) => { report({ phase: text }); if (!quiet) log(text, 'export.start'); });
    summary.videos = videos.map(file => path.basename(file));
    summary.map = exportSession.map;
    log('Готово MP4: ' + videos.length, 'export.complete');
    const extras=await tracks.publish(j,exportSession,sources,videos,signal);
    summary.tracks=extras.map(file=>path.relative(exportSession.folder,file));
    if(!failed.length&&!j.keepCapture&&!summary.retainCapture&&!signal.aborted){
      try{await tracks.release(exportSession,sources)}
      catch(e){log('Не удалось очистить временные файлы: '+e.message,'cleanup.warning')}
    }
    summary.status = failed.length ? 'PARTIAL' : 'COMPLETED';
    return [...videos, ...extras];
  } catch (e) {
    summary.completed = outputs.filter((f) => path.basename(f) === 'FragFrame.mp4').length;
    summary.failed = failed;
    summary.status = signal.aborted ? 'STOPPED' : 'FAILED';
    summary.error = e.message;
    // Готовые клипы не пропадают при остановке: они попадают в папку результата
    const saved = await delivery.rescue(exportSession, sources, published, j.fps).catch(() => false);
    if (saved) log('Готовые клипы сохранены: ' + exportSession.folder, 'export.rescued');
    if (saved && !sources.some((s) => s.overlay || s.sidecars?.length)) {
      await tracks.release(exportSession, sources).catch(() => {});
      outputs.length = 0;
    }
    report({ lastStage, outputs: [...published, ...outputs], failedClips: j.clips.length - summary.completed });
    throw e;
  } finally {
    // Остановка или ошибка: недописанные исходники не должны оставаться на диске
    if (!j.keepCapture && !summary.retainCapture) await leftovers.dropRun(root).catch(() => {});
    // Копия демки весит сотни мегабайт, папка карты состоит из ссылок на файлы Steam
    await olddemo.clean(oldRoot).catch((e) => log('Копия демки не удалена: ' + e.message, 'cleanup.warning'));
    if (workshopKey) await workshop.clean(workshopRoot).catch((e) => log('Копия демки не удалена: ' + e.message, 'cleanup.warning'));
    try {
      fs.writeFileSync(
        path.join(root, 'summary.json'),
        JSON.stringify(
          {
            ...summary,
            lastStage,
            lastTick: stageTick,
            pid: gamePid,
            finishedAt: new Date().toISOString(),
            durationMs: Date.now() - t0,
          },
          null,
          2,
        ),
      );
    } catch {}
  }
}
// Перемотка с проверкой: CS2 1.42 после demo_gototick сама делает ещё одну перемотку на тик назад и снимается с паузы.
// Ждём, пока игра дважды подряд сообщит паузу на одном и том же тике не позже limit.
async function holdSeek({ tick, limit, send, status, wait, log = () => {}, tries = 4 }) {
  for (let k = 1; k <= tries; k++) {
    send('demo_pause');
    send('demo_gototick ' + tick);
    const deadline = Date.now() + 30000;
    let last = null,
      stable = 0;
    while (Date.now() < deadline) {
      const s = await status();
      if (!s || !s.playing) {
        await wait(100);
        continue;
      }
      // Netcon can miss the exact tick, especially during the automatic second seek.
      // Pause immediately in the safe pre-roll interval. A late reply must never arm the timeline.
      const near = s.tick >= tick - 8 && s.tick <= limit;
      if (near && !s.paused) send('demo_pause');
      stable = near && s.paused && last?.paused && s.tick === last.tick ? stable + 1 : 0;
      if (stable >= 2) return s;
      if (s.tick > limit && last && s.tick >= last.tick && last.tick > limit) break;
      last = s;
      await wait(near && s.paused ? 200 : 50);
    }
    log(
      'Не удалось удержать паузу у тика ' + tick + ' (тик ' + (last?.tick ?? '?') + '), попытка ' + k + ' из ' + tries,
      'seek.retry',
    );
  }
  throw Error('CS2 не удержала паузу после перемотки к тику ' + tick);
}
// Первая перемотка после запуска CS2 иногда оставляет оружие без скина и наклеек, и он не появляется, пока игра
// не покажет другое место демки. Поэтому до первого клипа ненадолго включаем другой момент.
function scriptReady(lines) {
  return lines.some(line=>line.endsWith('FRAGFRAME_SCRIPT_READY') && !line.includes('echo '));
}
async function warmSkins(start, { seek, send, wait, log = () => {}, ms = 3000 }) {
  const tick = Math.max(64, Math.round(start / 3));
  try {
    log('Готовим скины оружия: показываем тик ' + tick, 'skins.warm');
    await seek(tick, tick + 200);
    send('demo_resume');
    await wait(ms);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    log('Подготовка скинов пропущена: ' + e.message);
  }
  send('demo_pause');
}
// Что не готово к моменту старта записи. Строки консоли идут по порядку: всё, что было до _START, уже получено.
function startProblem(lines, marker, needPov, boundary = '_START') {
  const st = lines.lastIndexOf(marker + boundary),
    pl = lines.lastIndexOf(marker + '_PLAYER');
  if (pl < 0 || pl > st) return 'Игрок не был выбран до начала записи';
  const active = lines
    .slice(pl, st)
    .filter((l) => /^mirv_pov (enabled|disabled)\b/.test(l))
    .at(-1);
  if (needPov && !active?.startsWith('mirv_pov enabled')) return 'HUD от первого лица не включился до начала записи';
  for (const l of lines.slice(st + 1)) {
    if (l === marker + '_END') break;
    if (needPov && l.startsWith('mirv_pov disabled')) return 'POV отключён во время записи';
    if (l.startsWith(marker + '_POV_STATE ')) {
      const match = /mode=(\d+) target=(\d+) want=(\d+)/.exec(l);
      if (!match || match[1] !== '2' || match[2] !== match[3])
        return 'Камера потеряла выбранного игрока во время записи';
    }
  }
  return '';
}
// HLAE -noGui still shows a diagnostic dialog when CreateProcess fails.
// Keep that dialog visible. A normal loader may exit before CS2 starts listening.
function launchProblem(list, exitCode) {
  if (/\bcs2\.exe\b/i.test(list)) return '';
  const faceit = /\bfaceit(?:client|ac)\.exe\b/i.test(list);
  return (
    'CS2 не запустилась через HLAE.' +
    (exitCode != null ? ' Код выхода ' + exitCode + '.' : '') +
    (faceit
      ? ' Открыт FACEIT. Для офлайн-просмотра заверши сессию FACEIT, закрой клиент и античит через их меню.'
      : '') +
    (/\bsteam\.exe\b/i.test(list) ? '' : ' Steam не запущен: открой его и войди в аккаунт.') +
    ' Проверь сообщение HLAE, путь к cs2.exe и вход в Steam.'
  );
}
async function connectGame(child, port, wait, signal) {
  let error;
  child.once('error', (e) => {
    error = e;
  });
  const started = Date.now();
  let nextCheck = started + 15000;
  while (Date.now() - started < 120000) {
    signal?.throwIfAborted();
    if (error) throw error;
    const socket = await new Promise((resolve) => {
      const s = net.connect(port, '127.0.0.1');
      const failed = () => {
        s.destroy();
        resolve(null);
      };
      s.once('error', failed);
      s.setTimeout(800, failed);
      s.once('connect', () => {
        s.setTimeout(0);
        s.off('timeout', failed);
        s.off('error', failed);
        resolve(s);
      });
    });
    if (socket) return socket;
    if (Date.now() >= nextCheck) {
      const list = await exec('tasklist.exe', ['/FO', 'CSV', '/NH'], signal).catch(() => '');
      if (list) {
        const issue = launchProblem(list, child.exitCode);
        if (issue) throw Object.assign(Error(issue), { relaunch: child.exitCode != null && !/FACEIT/.test(issue) });
      }
      nextCheck = Date.now() + 10000;
    }
    await wait(1000);
  }
  throw Error('CS2 не открыла локальную консоль за 120 с. Проверь окно HLAE и журнал запуска.');
}
async function preview(j, log = () => {}) {
  if (
    !j.game ||
    !j.hlae ||
    !fs.existsSync(j.game) ||
    !fs.existsSync(j.hlae) ||
    !fs.existsSync(j.demo) ||
    path.extname(j.demo).toLowerCase() !== '.dem'
  )
    throw Error('Проверь пути CS2, HLAE и демки');
  if (
    !/^\d{17}$/.test(j.player) ||
    !Number.isSafeInteger(j.start) ||
    !Number.isSafeInteger(j.end) ||
    j.start < 128 ||
    j.end <= j.start
  )
    throw Error('Некорректный момент');
  quote(j.demo);
  validateCapture(j);
  olddemo.assertPlayable(j.demo);
  const needPov = wantsPov(j);
  const workshopKey = workshop.forDemo(j.workshopMap, j.map);
  const hook = needPov || workshopKey || scene.needed(j) ? pov.install(j.hlae) : path.join(path.dirname(j.hlae), 'x64', 'AfxHookSource2.dll');
  if (!fs.existsSync(hook)) throw Error('AfxHookSource2.dll отсутствует');
  if (scene.snow(j) > 0) snow.install(j.hlae);
  if (/cs2\.exe/i.test(await exec('tasklist.exe', ['/FI', 'IMAGENAME eq cs2.exe', '/NH'])))
    throw Error('Закрой CS2 перед просмотром');
  const server = net.createServer();
  await new Promise((r, x) => {
    server.once('error', x);
    server.listen(0, '127.0.0.1', r);
  });
  const port = server.address().port;
  await new Promise((r) => server.close(r));
  const previewDir = path.join(require('node:os').tmpdir(), 'FragFrameStudio', 'preview');
  const usrDir = path.join(previewDir, 'usrlocalcsgo');
  await fsp.mkdir(usrDir, { recursive: true });
  seedGraphics(usrDir, j.resolution, log);
  let playDemo = (
    await olddemo.prepare(j.demo, path.join(previewDir, 'olddemo'), {
      progress: (p) => log('Старая демка: перевожу в формат новой CS2 · ' + p + '%'),
    })
  ).demo;
  const addonArgs = [];
  if (workshopKey) {
    const m = await workshop.prepare({ demo: playDemo, game: j.game, key: workshopKey }, path.join(previewDir, 'workshop'));
    playDemo = m.demo;
    addonArgs.push('-addEnv', 'FRAGFRAME_ADDON=' + m.addon);
  } else await workshop.clean(path.join(previewDir, 'workshop')).catch(() => {});
  const [width, height] = j.resolution.split('x');
  const rsArgs = reshade.needed(j) ? reshade.prepare({ ...j, realTime: true }, path.join(previewDir, 'reshade')).args : [];
  const child = cp.spawn(
    j.hlae,
    [
      '-customLoader',
      '-noGui',
      '-autoStart',
      '-noConfig',
      '-afxDisableSteamStorage',
      '-hookDllPath',
      hook,
      ...rsArgs,
      '-programPath',
      j.game,
      '-cmdLine',
      `-steam -insecure -novid -sw -width ${width} -height ${height} -console -netconport ${port} +sv_lan 1 +demo_ui_mode 0`,
      '-addEnv',
      'SteamClientLaunch=1',
      '-addEnv',
      'SteamGameId=730',
      '-addEnv',
      'SteamAppId=730',
      '-addEnv',
      'USRLOCALCSGO=' + usrDir,
      ...addonArgs,
    ],
    { cwd: path.dirname(j.hlae), windowsHide: false, stdio: 'ignore' },
  );
  const socket = await connectGame(child, port, delay);
  let lines = [],
    tail = '',
    closed = false;
  socket.on('error', () => (closed = true));
  socket.on('close', () => (closed = true));
  socket.on('data', (b) => {
    tail += b.toString();
    let a = tail.split(/\r?\n/);
    tail = a.pop();
    lines.push(...a.map((x) => x.trim()));
    if (lines.length > 10000) lines = lines.slice(-5000);
  });
  const send = (x) => {
    if (closed) throw Error('CS2 отключился');
    socket.write(x + '\n');
  };
  try {
    const until = async (pred, ms, message) => {
      const end = Date.now() + ms;
      while (Date.now() < end && !closed) {
        if (await pred()) return;
        await delay(100);
      }
      throw Error(message);
    };
    send('mirv_script_load ' + quote(path.join(__dirname, 'fragframe_spec.js')));
    let retryAt=Date.now()+15000;
    await until(() => {
      if(scriptReady(lines))return true;
      if(Date.now()>=retryAt){
        send('mirv_script_load ' + quote(path.join(__dirname, 'fragframe_spec.js')));
        retryAt=Infinity;
      }
      return false;
    }, 180000, 'Скрипт POV не загружен');
    const status = async () => {
      const m = 'FRAGFRAME_' + crypto.randomBytes(6).toString('hex');
      send('fragframe_status ' + m);
      const read=()=>lines.find(l=>l.includes(m+'_STATUS ')&&!l.includes('echo '));
      await until(read, 30000, 'CS2 не ответила на запрос состояния');
      const [, pl, pa, t] = read().slice(read().indexOf(m)).split(/\s+/);
      return { playing: pl === '1', paused: pa === '1', tick: Number(t) };
    };
    send('demo_ui_mode 0');
    environment(send, j, false);
    if (hook === pov.file(j.hlae)) mutedAvatars(send);
    send('playdemo ' + quote(playDemo));
    await until(
      async () => {
        const r = await status();
        return r.playing && r.tick > 0;
      },
      180000,
      'Не началось воспроизведение',
    );
    await waitForDemoFrames(send,status,delay);
    environment(send, j, rsArgs.length);
    lockDemo(send, j);
    if (j.skins) {
      try {
        send(demotools.loadCommand(require('./skin-loadout.cjs').prepare(j)));
        await waitForSkins(lines, delay);
        log('DemoTools2 готов к просмотру');
      } catch (e) {
        throw Error('Скины недоступны: ' + e.message);
      }
    }
    const marker = 'FRAGFRAME_' + crypto.randomBytes(8).toString('hex');
    const plan = planClip(j, j.player, marker, j.captureFps, {
      preview: true,
      warmup: j.renderWarmupTicks,
      pov: needPov,
      color: j.povHudColor,
      hideChat: !!j.clearChat,
    });
    send('mirv_cmd clear; host_framerate 0');
    await warmSkins(j.start, { seek: (tick, limit) => holdSeek({ tick, limit, send, status, wait: delay, log }), send, wait: delay, log });
    await holdSeek({ tick: plan.seek, limit: plan.actions[0].tick - 4, send, status, wait: delay, log });
    environment(send, j, rsArgs.length);
    lockDemo(send, j);
    for (const cmd of [...mandatoryCommands(j.hud), ...visualCommands(j), ...(needPov ? povCommands(j).slice(1) : [])])
      send(cmd);
    send('mirv_cmd enabled 1');
    for (const cmd of schedule({
      actions: plan.actions.filter((a) => a.tick < j.start && !a.cmd.startsWith('host_framerate')),
    }))
      send(cmd);
    if (j.pausePreview) send('mirv_cmd addAtTick ' + j.end + ' "demo_pause"');
    send('demo_resume');
    await until(
      () => lines.includes(marker + '_SETUP') || lines.includes(marker + '_PLAYER_NOT_FOUND'),
      90000,
      'Тайм-аут подготовки предпросмотра',
    );
    const problem = startProblem(lines, marker, needPov, '_SETUP');
    if (problem) throw Error(problem);
    log('Preview POV confirmed');
  } catch (error) {
    if (!closed) socket.write('mirv_cmd clear; fragframe_spec 0; '+(needPov?'mirv_pov 0; ':'')+'quit\n');
    throw error;
  } finally {
    socket.end();
  }
}
function seedGraphics(usrDir, resolution, log) {
  try {
    const ok = require('./graphics.cjs').prepare(usrDir, resolution);
    log(ok ? 'Графика CS2: высокое качество для записи' : 'Графика CS2: автоматический выбор игры', 'graphics');
  } catch (e) {
    log('Графика CS2: автоматический выбор игры · ' + e.message, 'graphics');
  }
}
// CS2 подгоняет окно под рабочий стол: на экране 1440x1080 вместо 1920x1440 писалось 1440x1080.
// Хук растягивает само окно, режим экрана не меняется.
async function gameWindow({ send, lines, resolution, log = () => {}, wait, ms = 6000 }) {
  const [w, h] = resolution.split('x');
  const want = `mirv_fragframe_window ${w} ${h}`;
  const old = lines().length;
  send(want);
  let last = '';
  for (const end = Date.now() + ms; Date.now() < end; ) {
    await wait(100);
    const now = lines();
    last = now.slice(now.length < old ? 0 : old).filter((l) => /^mirv_fragframe_window \d+ \d+$/.test(l)).at(-1) || last;
    if (last === want) {
      log('Окно CS2: ' + resolution, 'window.ready');
      return true;
    }
  }
  // Итоговый размер кадра всё равно проверит checkSize
  log('Окно CS2 не приняло размер ' + resolution + (last ? ', сейчас ' + last.split(' ').slice(1).join('x') : ''), 'window.warning');
  return false;
}
// До playdemo: картинка берётся, когда игра впервые показывает игрока
function mutedAvatars(send, log = () => {}) {
  try {
    const list = require('./avatars.cjs').muted();
    for (const a of list) send('mirv_fragframe_avatar ' + a.id + ' ' + quote(a.file));
    if (list.length) log('Аватарки игроков в муте: ' + list.length);
  } catch (e) {
    log('Аватарки игроков в муте недоступны: ' + e.message);
  }
}
function environment(send, o, loaded) {
  for (const cmd of visualCommands(o))
    if (/^(mirv_sky |mirv_colors |mirv_deathmsg filter |mirv_pov_killfeed_only |mirv_panorama |cl_radar_|cl_hud_radar_|cl_drawhud_force_radar |mirv_fragframe_|mirv_cvar_unhide_all$|cl_sanitize_muted_players |r_world_wind_strength )/.test(cmd)) send(cmd);
  if (loaded) send('mirv_reshade enabled ' + Number(reshade.needed(o)));
}
function lockDemo(send, o) {
  if (!/^\d{17}$/.test(String(o.player))) throw Error('Не указан SteamID64 камеры');
  send('fragframe_spec ' + o.player);
  if (wantsPov(o)) {
    send('mirv_pov_hud_color ' + ((o.povHudColor ?? 8) > 0 ? 'setting' : 'player'));
    send('cl_hud_color ' + (o.povHudColor ?? 8));
    send('mirv_pov 1');
  }
}
// The first playing status can be tick 1 with a paused world and no live
// render window. DemoTools needs the renderer and player entities to be active.
async function waitForDemoFrames(send,status,wait) {
  const deadline=Date.now()+45000;
  let previous=-1, resumed=false;
  while(Date.now()<deadline){
    const s=await status();
    if(s?.playing){
      if(s.paused&&!resumed){send('demo_resume');resumed=true;}
      if(!s.paused && s.tick>=96 && previous>=0 && s.tick>previous)return;
      previous=s.tick;
    }
    await wait(250);
  }
  throw Error('CS2 не начала воспроизводить кадры демки');
}
async function waitForSkins(lines, wait) {
  for (let n = 0; n < 200; n++) {
    // The in-app loadout works even if the optional Insert menu is unavailable.
    if (lines.some((l) => l.includes('[DemoTools2] ready - play a demo'))) return;
    await wait(150);
  }
  throw Error('DemoTools2 не подтвердил готовность');
}
// A slow render can be healthy for hours. Limit time without progress instead.
function watchPlayback(start) {
  let changed = start,
    last = -1,
    resumes = 0;
  return (s, now, end) => {
    if (s && s.playing && s.tick > last) {
      last = s.tick;
      changed = now;
      resumes = 0;
    }
    if (s && s.tick > end + 4) throw Error('Пропущен тик завершения записи');
    if (now - changed > 60000) throw Error('Нет продвижения демки 60 с на тике ' + last);
    if (!s?.playing || !s.paused || s.tick >= end) return false;
    if (++resumes > 2) throw Error('Повторная остановка демки на тике ' + last);
    return true;
  };
}
module.exports = {
  pickEncoder,
  waitGameClosed,
  waitForDemoFrames,
  waitForSkins,
  launchProblem,
  watchPlayback,
  gameWindow,
  lockDemo,
  environment,
  holdSeek,
  startProblem,
  encodeViewmodel,
  probe,
  watermarkFilter,
  killerFilter,
  scriptReady,
  waitClosed,
  run,
  validate,
  quote,
  encode,
  verifyOutput,
  preview,
  clipOptions,
};
