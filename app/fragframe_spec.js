// Local-demo spectator selection. Adapted from HLAE mirv_script_spec_lock.js
// and observer-test.js. AdvancedFX notices are distributed with HLAE.
'use strict';
{
  const key = 'fragframe/spec-lock/v1';
  if (globalThis[key]) {
    globalThis[key].unregister();
    delete globalThis[key];
  }
  let captureEnd = 0,
    lastResumeTick = -1;
  let steam = '',
    target = 0,
    marker = '',
    confirmed = false,
    frame = 0,
    lastFix = -1000,
    lastState = '',
    ownPawn = -1;
  const resolve = () => {
    for (let i = 1; i <= 64; i++) {
      const e = mirv.getEntityFromIndex(i);
      if (e && e.isPlayerController() && typeof e.getSteamId === 'function' && String(e.getSteamId()) === steam)
        return i;
    }
    return 0;
  };
  const cmd = new AdvancedfxConCommand((args) => {
    if (args.argC() < 2) return;
    captureEnd = 0;
    lastResumeTick = -1;
    steam = args.argV(1);
    marker = args.argC() > 2 ? args.argV(2) : '';
    target = 0;
    confirmed = false;
    lastState = '';
    ownPawn = -1;
    lastFix = frame;
    if (!/^FRAGFRAME_[a-f0-9]+$/.test(marker)) marker = '';
    if (!/^\d{17}$/.test(steam)) {
      steam = '';
      return;
    }
    target = resolve();
    if (target) {
      const observed = current();
      if (observed?.mode !== 2) mirv.exec('spec_mode 1');
      if (observed?.ctl !== target) mirv.exec('spec_player ' + target);
    }
    // A controller may be absent during a seek. Re-resolve on frame start.
  });
  // Текущая цель наблюдения (как в HLAE mirv_script_record_name): режим 2 = от первого лица.
  const current = () => {
    try {
      const c =
        typeof mirv.getEntityFromSplitScreenPlayer === 'function' ? mirv.getEntityFromSplitScreenPlayer(0) : null;
      if (!c) return null;
      const pawn = mirv.getEntityFromIndex(mirv.getHandleEntryIndex(c.getPlayerPawnHandle()));
      if (!pawn) return null;
      const index = mirv.getHandleEntryIndex(pawn.getObserverTargetHandle());
      const t = mirv.getEntityFromIndex(index);
      return {
        pawn: t && t.isPlayerPawn() ? index : -1,
        mode: pawn.getObserverMode(),
        ctl: t && t.isPlayerPawn() ? mirv.getHandleEntryIndex(t.getPlayerControllerHandle()) : 0,
      };
    } catch (e) {
      return null;
    }
  };
  // spec_player только при реальном расхождении: mirv_pov сбрасывает HUD игрока при каждой смене цели наблюдения,
  // поэтому команда каждый кадр роняла POV в HUD наблюдателя (нижняя плашка).

  mirv.events.clientFrameStageNotify.on(key, (e) => {
    if (e.curStage !== 0 || !e.isBefore || !steam) return;
    frame++;
    // HLAE still samples the screen when demo playback is paused. Resume once
    // per tick during capture only. Preview, seeks and the end marker stay paused.
    if (captureEnd && mirv.isPlayingDemo()) {
      const tick = Math.floor(mirv.getDemoTick());
      if (tick >= captureEnd) captureEnd = 0;
      else if (tick >= 0 && mirv.isDemoPaused() && tick !== lastResumeTick) {
        lastResumeTick = tick;
        mirv.exec('demo_resume');
        mirv.exec('echo ' + marker + '_RESUME tick=' + tick);
      }
    }
    const p = mirv.getEntityFromIndex(target);
    if (!p || !p.isPlayerController() || String(p.getSteamId()) !== steam) {
      target = resolve();
    }
    const cur = target ? current() : null;
    // Через 1,8 с после смерти игра отвязывает тело от игрока. Камера остаётся на том же теле до затемнения:
    // это не смена цели, и spec_player здесь только сдвинул бы картинку.
    if (cur && cur.ctl === target) ownPawn = cur.pawn;
    else if (cur && confirmed && cur.mode === 2 && cur.ctl <= 0 && cur.pawn > 0 && cur.pawn === ownPawn) cur.ctl = target;
    // Диагностика: каждое изменение режима наблюдателя/цели пишется в журнал с тиком (причина пропажи POV)
    {
      const st = (cur ? cur.mode + ':' + cur.ctl : 'none') + ':' + target;
      if (st !== lastState) {
        lastState = st;
        if (marker) {
          let tk = -1;
          try {
            tk = mirv.getDemoTick();
          } catch (e) {}
          mirv.exec(
            'echo ' +
              marker +
              '_POV_STATE tick=' +
              tk +
              ' mode=' +
              (cur ? cur.mode : -1) +
              ' target=' +
              (cur ? cur.ctl : -1) +
              ' want=' +
              target,
          );
        }
      }
    }
    if (!target) {
      if (marker && !confirmed && frame - lastFix === 180) mirv.exec('echo ' + marker + '_PLAYER_NOT_FOUND');
      return;
    }
    if (cur && cur.ctl > 0) {
      if (cur.ctl === target && cur.mode === 2) {
        if (!confirmed && marker) mirv.exec('echo ' + marker + '_PLAYER');
        confirmed = true;
        return;
      }
      if (frame - lastFix < 16) return;
      lastFix = frame;
      if (cur.mode !== 2) mirv.exec('spec_mode 1');
      if (cur.ctl !== target) mirv.exec('spec_player ' + target);
      if (marker) mirv.exec('echo ' + marker + '_SPEC_FIX mode=' + cur.mode + ' target=' + cur.ctl);
      return;
    }
    if (frame - lastFix >= 60) {
      lastFix = frame;
      mirv.exec('spec_player ' + target);
    }
  });
  const gate = new AdvancedfxConCommand((args) => {
    const m = args.argV(1),
      fps = Number(args.argV(2));
    if (!/^FRAGFRAME_[a-f0-9]+$/.test(m) || !Number.isInteger(fps) || fps < 30 || fps > 1200) return;
    const cur = current();
    if (
      !mirv.isPlayingDemo() ||
      mirv.isDemoPaused() ||
      m !== marker ||
      (args.argC() > 4 && args.argV(4) !== steam) ||
      !confirmed ||
      !target ||
      resolve() !== target ||
      !cur ||
      cur.mode !== 2 ||
      cur.ctl !== target
    ) {
      mirv.exec('echo ' + m + '_NOT_READY');
      return;
    }
    const end = args.argC() > 3 ? Number(args.argV(3)) : 0;
    captureEnd = Number.isSafeInteger(end) && end > mirv.getDemoTick() ? end : 0;
    mirv.exec('mirv_streams record start; echo ' + m + '_START');
  });
  cmd.register('fragframe_spec', 'FRAGFRAME: lock player by SteamID64 for local demo');
  // Фактическое состояние воспроизведения для FRAGFRAME: <marker>_STATUS <играет 0/1> <пауза 0/1> <тик>
  const st = new AdvancedfxConCommand((args) => {
    const m = args.argC() > 1 ? args.argV(1) : '';
    if (!/^FRAGFRAME_[a-f0-9]+$/.test(m)) return;
    const playing = mirv.isPlayingDemo() ? 1 : 0;
    const paused = playing && mirv.isDemoPaused() ? 1 : 0;
    const t = playing ? mirv.getDemoTick() : undefined;
    mirv.exec('echo ' + m + '_STATUS ' + playing + ' ' + paused + ' ' + (Number.isFinite(t) ? Math.floor(t) : -1));
  });
  gate.register('fragframe_start', 'FRAGFRAME: start only on the confirmed demo target');
  st.register('fragframe_status', 'FRAGFRAME: report demo playback state');
  globalThis[key] = {
    unregister() {
      cmd.unregister();
      st.unregister();
      gate.unregister();
      mirv.events.clientFrameStageNotify.off(key);
    },
  };
  mirv.exec('echo FRAGFRAME_SCRIPT_READY');
}
