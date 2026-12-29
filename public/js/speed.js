// 低速读数与稳定位置候选判定（纯逻辑）：
// HUD、停车交互与四驱切换共用同一份地面水平速率，避免只看纵向速度掩盖横滑/腾空。
// 倒车符号只保留给仪表与测试，判断统一使用速率大小。

export const LOW_SPEED_LIMITS = Object.freeze({
  stableMaxKmh: 8,
  stableMaxAngular: 1.0,
  stableMaxSideslip: 5.0,
  stableMaxHullContact: 0.08,
  stableMaxSink: 1.0,
  stableMinSlopeNormalY: 0.8,
  stableMaxAheadRise: 2.5,
});

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export function isVehicleGrounded(vehicle) {
  const wheels = vehicle?.wheels;
  return Array.isArray(wheels) && wheels.some((w) => w && w.onGround === true);
}

export function groundedWheelCount(vehicle) {
  const wheels = vehicle?.wheels;
  if (!Array.isArray(wheels)) return 0;
  return wheels.reduce((n, w) => n + (w && w.onGround === true ? 1 : 0), 0);
}

// 地面水平速率（km/h）：hypot(vx, vz) × 3.6，不依赖车头朝向或纵向速度。
export function groundSpeedKmh(vehicle) {
  const v = vehicle?.vel;
  if (!v) return 0;
  const x = Number(v.x), z = Number(v.z);
  if (!finite(x) || !finite(z)) return 0;
  return Math.hypot(x, z) * 3.6;
}

// 带符号车头速度，仅用于仪表/测试读向，不参与低速判定。
export function forwardSpeedKmh(vehicle) {
  const v = Number(vehicle?.forwardSpeed);
  return finite(v) ? v * 3.6 : 0;
}

// 候选稳定位置：连续 1 秒（由调用方计时）满足至少三轮着地、车体正立、低速、低侧滑、
// 低角速度、非深陷、坡度平缓、前方有可驶出空间。缺省字段按安全值处理便于纯函数测试。
export function evaluateStableCandidate(candidate = {}) {
  const {
    groundedCount = 0,
    upY = 0,
    speedKmh = Infinity,
    angularSpeed = Infinity,
    maxSideslip = Infinity,
    hullContact = Infinity,
    maxSink = Infinity,
    slopeNormalY = 0,
    aheadRise = Infinity,
  } = candidate;
  const L = LOW_SPEED_LIMITS;
  if (!(groundedCount >= 3)) return false;
  if (!(upY >= 0.8)) return false;
  if (!(speedKmh >= 0 && speedKmh <= L.stableMaxKmh)) return false;
  if (!(angularSpeed >= 0 && angularSpeed <= L.stableMaxAngular)) return false;
  if (!(maxSideslip >= 0 && maxSideslip <= L.stableMaxSideslip)) return false;
  if (!(hullContact >= 0 && hullContact <= L.stableMaxHullContact)) return false;
  if (!(maxSink >= 0 && maxSink <= L.stableMaxSink)) return false;
  if (!(slopeNormalY >= L.stableMinSlopeNormalY)) return false;
  if (!Number.isFinite(aheadRise) || Math.abs(aheadRise) > L.stableMaxAheadRise) return false;
  return true;
}
