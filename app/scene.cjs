'use strict';
// Эффекты поверхностей (капли, иней, листва) и движение камеры/оружия: команды хука mirv_fragframe_* и CS2.
const defaults = {
  weaponDrops: false,
  weaponWetness: 1,
  weaponDropSpeed: 1.25,
  weaponDry: 0,
  weaponRain: 1.25,
  weaponFrost: false,
  foliageEnabled: false,
  foliageStrength: 10,
  snowLayers: 3,
  smoothView: false,
  smoothBreathing: 100,
  smoothStrafe: 70,
  jumpMotion: false,
  weaponMotion: false,
  weaponMotionPower: 100,
  weaponMotionInertia: 100,
  weaponMotionCamera: 12,
  weaponRecoil: false,
  weaponRecoilStyle: 'spring',
  weaponRecoilPower: 100,
  weaponRecoilCamera: 20,
};
const RECOIL = { spring: 0, soft: 1, sharp: 2 };
const LIMITS = {
  weaponWetness: [0, 2, 'Влажность оружия: от 0 до 200%'],
  weaponDropSpeed: [0, 3, 'Скорость анимации капель: от 0 до 3'],
  weaponDry: [0, 1, 'Интенсивность сухой поверхности: от 0 до 1'],
  weaponRain: [0, 2.5, 'Интенсивность дождя на поверхностях: от 0 до 2,5'],
  foliageStrength: [0, 20, 'Колебание листвы: от 0 до 20'],
  snowLayers: [1, 6, 'Слои снега: от 1 до 6'],
  smoothBreathing: [0, 200, 'Сила дыхания: от 0 до 200%'],
  smoothStrafe: [0, 100, 'Наклон при стрейфе: от 0 до 100%'],
  weaponMotionPower: [0, 200, 'Движение оружия: от 0 до 200%'],
  weaponMotionInertia: [0, 200, 'Инерция при поворотах: от 0 до 200%'],
  weaponMotionCamera: [0, 100, 'Влияние движения оружия на камеру: от 0 до 100%'],
  weaponRecoilPower: [0, 200, 'Отдача оружия: от 0 до 200%'],
  weaponRecoilCamera: [0, 100, 'Влияние отдачи на камеру: от 0 до 100%'],
};
const FLAGS = Object.keys(defaults).filter((k) => typeof defaults[k] === 'boolean');
// Сила ветра в самой игре: 40. На шкале 0–20 это 10.
const WIND = 4;
const value = (o, k) => o[k] ?? defaults[k];
function validate(o) {
  for (const k of FLAGS) if (o[k] !== undefined && typeof o[k] !== 'boolean') throw Error('Некорректный флаг ' + k);
  for (const [k, [min, max, text]] of Object.entries(LIMITS))
    if (o[k] !== undefined && !(Number.isFinite(o[k]) && o[k] >= min && o[k] <= max)) throw Error(text);
  if (o.weaponRecoilStyle !== undefined && !(o.weaponRecoilStyle in RECOIL)) throw Error('Неизвестный стиль отдачи');
}
const wetness = (o) => (o.weaponDrops === true ? Math.min(1, value(o, 'weaponWetness')) : 0);
const surfaces = (o) => wetness(o) > 0 || o.weaponFrost === true;
// Снег из частиц самой CS2: летит в мире, а не поверх кадра
const snow = (o) => (o.rainEnabled && o.rainKind === 'snow' ? Math.round(value(o, 'snowLayers')) : 0);
const motion = (o) => !!(o.smoothView || o.jumpMotion || o.weaponMotion || o.weaponRecoil);
// Нужна ли сборка хука FragFrame
const needed = (o) => surfaces(o) || motion(o) || snow(o) > 0;
const n = (x) => String(+Number(x).toFixed(3));
function commands(o) {
  const out = [];
  // Команда нужна, только если эффект включён хотя бы у одного клипа. Покрытие 0 — сухое оружие.
  // «Дождь» в игре задаёт скорость смены капель: 0 — стоят на месте, 1 — быстро сменяются.
  if (o.anySurfaces || surfaces(o)) {
    const wet = wetness(o);
    out.push(
      'mirv_fragframe_rain ' +
        [wet, wet ? value(o, 'weaponDropSpeed') / 3 : 0, wet ? value(o, 'weaponDry') : 0, wet ? value(o, 'weaponRain') : 0, Number(o.weaponFrost === true)]
          .map(n)
          .join(' '),
    );
  }
  if (o.anyFoliage || o.foliageEnabled)
    out.push('mirv_cvar_unhide_all', 'r_world_wind_strength ' + n((o.foliageEnabled ? value(o, 'foliageStrength') : 10) * WIND));
  if (o.anySnow || snow(o)) out.push('mirv_fragframe_snow ' + snow(o));
  if (o.anyMotion || motion(o)) {
    const p = (on, k) => (on ? value(o, k) / 100 : 0);
    out.push(
      'mirv_fragframe_motion ' +
        [
          p(o.smoothView, 'smoothBreathing'),
          p(o.smoothView, 'smoothStrafe'),
          o.jumpMotion ? 1 : 0,
          p(o.weaponMotion, 'weaponMotionPower'),
          p(o.weaponMotion, 'weaponMotionInertia'),
          p(o.weaponMotion, 'weaponMotionCamera'),
          RECOIL[value(o, 'weaponRecoilStyle')],
          p(o.weaponRecoil, 'weaponRecoilPower'),
          p(o.weaponRecoil, 'weaponRecoilCamera'),
        ]
          .map(n)
          .join(' '),
    );
  }
  return out;
}
const flags = (list) => ({
  anySurfaces: list.some(surfaces),
  anyFoliage: list.some((o) => !!o.foliageEnabled),
  anyMotion: list.some(motion),
  anySnow: list.some((o) => snow(o) > 0),
});
module.exports = { defaults, validate, wetness, surfaces, motion, snow, needed, commands, flags };
