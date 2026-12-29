// 远眺发现（纯逻辑）：邻近候选 + 视锥 + 投影尺寸 + 地形遮挡 + 持续 0.6 秒。
// 不依赖 DOM / Three.js；主程序每秒 4 次调用，只检查隐藏可选任务的邻近候选。
// 暂停或过场时不推进累计时间；低画质仍由现有近距接近发现保底。

export const SIGHTING_DEFAULTS = Object.freeze({
  holdSec: 0.6,
  checksPerSec: 4,
  maxDistanceM: 5200,
  minProjectedPx: 10,
  screenHeightPx: 900,
  terrainMarginM: 0.4,
  occlusionSamples: 14,
});

const DEG = Math.PI / 180;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function unit2(x, z) {
  const len = Math.hypot(x, z);
  return len > 1e-9 ? { x: x / len, z: z / len } : null;
}

// 判断一个地标上缘是否从当前驾驶镜头可辨：在视锥内、投影足够大、沿视线不被地形挡住。
export function landmarkInSight({
  camera, forward, target, fovDeg = 62, aspect = 16 / 9,
  screenHeightPx = SIGHTING_DEFAULTS.screenHeightPx,
  minProjectedPx = SIGHTING_DEFAULTS.minProjectedPx,
  maxDistanceM = SIGHTING_DEFAULTS.maxDistanceM,
  terrainData = null, terrainMarginM = SIGHTING_DEFAULTS.terrainMarginM,
  occlusionSamples = SIGHTING_DEFAULTS.occlusionSamples,
} = {}) {
  if (!camera || !forward || !target) return false;
  const { x: cx, y: cy, z: cz } = camera;
  if (![cx, cy, cz].every(finite)) return false;
  const fx = Number(forward.x), fy = Number(forward.y ?? 0), fz = Number(forward.z);
  if (![fx, fy, fz].every(finite)) return false;
  const tx = Number(target.x), tz = Number(target.z), topY = Number(target.topY ?? target.y);
  if (![tx, tz, topY].every(finite)) return false;
  const dx = tx - cx, dy = topY - cy, dz = tz - cz;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist > 1) || dist > maxDistanceM) return false;

  // 水平视锥
  const dirH = unit2(dx, dz), fwdH = unit2(fx, fz);
  if (!dirH || !fwdH) return false;
  const hHalf = Math.atan(Math.tan((fovDeg * DEG) / 2) * Math.max(0.1, aspect)) * 0.9;
  const cosH = dirH.x * fwdH.x + dirH.z * fwdH.z;
  if (Math.cos(hHalf) > cosH) return false;
  // 垂直视锥（相对镜头俯仰）
  const targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
  const forwardPitch = Math.atan2(fy, Math.hypot(fx, fz));
  const vHalf = (fovDeg * DEG) / 2 * 0.9;
  if (Math.abs(targetPitch - forwardPitch) > vHalf) return false;

  // 投影尺寸：地标高度（由调用方按地貌给出）在屏幕上的像素高度必须可辨。
  const heightM = Number(target.heightM ?? 8);
  if (!(heightM > 0)) return false;
  const projectedPx = (heightM / dist) / (2 * Math.tan((fovDeg * DEG) / 2)) * screenHeightPx;
  if (projectedPx < minProjectedPx) return false;

  // 地形遮挡：从镜头沿视线到目标上缘布点，若中途地形高过视线则不可见。
  if (terrainData && typeof terrainData.height === 'function') {
    for (let i = 1; i < occlusionSamples; i++) {
      const t = i / occlusionSamples;
      const sx = cx + dx * t, sz = cz + dz * t;
      const sy = cy + dy * t;
      if (terrainData.height(sx, sz) > sy + terrainMarginM) return false;
    }
  }
  return true;
}

// 持续可见计时器：每 0.25 秒检查一次，连续可见满 holdSec 才返回一次发现信号。
export function createSightingTracker({ holdSec = SIGHTING_DEFAULTS.holdSec, checksPerSec = SIGHTING_DEFAULTS.checksPerSec } = {}) {
  const acc = new Map();
  const step = 1 / Math.max(1, checksPerSec);
  return {
    stepSec: step,
    update(id, visible, dt = step) {
      if (!visible) { acc.delete(id); return false; }
      const next = (acc.get(id) || 0) + (finite(dt) ? Math.max(0, dt) : step);
      if (next >= holdSec - 1e-9) { acc.delete(id); return true; }
      acc.set(id, next);
      return false;
    },
    progress(id) { return acc.get(id) || 0; },
    reset(id) { if (id === undefined) acc.clear(); else acc.delete(id); },
  };
}
