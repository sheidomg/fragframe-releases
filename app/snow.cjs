// Снег из частиц CS2: свой эффект на текстуре снега из самой игры.
// Штатный rain_fx/snow.vpcf не подходит: его хлопья рождаются только ниже камеры и почти не видны на светлых картах.
// Файлы кладём рядом с небом, в ресурсы HLAE, до запуска CS2; хук создаёт из них эффекты и ведёт за камерой.
const fs = require('fs'),
  path = require('path'),
  kv = require('./kv3.cjs');
const TEXTURE = 'materials/particle/snow.vtex';
const POSITION = 1; // контрольная точка с положением камеры
const RADIUS = 3,
  ALPHA = 7,
  ROTATION = 4,
  YAW = 12; // номера полей частицы
const GUID_VPCF = Buffer.from('95156b32e8450440aa5a3e08655ff51f', 'hex'); // формат описания частиц Source 2

const literal = (v) => ({ m_nType: 'PF_TYPE_LITERAL', m_flLiteralValue: v });
const random = (field, min, max, flip) => ({
  _class: 'C_INIT_InitFloat',
  m_InputValue: {
    m_nType: 'PF_TYPE_RANDOM_UNIFORM',
    m_flRandomMin: min,
    m_flRandomMax: max,
    m_nRandomMode: 'PF_RANDOM_MODE_CONSTANT',
    ...(flip ? { m_bHasRandomSignFlip: true } : {}),
  },
  m_nOutputField: kv.i32(field),
});
const spin = (field, rate) => ({
  _class: 'C_OP_OscillateScalar',
  m_nField: kv.i32(field),
  m_FrequencyMin: 0.125,
  m_FrequencyMax: 2.5,
  m_RateMin: -rate,
  m_RateMax: rate,
  m_flEndTime_max: 9999,
});
const color = (...c) => c.map((x) => kv.i32(x));

function definition({ rate, inner, outer, size, bright }) {
  return {
    _class: 'CParticleSystemDefinition',
    m_nMaxParticles: kv.i32(rate * 4),
    m_flPreSimulationTime: 4, // снег идёт уже с первого кадра
    m_bShouldSort: false,
    m_Renderers: [
      {
        _class: 'C_OP_RenderSprites',
        m_flMaxSize: 0.007, // хлопья у самой камеры не превращаются в пятна
        m_flOverbrightFactor: bright,
        m_vecTexturesInput: [{ m_hTexture: kv.resource(TEXTURE) }],
      },
    ],
    m_Operators: [
      { _class: 'C_OP_Decay' },
      { _class: 'C_OP_BasicMovement', m_Gravity: [0, 0, 0] },
      { _class: 'C_OP_FadeIn', m_flFadeInTimeMax: 0.125 },
      { _class: 'C_OP_FadeOut', m_flFadeOutTimeMax: 0.5 },
      spin(ROTATION, 12),
      spin(YAW, 8),
      { _class: 'C_OP_DistanceCull', m_flDistance: outer + 700, m_nControlPoint: kv.i32(POSITION) },
    ],
    m_Initializers: [
      random(ALPHA, 0.85, 1),
      random(RADIUS, ...size),
      {
        _class: 'C_INIT_CreateWithinSphereTransform',
        m_fRadiusMin: inner,
        m_fRadiusMax: outer,
        m_vecDistanceBias: [1, 1, 0.7],
        m_LocalCoordinateSystemSpeedMin: [0, 0, -110],
        m_LocalCoordinateSystemSpeedMax: [0, 0, -65],
        m_TransformInput: { m_nControlPoint: kv.i32(POSITION) },
      },
      random(YAW, 0, 360, true),
      { _class: 'C_INIT_RandomColor', m_ColorMin: color(235, 243, 255, 255), m_ColorMax: color(255, 255, 255, 255) },
      {
        _class: 'C_INIT_InitialVelocityNoise',
        m_vecOutputMin: [-18, -18, 0],
        m_vecOutputMax: [18, 18, 0],
        m_vecAbsVal: [1, 1, 0],
        m_vecAbsValInv: [1, 1, 0],
        m_flNoiseScale: 0.015,
        m_flNoiseScaleLoc: 0.1,
        m_TransformInput: { m_nType: 'PT_TYPE_INVALID' },
      },
      // хлопья летят сверху, поэтому рождаются чуть выше, чем нужны
      { _class: 'C_INIT_PositionOffset', m_OffsetMin: [0, 0, 20], m_OffsetMax: [0, 0, 120] },
      { _class: 'C_INIT_RtEnvCull', m_bCullOnMiss: true },
      // Хлопок живёт до первой поверхности под ним. Луч начинается на 400 единиц выше,
      // поэтому под крышей он сразу упирается в неё, и в помещениях снег не идёт
      {
        _class: 'C_INIT_LifespanFromVelocity',
        m_CollisionGroupName: 'DEBRIS',
        m_flMaxTraceLength: 1000,
        m_flTraceOffset: -400,
        m_flTraceTolerance: 48,
        m_nMaxPlanes: kv.i32(48),
        m_vecComponentScale: [0.98, 0.98, 0.98],
      },
    ],
    m_Emitters: [{ _class: 'C_OP_ContinuousEmitter', m_flEmitRate: literal(rate) }],
    m_nBehaviorVersion: kv.i32(5),
    m_nFirstMultipleOverride_BackwardCompat: kv.i32(7),
  };
}
const EFFECTS = {
  snow: { rate: 2400, inner: 0, outer: 380, size: [0.35, 0.75], bright: 4 },
  snow_far: { rate: 4000, inner: 350, outer: 1000, size: [0.9, 1.9], bright: 4 },
};
const build = (name, root = definition(EFFECTS[name])) =>
  kv.writeResource(
    [
      { type: 'RERL', data: kv.writeRERL([{ id: kv.murmur64(TEXTURE), name: TEXTURE }]) },
      { type: 'DATA', data: kv.writeKV3(root, GUID_VPCF) },
    ],
    1
  );
function install(hlae) {
  const dir = path.join(path.dirname(hlae), 'resources', 'AfxHookSource2', 'cs2', 'particles', 'fragframe');
  fs.mkdirSync(dir, { recursive: true });
  return Object.keys(EFFECTS).map((name) => {
    const file = path.join(dir, name + '.vpcf_c'),
      data = build(name);
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(data)) fs.writeFileSync(file, data);
    return file;
  });
}
module.exports = { TEXTURE, EFFECTS, definition, build, install };
