'use strict';
// Adapted from CS Demo Manager (MIT, AkiVer), create-cs2-video-json-file.ts
// and json-actions-file-generator.ts. See LICENSE-CSDM.txt.
// This adapter uses HLAE mirv_cmd rather than installing CSDM's server.dll.
function mandatoryCommands(hud) {
  return [
    'sv_cheats 1',
    'volume 1',
    'cl_hud_telemetry_frametime_show 0',
    'cl_hud_telemetry_net_misdelivery_show 0',
    'cl_hud_telemetry_ping_show 0',
    'cl_hud_telemetry_serverrecvmargin_graph_show 0',
    'cl_trueview_show_status 0',
    'r_show_build_info 0',
    'mirv_deathmsg filter clear',
    'mirv_deathmsg clear',
    'cl_draw_only_deathnotices ' + (hud ? 0 : 1),
  ];
}
// warmup — прогрев рендера/HUD после переключения на игрока до начала записи (CS.CHRONO: renderWarmupTicks 192 при 64 тиках)
function planClip(
  c,
  steamId,
  marker,
  captureFps,
  { pov = false, color = 8, preview = false, warmup = 192, nadeCam = null, hideChat = null } = {},
) {
  if (!Number.isSafeInteger(warmup) || warmup < 32 || warmup > 640) throw Error('Invalid warmup');
  if (
    !Number.isSafeInteger(c.start) ||
    !Number.isSafeInteger(c.end) ||
    c.start < 128 ||
    c.end <= c.start ||
    !/^\d{17}$/.test(String(steamId)) ||
    !/^FRAGFRAME_[a-f0-9]+$/.test(marker) ||
    !Number.isSafeInteger(captureFps)
  )
    throw Error('Invalid timeline');
  const specTick = Math.max(40, c.start - warmup);
  const plan = {
    seek: Math.max(1, specTick - 80),
    warmup: c.start - specTick,
    actions: [
      { tick: specTick, cmd: `fragframe_spec ${steamId} ${marker}` },
      { tick: c.start, cmd: `fragframe_start ${marker} ${captureFps} ${c.end} ${steamId}` },
      { tick: c.end, cmd: `mirv_streams record end; host_framerate 0; demo_pause; echo ${marker}_END` },
    ],
  };
  // mirv_pov: интерфейс игрока (здоровье, патроны, радар как у игрока) — включаем после переключения на игрока
  if (pov) {
    if (!Number.isInteger(color) || color < 0 || color > 10) throw Error('Invalid HUD colour');
    plan.actions.push({ tick: specTick + 16, cmd: 'mirv_pov 1' });
    // csgo/panorama/layout/hud/hud.vxml: these two demo overlays are
    // independent of HudRadar. The recording process exits after the batch.
    // Leave interactive preview controls alone.
    if (!preview)
      for (const id of ['MapOverview', 'HudDemoController']) {
        plan.actions.push({ tick: c.start - 4, cmd: 'mirv_panorama panelStyle panelId=' + id + ' opacity=0' });
      }
    // The native hook manages spectator panels and restores them on disable.
    // Reassert the preference after the switch, once Panorama has rebuilt the HUD.
    plan.actions.push({ tick: c.start - 6, cmd: 'cl_hud_color ' + color + '; cl_spec_show_bindings 0' });
  }
  // mirv_pov пересобирает HUD, поэтому чат скрываем ещё раз перед самой записью.
  if (hideChat !== null)
    for (const id of ['HudChat', 'Status'])
      plan.actions.push({ tick: c.start - 4, cmd: 'mirv_panorama panelStyle panelId=' + id + ' opacity=' + (hideChat ? 0 : 1) });
  // Switch to the fixed clock before the capture boundary so a slow real-time
  // frame cannot eat the first few ticks at high sampling rates.
  plan.actions.push({ tick: c.start - 8, cmd: 'host_framerate ' + captureFps });
  plan.actions.push({ tick: c.start - 5, cmd: 'demo_ui_mode 0' });
  // метка за 3 тика до записи — только для журнала. Паузу здесь не ставим: mirv_cmd повторно выполняет команду тика после demo_resume, и демка зависала на паузе (с панелью управления демкой)
  plan.actions.push({ tick: c.start - 3, cmd: `echo ${marker}_SETUP` });
  // Камера гранат (DemoTools2 dt2_calc/dt2_cam, MIT): после броска камера летит за гранатой, после разрыва возвращается в POV
  if (nadeCam && Array.isArray(c.nades) && c.nades.length) {
    const { distance, height, smooth, fov } = nadeCam;
    if (![distance, height, fov].every(Number.isSafeInteger) || !(smooth >= 0 && smooth <= 2))
      throw Error('Invalid grenade camera');
    plan.actions.push(
      {
        tick: specTick + 2,
        cmd: `dt2_cam enabled 0; dt2_calc remove ff_cam; dt2_calc remove ff_view; dt2_calc remove ff_nade; dt2_calc remove ff_p; dt2_calc remove ff_fov`,
      },
      {
        tick: specTick + 3,
        cmd: `dt2_calc handle add ff_p player ${steamId}; dt2_calc handle add ff_nade grenade ff_p; dt2_calc vecang add ff_view follow ff_nade ${distance} ${height}; dt2_calc vecang add ff_cam smooth ff_view ${smooth.toFixed(2)} ${smooth.toFixed(2)}; dt2_calc fov add ff_fov value ${fov}; dt2_cam source ff_cam; dt2_cam fov ff_fov; dt2_cam blend ${Math.min(0.5, smooth).toFixed(2)}; dt2_cam hideviewmodel 1; echo ${marker}_NADECAM_READY`,
      },
    );
    for (const n of c.nades) {
      if (!Number.isSafeInteger(n.t) || !Number.isSafeInteger(n.d) || n.d < n.t) continue;
      const on = Math.max(c.start, n.t + 4),
        off = Math.min(c.end - 1, n.d + 32);
      if (off <= on) continue;
      plan.actions.push(
        { tick: on, cmd: `dt2_cam enabled 1; echo ${marker}_NADECAM_ON` },
        { tick: off, cmd: `dt2_cam enabled 0; echo ${marker}_NADECAM_OFF` },
      );
    }
    plan.actions.push({ tick: c.end, cmd: 'dt2_cam enabled 0' });
  }
  return plan;
}
function schedule(plan) {
  return plan.actions.map((a) => `mirv_cmd addAtTick ${a.tick} "${a.cmd}"`);
}
module.exports = { mandatoryCommands, planClip, schedule };
