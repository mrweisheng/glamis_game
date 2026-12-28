// 车辆音色与地表听感映射（纯逻辑）。不依赖 DOM / WebAudio，标定时只改这里。
//
// 口径：
// - 沙地车与沙地地表必须等于现有基线（所有系数为 1、滚动声为 0），新增皮卡与地表不得改动沙地车手感。
// - 皮卡与沙地车的差异来自脉冲数、音高、低通与啸叫，不靠单纯提高音量。
// - 地表听感与物理使用同一份 surface-map 参数，因此材质过渡（0.1～0.3 s）自动平滑。

const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

// 沙地参数下必须得到的听感基准；tests/audio-mix.test.js 会断言这一点。
export const SAND_SOUND_BASELINE = Object.freeze({
  roost: 1,        // 扬沙
  spray: 1,        // 喷沙与细尘
  grit: 1,         // 颗粒敲击
  thump: 1,        // 悬挂冲击与车身闷响
  thumpPitch: 1,   // 闷响音高
  roll: 0,         // 硬地连续滚动声（沙地不新增）
});

// pulsesPerRev：每转做功脉冲数（沙地车 V8 为 4，皮卡四缸柴油为 2）。
// refRpm：公式里的归一化转速（沙地车 7500，皮卡 4500）。
// lowRpmBoost：低转负载声增量，用来表达 4L 更明显的低转扭矩，不改油门与物理。
export const VOICE_PROFILES = Object.freeze({
  sandrail: Object.freeze({
    id: 'sandrail',
    useSamples: true,
    refRpm: 7500,
    pulsesPerRev: 4,
    lowpassScale: 1,
    gain: 1,
    whine: 1,
    lope: 1,
    lowRpmBoost: 0,
    thumpPitch: 1,
    thumpDecay: 1,
    clunkGain: 1,
  }),
  pickup4H: Object.freeze({
    id: 'pickup-4h',
    useSamples: false,
    refRpm: 4500,
    pulsesPerRev: 2,
    lowpassScale: 0.74,
    gain: 0.92,
    whine: 0.12,
    lope: 0.7,
    lowRpmBoost: 0.08,
    thumpPitch: 0.82,
    thumpDecay: 1.25,
    clunkGain: 1,
  }),
  pickup4L: Object.freeze({
    id: 'pickup-4l',
    useSamples: false,
    refRpm: 4500,
    pulsesPerRev: 2,
    lowpassScale: 0.62,
    gain: 0.96,
    whine: 0.08,
    lope: 0.85,
    lowRpmBoost: 0.22,
    thumpPitch: 0.82,
    thumpDecay: 1.25,
    clunkGain: 1.15,
  }),
});

export function engineVoiceProfile(vehicleId, driveMode = null) {
  if (vehicleId === 'pickup') {
    return String(driveMode || '').toUpperCase() === '4L' ? VOICE_PROFILES.pickup4L : VOICE_PROFILES.pickup4H;
  }
  return VOICE_PROFILES.sandrail;
}

// 输入为 surface-map 的 params（gripLong / gripLat / sinkage / rollingResistance / roughness / impact / dust）。
export function surfaceSoundParams(params) {
  const p = params && typeof params === 'object' ? params : {};
  const sinkage = clamp(num(p.sinkage, 1), 0, 1.5);
  const dust = clamp(num(p.dust, 1), 0, 1.5);
  const roughness = clamp(num(p.roughness, 0.25), 0, 1.5);
  const impact = clamp(num(p.impact, 0.2), 0, 1.5);
  const rolling = clamp(num(p.rollingResistance, 1), 0, 1.5);
  return {
    // 扬沙随沉陷：硬地几乎不扬沙。
    roost: sinkage,
    // 喷沙与细尘随 dust：压实路与裸岩明显更少。
    spray: dust,
    // 颗粒敲击 = 粗糙度 × 沙尘量：砾石最明显，裸岩几乎没有沙声。
    grit: (roughness / 0.25) * dust,
    // 悬挂冲击与车身闷响随 impact：裸岩最清楚。
    thump: clamp(impact / 0.2, 0.5, 3),
    // 路面越硬，闷响越脆。
    thumpPitch: 1 + (impact - 0.2) * 0.6,
    // 硬地才有连续滚动声；沙地滚动阻力最大，因此为 0，不改变沙地车基线。
    roll: clamp(1 - rolling, 0, 1),
  };
}
