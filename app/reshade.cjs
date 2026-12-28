'use strict';
// ReShade для записи: официальный ReShade 6.8.0 с полной поддержкой аддонов (BSD-3, crosire) + ReShade_advancedfx 1.4.1
// (MIT, advancedfx): глубина и эффекты до HUD. Внедряется HLAE вторым DLL (-hookDllPath), рабочая папка задаётся
// переменной RESHADE_BASE_PATH_OVERRIDE — папка игры не меняется. Эффекты — собственный шейдер reshade/FragFrame.fx.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const VERSION = '6.8.0',
  ADDON_VERSION = '1.4.1';
const DLL_SHA256 = '0cee63f9c9f13f3ac909c5b4903f4dbb4b719a7ab3b4f13b0deaf83c814b94f7',
  ADDON_SHA256 = '3b2e7c9f751551de75afb94a69bb5ee972380afc797fb196e9cd281113b70e74';
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const source = () =>
  [
    process.resourcesPath && path.join(process.resourcesPath, 'reshade'),
    path.join(__dirname, '..', 'third_party', 'reshade'),
  ].find((d) => d && fs.existsSync(path.join(d, 'ReShade64.dll'))) || '';
const defDir = () => path.join(process.env.LOCALAPPDATA || require('os').tmpdir(), 'FragFrameStudio', 'reshade');
const DOF = { off: 0, soft: 1, universal: 2, strong: 3 };
const hex = (c, name = 'Цвет тумана') => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(c || ''));
  if (!m) throw Error(name + ': #RRGGBB');
  return [0, 2, 4].map((i) => (parseInt(m[1].slice(i, i + 2), 16) / 255).toFixed(6)).join(',');
};
const num = (v, lo, hi, name) => {
  v = Number(v);
  if (!Number.isFinite(v) || v < lo || v > hi) throw Error(name + ': от ' + lo + ' до ' + hi);
  return v;
};

function needed(o) {
  return (
    !!o &&
    o.reshade !== false &&
    (o.bloom > 0 ||
      !!o.fogEnabled ||
      (!!o.rainEnabled && o.rainKind !== 'snow') ||
      !!o.worldColorEnabled ||
      !!o.wetEnabled ||
      !!o.lightningEnabled ||
      (o.dof && o.dof !== 'off'))
  );
}
function validate(o) {
  if (o.bloom !== undefined && (!Number.isFinite(o.bloom) || o.bloom < 0 || o.bloom > 2))
    throw Error('Bloom: от 0 до 2');
  if (o.dof !== undefined && !(o.dof in DOF)) throw Error('DOF: off/soft/universal/strong');
  if (o.fogEnabled) {
    hex(o.fogColor);
    num(o.fogStart, 0, 20000, 'Туман: начало');
    num(o.fogEnd, 1, 20000, 'Туман: конец');
    num(o.fogOpacity, 0, 1, 'Туман: плотность');
    if (o.fogEnd <= o.fogStart) throw Error('Туман: конец дальше начала');
  }
  if (o.worldColorEnabled) {
    hex(o.worldColor ?? '#f0f0f0', 'Цвет мира');
    num(o.worldColorIntensity ?? 1, 0, 1, 'Интенсивность цвета мира');
  }
  if (o.rainKind !== undefined && !['rain', 'snow'].includes(o.rainKind)) throw Error('Частицы: дождь или снег');
  if (o.weaponRain !== undefined) num(o.weaponRain, 0, 2.5, 'Интенсивность дождя на поверхностях');
  if (o.rainEnabled && o.rainKind !== 'snow') num(o.rainIntensity, 0, 3, 'Дождь');
  if (o.wetEnabled) {
    num(o.wetCoverage, 0, 1, 'Влажность: покрытие');
    num(o.wetSpeed, 0, 3, 'Влажность: скорость');
  }
  if (o.lightningEnabled) {
    num(o.lightningIntensity, 0, 8, 'Молнии: яркость');
    num(o.lightningInterval, 1, 60, 'Молнии: интервал');
  }
  return true;
}
function presetIni(o) {
  validate(o);
  const b = (x) => (x ? '1' : '0'),
    f = (x) => Number(x).toFixed(6);
  return [
    'Techniques=FragFrame@FragFrame.fx',
    'TechniqueSorting=FragFrame@FragFrame.fx',
    '',
    '[FragFrame.fx]',
    // Просмотр в игре идёт в реальном времени, запись — с частотой захвата
    'FF_FrameMs=' + f(o.realTime || !o.captureFps ? 0 : 1000 / o.captureFps),
    'FF_FogOn=' + b(o.fogEnabled),
    'FF_FogColor=' + hex(o.fogColor || '#ffffff'),
    'FF_FogStart=' + f(o.fogStart ?? 100),
    'FF_FogEnd=' + f(o.fogEnd ?? 1000),
    'FF_FogOpacity=' + f(o.fogOpacity ?? 0.4),
    'FF_WorldOn=' + b(o.worldColorEnabled),
    'FF_WorldColor=' + hex(o.worldColor || '#f0f0f0'),
    'FF_WorldIntensity=' + f(o.worldColorIntensity ?? 1),
    'FF_RainOn=' + b(o.rainEnabled && o.rainKind !== 'snow'),
    'FF_RainIntensity=' + f(o.rainIntensity ?? 1.25),
    'FF_WetOn=' + b(o.wetEnabled),
    'FF_WetCoverage=' + f(o.wetCoverage ?? 0.9),
    'FF_WetRain=' + f((o.weaponRain ?? 1.25) / 1.25),
    'FF_WetSpeed=' + f(o.wetSpeed ?? 1.25),
    'FF_LightningOn=' + b(o.lightningEnabled),
    'FF_LightningIntensity=' + f(o.lightningIntensity ?? 2),
    'FF_LightningInterval=' + f(o.lightningInterval ?? 9),
    'FF_Bloom=' + f(o.bloom ?? 0),
    'FF_DofMode=' + DOF[o.dof || 'off'],
    'FF_DofNear=' + b(o.dofNear),
    '',
  ].join('\r\n');
}
const reshadeIni = () =>
  [
    '[GENERAL]',
    'EffectSearchPaths=.\\Shaders',
    'TextureSearchPaths=.\\Textures',
    'PresetPath=.\\FragFrame.ini',
    'PreprocessorDefinitions=RESHADE_DEPTH_INPUT_IS_REVERSED=0,RESHADE_DEPTH_LINEARIZATION_FAR_PLANE=255',
    'PerformanceMode=0',
    'SkipLoadingDisabledEffects=1',
    'NoReloadOnInit=0',
    '',
    '[ADDON]',
    'DisabledAddons=Generic Depth',
    '',
    '[OVERLAY]',
    'TutorialProgress=4',
    'ShowClock=0',
    'ShowFPS=0',
    'ShowFrameTime=0',
    '',
    '[INPUT]',
    'KeyOverlay=36,0,0,0',
    'KeyEffects=0,0,0,0',
    '',
    '[LOG]',
    'Level=3',
    '',
  ].join('\r\n');

function status() {
  const s = source();
  if (!s) return { ok: false, error: 'ReShade не встроен в эту сборку' };
  try {
    if (
      sha(path.join(s, 'ReShade64.dll')) !== DLL_SHA256 ||
      sha(path.join(s, 'ReShade_advancedfx.addon')) !== ADDON_SHA256
    )
      return { ok: false, error: 'Контрольная сумма ReShade не совпала' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
  return { ok: true, version: VERSION, addon: ADDON_VERSION };
}
// Готовит папку ReShade с настройками для набора опций; возвращает аргументы HLAE
function prepare(o, dir = defDir()) {
  const st = status();
  if (!st.ok) throw Error(st.error);
  const s = source();
  fs.mkdirSync(path.join(dir, 'Shaders'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Textures'), { recursive: true });
  for (const [from, to] of [
    ['ReShade64.dll', 'dxgi.dll'],
    ['ReShade_advancedfx.addon', 'ReShade_advancedfx.addon'],
  ]) {
    const dst = path.join(dir, to);
    if (!fs.existsSync(dst) || sha(dst) !== sha(path.join(s, from))) fs.copyFileSync(path.join(s, from), dst);
  }
  for (const l of ['LICENSE-ReShade.txt', 'LICENSE-ReShade_advancedfx.txt'])
    if (fs.existsSync(path.join(s, l))) fs.copyFileSync(path.join(s, l), path.join(dir, l));
  fs.copyFileSync(path.join(__dirname, 'reshade', 'FragFrame.fx'), path.join(dir, 'Shaders', 'FragFrame.fx'));
  fs.writeFileSync(path.join(dir, 'ReShade.ini'), reshadeIni());
  fs.writeFileSync(path.join(dir, 'FragFrame.ini'), presetIni(o));
  try {
    fs.rmSync(path.join(dir, 'ReShade.log'), { force: true });
  } catch {}
  return { dir, args: ['-hookDllPath', path.join(dir, 'dxgi.dll'), '-addEnv', 'RESHADE_BASE_PATH_OVERRIDE=' + dir] };
}
// Ошибки компиляции/загрузки из ReShade.log (для журнала задания)
function logErrors(dir = defDir()) {
  try {
    return fs
      .readFileSync(path.join(dir, 'ReShade.log'), 'utf8')
      .split(/\r?\n/)
      .filter((l) => /\| (ERROR|WARN) \|/.test(l) || /error X\d+|failed to compile/i.test(l))
      .slice(-15);
  } catch {
    return [];
  }
}
function sessions(options) {
  const out = [];
  for (const [i, o] of options.entries()) {
    const preset = needed(o) ? o : null,
      key = preset ? presetIni(o) : '';
    const radar = require('./radar.cjs').commands(o).join('|');
    const prev = out.at(-1);
    if (!prev || !!options[i-1].skins !== !!o.skins || prev.radar !== radar || (key && prev.key && prev.key !== key)) out.push({ first: i, end: i + 1, key, preset, radar });
    else {
      prev.end = i + 1;
      if (key && !prev.key) Object.assign(prev, { key, preset });
    }
  }
  return out;
}
function assertReady(dir) {
  const log = fs.readFileSync(path.join(dir, 'ReShade.log'), 'utf8');
  if (
    !/Registered add-on "ReShade_advancedfx"/i.test(log) ||
    !/Successfully compiled .*FragFrame\.fx/i.test(log) ||
    /error X\d+|failed to compile/i.test(log)
  )
    throw Error('ReShade: нет подтверждения аддона или шейдера. ' + logErrors(dir).join(' '));
}
module.exports = {
  sessions,
  assertReady,
  needed,
  validate,
  presetIni,
  reshadeIni,
  status,
  prepare,
  logErrors,
  VERSION,
  ADDON_VERSION,
  DOF,
};
