'use strict';
const stream = require('./stream.cjs');
const materials = require('./materials.cjs'),
  scene = require('./scene.cjs'),
  workshop = require('./workshop.cjs');
const defaults = {
  ...materials.defaults,
  ...scene.defaults,
  bloom: 0,
  ...require('./grade.cjs').DEFAULTS,
  showAssists: true,
  compactHud: false,
  panoramaNoBlur: false,
  panoramaNoTextShadow: false,
  recordViewmodel: false,
  nadeCam: false,
  nadeCamDistance: 120,
  nadeCamHeight: 25,
  nadeCamSmooth: 0.3,
  nadeCamFov: 90,
  renderWarmupTicks: 192,
  trueView: false,
  fps: 60,
  captureFps: 900,
  resolution: '1920x1440',
  stretch169: false,
  encoder: 'nvenc',
  crf: 8,
  qualityCpu: 8,
  qualityNvenc: 8,
  keepCapture: false,
  hud: true,
  skyColorEnabled: true,
  skyColor: '#85cfff',
  skyCloudsColor: '#ffffff',
  disableClouds: true,
  skyMaterial: '',
  smokeColorEnabled: false,
  smokeColorT: '#a7a19a',
  smokeColorCt: '#9ea9b8',
  xrayColorEnabled: false,
  xrayColorT: '#f29423',
  xrayColorCt: '#378ef0',
  exposure: 1,
  recordAudio: true,
  combine: true,
  hudMode: '',
  showXray: false,
  deathNoticeEnabled: false,
  deathNoticeSeconds: 6,
  recordVoices: false,
  separateVoices: false, // голоса второй звуковой дорожкой, для всего задания
  workshopMap: '', // '<карта демки>:<id>/<карта>', для всего задания
  fov: 0,
  overrideCfgEnabled: false,
  overrideCfg: '',
  killfeedColorEnabled: false,
  killfeedT: '#eabe54',
  killfeedCt: '#6f9ce6',
  killfeedStyleEnabled: false,
  kfBg: '#000000',
  kfBgAlpha: 40,
  kfLocalBg: '#000000',
  kfLocalBgAlpha: 91,
  kfBorder: '#e10000',
  kfBorderAlpha: 100,
  killfeedHighlight: true,
  killfeedOnlyPlayer: true,
  clearChat: true,
  radarMode: 'player',
  radarScale: 0.4,
  radarHudScale: 1,
  radarRotate: true,
  radarCentered: false,
  povHud: true,
  skins: false,
  povVoice: 'team',
  povRadio: true,
  povRoundDamage: true,
  povKillReward: true,
  povDeathFeedback: true,
  povDamageDirection: true,
  povDeafen: true,
  povMvpMusic: true,
  povPickup: true,
  povSoundCircle: true,
  povHighlight: false,
  povBuymenu: false,
  povScoreboard: false,
  povHudColor: 8,
  viewmodelEnabled: false,
  vmX: 1,
  vmY: 1,
  vmZ: -1,
  vmFov: 68,
  vmHand: 0,
  noflash: 0,
  fovHandleZoom: true,
  recordDepth: false,
  playerNames: {},
  inputOverlay: false,
  overlayExtras: 'pressed',
  overlayColor: '#ff0000',
  overlayScale: 2,
  dof: 'off',
  dofNear: false,
  fogEnabled: false,
  fogColor: '#ffffff',
  fogStart: 100,
  fogEnd: 1000,
  fogOpacity: 0.4,
  rainEnabled: false,
  rainKind: 'rain',
  worldColorEnabled: false,
  worldColor: '#f0f0f0',
  worldColorIntensity: 1,
  rainIntensity: 1.25,
  wetEnabled: false,
  wetCoverage: 0.9,
  wetSpeed: 1.25,
  lightningEnabled: false,
  lightningIntensity: 2,
  lightningInterval: 9,
};
const keys = Object.keys(defaults);
const POV_FLAGS = [
  'povHud',
  'skins',
  'povRadio',
  'povRoundDamage',
  'povKillReward',
  'povDeathFeedback',
  'povDamageDirection',
  'povDeafen',
  'povMvpMusic',
  'povPickup',
  'povSoundCircle',
  'povHighlight',
  'povBuymenu',
  'povScoreboard',
];
// Переключатели mirv_pov (WangChuDi/advancedfx): задаются до `mirv_pov 1`, т.к. часть применяется только при включении
const POV_FEATURES = [
  ['povRadio', 'radio'],
  ['povRoundDamage', 'round_damage'],
  ['povKillReward', 'killreward'],
  ['povDamageDirection', 'damage_direction'],
  ['povDeafen', 'deafen'],
  ['povMvpMusic', 'mvp_music'],
  ['povPickup', 'pickupprompt'],
  ['povSoundCircle', 'soundcircle'],
  ['povHighlight', 'hud_target_highlight'],
];
function povCommands(j) {
  validateCapture(j);
  const v = (k) => (j[k] === undefined ? defaults[k] : j[k]);
  return [
    'mirv_pov 0',
    ...POV_FEATURES.map(([k, f]) => 'mirv_pov_debug_feature ' + f + ' ' + Number(v(k))),
    'mirv_pov_death_feedback ' + Number(v('povDeathFeedback')),
    'mirv_pov_buymenu ' + Number(v('povBuymenu')),
    'mirv_pov_hud_color ' + (v('povHudColor') > 0 ? 'setting' : 'player'),
    'mirv_pov_scoreboard ' + Number(v('povScoreboard')),
    'mirv_pov_voice ' + (j.recordVoices ? v('povVoice') : 'off'),
  ];
}
// Settings that may differ per fragment. Output fps/resolution/encoder stay job-wide (needed for concat).
const fragmentKeys = [
  ...Object.keys(materials.defaults),
  ...Object.keys(scene.defaults),
  'bloom',
  'hud',
  'hudMode',
  'showXray',
  'deathNoticeEnabled',
  'deathNoticeSeconds',
  'recordAudio',
  'recordVoices',
  'overrideCfgEnabled',
  'overrideCfg',
  'captureFps',
  'exposure',
  'fov',
  'skyColorEnabled',
  'skyColor',
  'skyCloudsColor',
  'disableClouds',
  'skyMaterial',
  'smokeColorEnabled',
  'smokeColorT',
  'smokeColorCt',
  'xrayColorEnabled',
  'xrayColorT',
  'xrayColorCt',
  'killfeedColorEnabled',
  'killfeedT',
  'killfeedCt',
  'killfeedStyleEnabled',
  'kfBg',
  'kfBgAlpha',
  'kfLocalBg',
  'kfLocalBgAlpha',
  'kfBorder',
  'kfBorderAlpha',
  'killfeedHighlight',
  'killfeedOnlyPlayer',
  'clearChat',
  'radarMode',
  'radarScale',
  'radarHudScale',
  'radarRotate',
  'radarCentered',
  'povHud',
  'skins',
  'povVoice',
  'povRadio',
  'povRoundDamage',
  'povKillReward',
  'povDeathFeedback',
  'povDamageDirection',
  'povDeafen',
  'povMvpMusic',
  'povPickup',
  'povSoundCircle',
  'povHighlight',
  'povBuymenu',
  'povScoreboard',
  'povHudColor',
  'viewmodelEnabled',
  'vmX',
  'vmY',
  'vmZ',
  'vmFov',
  'vmHand',
  'noflash',
  'fovHandleZoom',
  'recordDepth',
  'playerNames',
  'dof',
  'dofNear',
  'fogEnabled',
  'fogColor',
  'fogStart',
  'fogEnd',
  'fogOpacity',
  'rainEnabled',
  'rainKind',
  'worldColorEnabled',
  'worldColor',
  'worldColorIntensity',
  'rainIntensity',
  'wetEnabled',
  'wetCoverage',
  'wetSpeed',
  'lightningEnabled',
  'lightningIntensity',
  'lightningInterval',
  'showAssists',
  'compactHud',
  'panoramaNoBlur',
  'panoramaNoTextShadow',
  'recordViewmodel',
  'nadeCam',
  'nadeCamDistance',
  'nadeCamHeight',
  'nadeCamSmooth',
  'nadeCamFov',
  'gradeEnabled',
  'gradeExposure',
  'gradeBrightness',
  'gradeContrast',
  'gradeSaturation',
  'gradeGamma',
  'gradeTemperature',
  'gradeVibrance',
];
const playerNameRe = /^[\p{L}\p{N} _.\-\[\]()|!?+*#@]{1,32}$/u;
const rgba = (c, a) => rgb(c) + ' ' + Math.round(a * 2.55);
function checkPlayerNames(n) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) throw Error('Override игроков: некорректные данные');
  const e = Object.entries(n);
  if (e.length > 20) throw Error('Override игроков: не больше 20 игроков');
  for (const [id, name] of e) {
    if (!/^\d{17}$/.test(id)) throw Error('Override игроков: некорректный SteamID');
    if (typeof name !== 'string' || !playerNameRe.test(name)) throw Error('Ник игрока: 1–32 символа, без кавычек и ;');
  }
}
const hudModes = ['demo', 'deathnotices', 'none'];
// '' = legacy: follow the boolean `hud` (true -> full demo HUD, false -> only death notices).
const hudModeOf = (j) => (hudModes.includes(j.hudMode) ? j.hudMode : j.hud === false ? 'deathnotices' : 'demo');
// Commands that would break the recording pipeline, leave the offline session or run arbitrary files.
const cfgBlocked =
  /^(quit|exit|disconnect|connect|retry|reconnect|playdemo|timedemo|demo_\w*|host_\w*|exec\w*|bind\w*|unbind\w*|alias|rcon\w*|record|stop|startmovie|endmovie|writecfg|password|sv_lan|net_\w*|sys_\w*|mirv_streams|mirv_cmd|mirv_script\w*|mirv_exec|fragframe_\w*)$/i;
function parseCfg(text) {
  if (typeof text !== 'string' || text.length > 4000) throw Error('Override CFG: не больше 4000 символов');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'));
  if (lines.length > 64) throw Error('Override CFG: не больше 64 команд');
  lines.forEach((l, i) => {
    if (!/^[a-z_][a-z0-9_]*(?: [a-z0-9_.+\-#]+){0,8}$/i.test(l))
      throw Error('Override CFG, строка ' + (i + 1) + ': только «команда значение», без ; и кавычек');
    if (cfgBlocked.test(l.split(' ')[0]))
      throw Error('Override CFG, строка ' + (i + 1) + ': команда ' + l.split(' ')[0] + ' запрещена');
  });
  return lines;
}
const resolutions = ['1280x720', '1920x1080', '1920x1440', '2560x1440', '3840x2160'];
const rgb = (x) => {
  if (typeof x !== 'string' || !/^#[0-9a-f]{6}$/i.test(x)) throw Error('Цвет должен быть #RRGGBB');
  return x
    .slice(1)
    .match(/../g)
    .map((s) => parseInt(s, 16))
    .join(' ');
};
function validResolution(r) {
  if (typeof r !== 'string' || !/^\d{3,4}x\d{3,4}$/.test(r)) return false;
  return r
    .split('x')
    .map(Number)
    .every((v) => v >= 128 && v <= 7680 && v % 2 === 0);
}
function validateCapture(j) {
  materials.validate(j);
  scene.validate(j);
  if (
    'renderWarmupTicks' in j &&
    !(Number.isSafeInteger(j.renderWarmupTicks) && j.renderWarmupTicks >= 32 && j.renderWarmupTicks <= 640)
  )
    throw Error('Прогрев: 32–640 тиков');
  if ('trueView' in j && typeof j.trueView !== 'boolean') throw Error('TrueView: ожидается да/нет');
  require('./reshade.cjs').validate(j);
  require('./grade.cjs').validate(j);
  if ('povHudColor' in j && !(Number.isSafeInteger(j.povHudColor) && j.povHudColor >= 0 && j.povHudColor <= 10))
    throw Error('Цвет HUD: 0–10');
  for (const k of ['showAssists', 'compactHud', 'panoramaNoBlur', 'panoramaNoTextShadow', 'recordViewmodel', 'nadeCam', 'stretch169'])
    if (k in j && typeof j[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  for (const [k, a, b] of [
    ['nadeCamDistance', 30, 600],
    ['nadeCamHeight', -100, 300],
    ['nadeCamFov', 40, 130],
  ])
    if (k in j && !(Number.isSafeInteger(j[k]) && j[k] >= a && j[k] <= b))
      throw Error('Камера гранат: ' + k + ' ' + a + '…' + b);
  if ('nadeCamSmooth' in j && !(typeof j.nadeCamSmooth === 'number' && j.nadeCamSmooth >= 0 && j.nadeCamSmooth <= 2))
    throw Error('Камера гранат: сглаживание 0…2 с');
  if (
    ![30, 60, 120].includes(j.fps) ||
    ![30, 60, 120, 240, 480, 600, 900, 960, 1200].includes(j.captureFps) ||
    j.captureFps < j.fps ||
    !validResolution(j.resolution)
  )
    throw Error('Некорректные FPS или разрешение');
  if (!Number.isFinite(j.exposure) || j.exposure <= 0 || j.exposure > 3)
    throw Error('Размытие движения: от 0 до 300%');
  for (const k of ['skyColor', 'skyCloudsColor', 'smokeColorT', 'smokeColorCt', 'xrayColorT', 'xrayColorCt']) rgb(j[k]);
  if (
    (j.skyMaterial && !/^materials\/[a-zA-Z0-9_./-]+\.vmat_c$/.test(j.skyMaterial)) ||
    (j.skyMaterial && j.skyMaterial.includes('..'))
  )
    throw Error('Нужен относительный путь materials/... .vmat_c');
  if (!['', ...hudModes].includes(j.hudMode)) throw Error('Неизвестный режим HUD');
  if (j.separateVoices !== undefined && typeof j.separateVoices !== 'boolean') throw Error('Некорректный флаг separateVoices');
  if (j.workshopMap && !workshop.parse(j.workshopMap)) throw Error('Карта из Мастерской: неверное имя');
  for (const k of ['hud', 'showXray', 'deathNoticeEnabled', 'recordVoices', 'overrideCfgEnabled'])
    if (typeof j[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  for (const k of POV_FLAGS) if (j[k] !== undefined && typeof j[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  if (j.povVoice !== undefined && !['team', 'all', 'enemy', 'off'].includes(j.povVoice))
    throw Error('Голоса POV: team, all, enemy или off');
  if (j.radarMode !== undefined && !['player', 'round', 'square', 'off'].includes(j.radarMode))
    throw Error('Радар: круглый, квадратный или выключен');
  for (const [k, a, b] of [['radarScale', 0.25, 1], ['radarHudScale', 0.8, 1.3]])
    if (k in j && !(Number.isFinite(j[k]) && j[k] >= a && j[k] <= b)) throw Error('Радар: масштаб от ' + a + ' до ' + b);
  for (const k of ['radarRotate', 'radarCentered'])
    if (k in j && typeof j[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  if (!Number.isFinite(j.deathNoticeSeconds) || j.deathNoticeSeconds < 1 || j.deathNoticeSeconds > 60)
    throw Error('Длительность death notices: от 1 до 60 сек.');
  if (!Number.isInteger(j.fov) || (j.fov !== 0 && (j.fov < 60 || j.fov > 130)))
    throw Error('FOV: от 60 до 130 (0 — по умолчанию)');
  parseCfg(j.overrideCfg);
  for (const k of [
    'killfeedColorEnabled',
    'killfeedStyleEnabled',
    'killfeedHighlight',
    'killfeedOnlyPlayer',
    'clearChat',
    'viewmodelEnabled',
    'fovHandleZoom',
    'recordDepth',
  ])
    if (typeof j[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  for (const k of ['killfeedT', 'killfeedCt', 'kfBg', 'kfLocalBg', 'kfBorder']) rgb(j[k]);
  for (const k of ['kfBgAlpha', 'kfLocalBgAlpha', 'kfBorderAlpha'])
    if (!Number.isInteger(j[k]) || j[k] < 0 || j[k] > 100) throw Error('Непрозрачность киллфида: 0–100%');
  for (const k of ['vmX', 'vmY', 'vmZ'])
    if (!Number.isFinite(j[k]) || j[k] < -5 || j[k] > 5) throw Error('Смещение оружия: от -5 до 5');
  if (!Number.isFinite(j.vmFov) || j.vmFov < 40 || j.vmFov > 90) throw Error('FOV оружия: от 40 до 90');
  if (![0, 1].includes(j.vmHand)) throw Error('Рука: 0 — правая, 1 — левая');
  if (!Number.isFinite(j.noflash) || j.noflash < 0 || j.noflash > 1) throw Error('Ослабление вспышек: от 0 до 1');
  checkPlayerNames(j.playerNames);
}
function captureCommands(j) {
  validateCapture(j);
  const live = stream.active(j) ? stream.commands(j) : null;
  const store = live ? live.name : 'afxClassic';
  const out = [
    ...(j.anyDepth ? ['mirv_streams remove ffdepth'] : []),
    ...(j.recordDepth ? ['mirv_streams add depth ffdepth'] : []),
    ...(j.anyViewmodel ? ['mirv_streams remove ffviewmodel'] : []),
    ...(j.recordViewmodel ? ['mirv_streams add viewModelMatte ffviewmodel'] : []),
    'cl_demo_predict ' + (j.trueView ? 2 : 0),
    'mirv_streams record screen enabled 1',
    'mirv_streams record fps ' + j.captureFps,
    'mirv_streams record startMovieWav ' + Number(j.recordAudio),
  ];
  if (live) out.push(live.create, live.target);
  if (j.captureFps !== j.fps)
    out.push(
      'mirv_streams settings add sampler FragFrameSampler',
      'mirv_streams settings edit FragFrameSampler settings ' + store,
      'mirv_streams settings edit FragFrameSampler fps ' + j.fps,
      'mirv_streams settings edit FragFrameSampler exposure ' + Math.min(1, j.exposure),
      // Меньше 1 — в кадре остаётся след прошлых кадров, и картинка мутнеет даже при медленном движении
      'mirv_streams settings edit FragFrameSampler strength 1',
      'mirv_streams settings edit afxDefault settings FragFrameSampler',
    );
  else out.push('mirv_streams settings edit afxDefault settings ' + store);
  return [...out, ...materials.commands(j)];
}
function visualCommands(j) {
  validateCapture(j);
  let out = [
    'mp_display_kill_assists ' + Number(j.showAssists !== false),
    ...(j.compactHud || j.anyCompactHud ? ['hud_scaling '+(j.compactHud?'0.75':'1')] : []),
    ...(j.anyPanorama || j.panoramaNoBlur || j.panoramaNoTextShadow
      ? [
          'mirv_cvar_unhide_all',
          'panorama_disable_blur ' + Number(!!j.panoramaNoBlur),
          'panorama_disable_draw_text_shadow ' + Number(!!j.panoramaNoTextShadow),
        ]
      : []),
    'mirv_sky color ' + (j.skyColorEnabled ? rgb(j.skyColor) + ' 255' : 'default'),
    'mirv_sky clouds color ' + (j.skyColorEnabled ? rgb(j.skyCloudsColor) : 'default'),
    'mirv_sky clouds draw ' + Number(!j.disableClouds),
    'mirv_sky material ' + (j.skyMaterial ? '"' + j.skyMaterial + '"' : 'default'),
  ];
  for (const [kind, enabled, t, ct, alpha] of [
    ['smokes', j.smokeColorEnabled, j.smokeColorT, j.smokeColorCt, ''],
    ['glow', j.xrayColorEnabled, j.xrayColorT, j.xrayColorCt, ' 255'],
  ])
    for (const [team, c] of [
      ['t', t],
      ['ct', ct],
    ])
      out.push('mirv_colors ' + kind + ' ' + team + ' ' + (enabled ? rgb(c) + alpha : 'default'));
  const mode = hudModeOf(j);
  out.push(
    ...(mode !== 'none' && mode !== 'deathnotices'
      ? ['cl_hud_color ' + (j.povHudColor ?? defaults.povHudColor), 'hidehud 0']
      : []),
    'cl_drawhud ' + (mode === 'none' ? 0 : 1),
    'cl_draw_only_deathnotices ' + (mode === 'deathnotices' ? 1 : 0),
    'spec_show_xray ' + Number(j.showXray),
    'mirv_deathmsg lifetime ' + (j.deathNoticeEnabled ? j.deathNoticeSeconds : 'default'),
    'tv_listen_voice_indices ' + (j.recordVoices ? -1 : 0),
    'tv_listen_voice_indices_h ' + (j.recordVoices ? -1 : 0),
    'mirv_fov ' + (j.fov || 'default'),
  );
  // The POV hook already resolves the actual observed controller for each death.
  // An explicit highlightId overrides it and loses the border on this CS2 build.
  const nativeLocal = j.povHud && mode === 'demo';
  const kf = (on, c, a) => (on ? rgba(c, a) : 'default');
  out.push(
    'mirv_deathmsg colors t ' + kf(j.killfeedColorEnabled, j.killfeedT, 100),
    'mirv_deathmsg colors ct ' + kf(j.killfeedColorEnabled, j.killfeedCt, 100),
    'mirv_deathmsg colors background ' + kf(j.killfeedStyleEnabled, j.kfBg, j.kfBgAlpha),
    'mirv_deathmsg colors backgroundLocal ' + kf(j.killfeedStyleEnabled, j.kfLocalBg, j.kfLocalBgAlpha),
    'mirv_deathmsg colors border ' +
      (nativeLocal && !j.killfeedHighlight
        ? '0 0 0 0'
        : kf(
            j.killfeedStyleEnabled || nativeLocal,
            j.killfeedStyleEnabled ? j.kfBorder : '#ff1010',
            j.killfeedStyleEnabled ? j.kfBorderAlpha : 100,
          )),
    'mirv_deathmsg localPlayer ' +
      (!nativeLocal && j.killfeedHighlight && /^\d{17}$/.test(String(j.player || '')) ? 'x' + j.player : 'default'),
    'mirv_deathmsg filter clear',
    ...(j.killfeedOnlyPlayer !== false && /^\d{17}$/.test(String(j.player || ''))
      ? [
          'mirv_deathmsg filter add ' +
            ['attackerMatch=!x', 'victimMatch=!x', 'assisterMatch=!x'].map((k) => '"' + k + j.player + '"').join(' ') +
            ' "block=1" "lastRule=1"',
        ]
      : []),
    // В сборке mirv_pov фильтр mirv_deathmsg не действует: строки прячет своя команда хука
    'mirv_pov_killfeed_only ' +
      (j.killfeedOnlyPlayer !== false && /^\d{17}$/.test(String(j.player || '')) ? j.player : 0),
    'tv_nochat ' + Number(j.clearChat),
    ...['HudChat', 'Status'].map((id) => 'mirv_panorama panelStyle panelId=' + id + ' opacity=' + Number(!j.clearChat)),
    // Радар и плеер демки — команды игры (описания из client.dll): круглый как у игрока, без полосы управления демкой
    ...scene.commands(j),
    'demo_ui_mode 0',
    'cl_spec_show_bindings 0',
    // Игрок в муте у владельца программы иначе остаётся без ника и аватарки
    'mirv_cvar_unhide_all',
    'cl_sanitize_muted_players 0',
    ...require('./radar.cjs').commands(j),
    ...(j.viewmodelEnabled
      ? ['mirv_viewmodel set ' + [j.vmX, j.vmY, j.vmZ, j.vmFov, j.vmHand].join(' '), 'mirv_viewmodel enabled 1']
      : ['mirv_viewmodel enabled 0']),
    'mirv_noflash ' + j.noflash,
    'mirv_fov handleZoom enabled ' + Number(j.fovHandleZoom),
  );
  for (const id of j.resetNames || []) out.push('mirv_replace_name byXuid remove x' + id);
  for (const [id, name] of Object.entries(j.playerNames))
    out.push('mirv_replace_name byXuid add x' + id + ' "' + name + '"');
  if (j.overrideCfgEnabled) out.push(...parseCfg(j.overrideCfg));
  return out;
}
function pickFragment(o) {
  const x = {};
  if (o && typeof o === 'object')
    for (const k of fragmentKeys)
      if (typeof o[k] === typeof defaults[k] && (k !== 'playerNames' || (o[k] && !Array.isArray(o[k])))) x[k] = o[k];
  if ('hud' in x && !('hudMode' in x)) x.hudMode = '';
  return x;
}
function sanitizePresets(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw Error('Некорректные пресеты');
  const out = {},
    names = Object.keys(p);
  if (names.length > 50) throw Error('Не больше 50 пресетов');
  for (const n of names) {
    const name = n.trim();
    if (!name || name.length > 40 || /[\u0000-\u001f]/.test(name)) throw Error('Название пресета: 1–40 символов');
    const v = pickFragment(p[n]);
    validateCapture({ ...defaults, ...v, fps: 30 });
    out[name] = v;
  }
  return out;
}
// Настройки, сохранённые до 1.1.7: чат скрыт, в килл-фиде только игрок, размытие заметное.
// Своё значение экспозиции (не старое стандартное 0.7) остаётся.
function migrateLook(o) {
  const out = { ...o, clearChat: true, killfeedOnlyPlayer: true };
  if (out.exposure === 0.7) out.exposure = defaults.exposure;
  return out;
}
// Настройки до 1.1.8: размытие больше 100% мутило картинку, старое качество 12 упиралось в потолок битрейта.
function migrateSharp(o) {
  const out = { ...o };
  if (out.exposure > 1) out.exposure = 1;
  for (const k of ['crf', 'qualityCpu', 'qualityNvenc']) if (out[k] === 12) out[k] = defaults[k];
  return out;
}
// Влажность и иней включаются только у фрагментов. До 1.3.0 они сохранялись и в общие настройки.
function migrateSurfaces(o) {
  return { ...o, wetEnabled: false, weaponDrops: false, weaponFrost: false };
}
function migrateJob(j) {
  if (!j || typeof j !== 'object' || 'radarScale' in j) return j;
  const step = (o) => ({ ...migrateSharp('killfeedOnlyPlayer' in j ? o : migrateLook(o)) });
  const out = { ...step(j), radarScale: defaults.radarScale };
  if (Array.isArray(j.clips))
    out.clips = j.clips.map((c) => (c?.overrides && Object.keys(c.overrides).length ? { ...c, overrides: step(c.overrides) } : c));
  return out;
}
function importPreset(o) {
  if (!o || typeof o !== 'object') throw Error('Неверный JSON');
  const s = o.sequences?.[0] || o.globalSequenceSettings || {};
  const r = o.recording || o;
  let p = { ...defaults };
  let fps = o.motionBlurOutputFramerate || r.framerate;
  if ([30, 60, 120].includes(fps)) p.fps = fps;
  let cap = s.motionBlurCaptureFramerate || Number(String(s.motionBlurPreset || '').replace(/^fps/, '')) || p.fps;
  if ([30, 60, 120, 240, 480, 600, 900, 960, 1200].includes(cap) && cap >= p.fps) p.captureFps = cap;
  else p.captureFps = p.fps;
  let res = r.width + 'x' + r.height;
  if (resolutions.includes(res)) p.resolution = res;
  for (const k of [
    'skyColorEnabled',
    'skyColor',
    'skyCloudsColor',
    'smokeColorEnabled',
    'smokeColorT',
    'smokeColorCt',
    'xrayColorEnabled',
    'xrayColorT',
    'xrayColorCt',
    'recordAudio',
  ])
    if (typeof s[k] === typeof p[k]) p[k] = s[k];
  if (typeof s.customSkyDisableClouds === 'boolean') p.disableClouds = s.customSkyDisableClouds;
  else if (typeof s.customSky?.disableClouds === 'boolean') p.disableClouds = s.customSky.disableClouds;
  p.skyMaterial = ''; // external material intentionally not imported; user chooses own installed material
  if (typeof s.showOnlyDeathNotices === 'boolean') {
    p.hud = !s.showOnlyDeathNotices;
    p.hudMode = p.hud ? 'demo' : 'deathnotices';
  }
  let enc = o.ffmpegSettings?.encoder || o.ffmpeg?.encoder;
  if (typeof enc === 'string') p.encoder = enc.includes('nvenc') ? 'nvenc' : 'cpu';
  const prefs=o.ffmpegSettings||o.ffmpeg||{};
  for(const [name,key] of [['libx264','qualityCpu'],['h264_nvenc','qualityNvenc']]){
    const value=prefs.qualityByEncoder?.[name];
    if(Number.isInteger(value)&&value>=0&&value<=35)p[key]=value;
  }
  let q = prefs.constantRateFactor ?? prefs.quality ?? prefs.qualityByEncoder?.[enc];
  if (Number.isInteger(q) && q >= 0 && q <= 35) p.crf = p[p.encoder==='cpu'?'qualityCpu':'qualityNvenc'] = q;
  validateCapture(p);
  return p;
}
module.exports = {
  checkPlayerNames,
  defaults,
  keys,
  fragmentKeys,
  hudModeOf,
  parseCfg,
  pickFragment,
  sanitizePresets,
  resolutions,
  validateCapture,
  captureCommands,
  visualCommands,
  migrateLook,
  migrateSharp,
  migrateSurfaces,
  migrateJob,
  povCommands,
  importPreset,
};
