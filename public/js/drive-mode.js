// 皮卡四驱模式规则：只有 4H / 4L 两档，默认 4H，约 15 km/h 以下切换。
// 纯逻辑模块，不依赖 DOM 或物理实现；物理层读取 getState().params 的倍率接入现有公式。
// 4L 以更低终传、更大轮端扭矩与更缓油门响应实现，不引入差速锁或额外齿盘升级链。
export const DRIVE_MODE = Object.freeze({
  HIGH: '4H',
  LOW: '4L',
});

export const DRIVE_MODES = Object.freeze([DRIVE_MODE.HIGH, DRIVE_MODE.LOW]);

export const DRIVE_MODE_RULES = Object.freeze({
  switchMaxKmh: 15,
  transitionSec: 0.35,
});

export const DRIVE_EVENT = Object.freeze({
  MODE_CHANGED: 'drive.modeChanged',
  SWITCH_REJECTED: 'drive.switchRejected',
});

export const DRIVE_REASONS = Object.freeze({
  TOO_FAST: 'drive.tooFast',
  INVALID_MODE: 'drive.invalidMode',
  INVALID_SPEED: 'drive.invalidSpeed',
  VEHICLE_UNSUPPORTED: 'drive.vehicleUnsupported',
});

// 相对基础皮卡传动系的倍率。数值是 M2 逻辑基线，后续实机只标定这里。
export const DRIVE_MODE_CONFIG = Object.freeze({
  [DRIVE_MODE.HIGH]: Object.freeze({
    id: DRIVE_MODE.HIGH,
    labelKey: 'drive.mode.4h',
    shortLabel: '4H',
    finalDriveMultiplier: 1.00,
    wheelTorqueMultiplier: 1.00,
    throttleResponse: 1.00,
    engineBraking: 1.00,
    maxRecommendedKmh: 110,
  }),
  [DRIVE_MODE.LOW]: Object.freeze({
    id: DRIVE_MODE.LOW,
    labelKey: 'drive.mode.4l',
    shortLabel: '4L',
    finalDriveMultiplier: 2.10,
    wheelTorqueMultiplier: 2.10,
    throttleResponse: 0.62,
    engineBraking: 1.35,
    maxRecommendedKmh: 45,
  }),
});

const EPSILON = 1e-6;

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp01(value) {
  return value < 0 ? 0 : (value > 1 ? 1 : value);
}

function normalizeMode(mode) {
  if (typeof mode !== 'string') return null;
  const value = mode.trim().toUpperCase();
  return DRIVE_MODES.includes(value) ? value : null;
}

function result(ok, reason, extra = {}) {
  return { ok, reason: reason || null, ...extra };
}

function blendConfig(from, to, t) {
  const alpha = clamp01(finite(t) ? t : 0);
  const a = DRIVE_MODE_CONFIG[from];
  const b = DRIVE_MODE_CONFIG[to];
  return {
    finalDriveMultiplier: a.finalDriveMultiplier + (b.finalDriveMultiplier - a.finalDriveMultiplier) * alpha,
    wheelTorqueMultiplier: a.wheelTorqueMultiplier + (b.wheelTorqueMultiplier - a.wheelTorqueMultiplier) * alpha,
    throttleResponse: a.throttleResponse + (b.throttleResponse - a.throttleResponse) * alpha,
    engineBraking: a.engineBraking + (b.engineBraking - a.engineBraking) * alpha,
    maxRecommendedKmh: a.maxRecommendedKmh + (b.maxRecommendedKmh - a.maxRecommendedKmh) * alpha,
    blend: alpha,
  };
}

export function isDriveModeSupported(vehicleId) {
  return vehicleId === 'pickup';
}

export function isDriveMode(mode) {
  return normalizeMode(mode) !== null;
}

export function getDriveModeConfig(mode) {
  const normalized = normalizeMode(mode);
  return normalized ? DRIVE_MODE_CONFIG[normalized] : null;
}

export class DriveModeController {
  constructor(options = {}) {
    this.vehicleId = options.vehicleId || 'pickup';
    this.mode = normalizeMode(options.initialMode) || DRIVE_MODE.HIGH;
    this.transitionSec = finite(options.transitionSec)
      ? Math.max(0.05, options.transitionSec)
      : DRIVE_MODE_RULES.transitionSec;
    this.speedKmh = finite(options.speedKmh) ? Math.abs(options.speedKmh) : 0;
    this._previousMode = this.mode;
    this._blend = 1;
  }

  getMode() {
    return this.mode;
  }

  getSpeedKmh() {
    return this.speedKmh;
  }

  canSwitch(mode, speedKmh = this.speedKmh) {
    if (!isDriveModeSupported(this.vehicleId)) {
      return result(false, DRIVE_REASONS.VEHICLE_UNSUPPORTED);
    }
    const target = normalizeMode(mode);
    if (!target) return result(false, DRIVE_REASONS.INVALID_MODE);
    if (!finite(speedKmh)) return result(false, DRIVE_REASONS.INVALID_SPEED);
    if (Math.abs(speedKmh) > DRIVE_MODE_RULES.switchMaxKmh + EPSILON) {
      return result(false, DRIVE_REASONS.TOO_FAST, {
        maxKmh: DRIVE_MODE_RULES.switchMaxKmh,
        speedKmh: Math.abs(speedKmh),
      });
    }
    if (target === this.mode) {
      return result(true, null, { unchanged: true, mode: this.mode });
    }
    return result(true, null, { unchanged: false, mode: target });
  }

  setMode(mode, speedKmh = this.speedKmh) {
    const target = normalizeMode(mode);
    const switched = this.switchMode(target, speedKmh);
    return switched;
  }

  switchMode(mode, speedKmh = this.speedKmh) {
    if (!isDriveModeSupported(this.vehicleId)) {
      return result(false, DRIVE_REASONS.VEHICLE_UNSUPPORTED, {
        events: [{ type: DRIVE_EVENT.SWITCH_REJECTED, reason: DRIVE_REASONS.VEHICLE_UNSUPPORTED }],
      });
    }
    const target = normalizeMode(mode);
    if (!target) {
      return result(false, DRIVE_REASONS.INVALID_MODE, {
        events: [{ type: DRIVE_EVENT.SWITCH_REJECTED, reason: DRIVE_REASONS.INVALID_MODE }],
      });
    }
    if (!finite(speedKmh)) {
      return result(false, DRIVE_REASONS.INVALID_SPEED, {
        events: [{ type: DRIVE_EVENT.SWITCH_REJECTED, reason: DRIVE_REASONS.INVALID_SPEED }],
      });
    }
    const speed = Math.abs(speedKmh);
    this.speedKmh = speed;
    if (speed > DRIVE_MODE_RULES.switchMaxKmh + EPSILON) {
      const event = { type: DRIVE_EVENT.SWITCH_REJECTED, reason: DRIVE_REASONS.TOO_FAST };
      return result(false, DRIVE_REASONS.TOO_FAST, {
        maxKmh: DRIVE_MODE_RULES.switchMaxKmh,
        speedKmh: speed,
        mode: this.mode,
        events: [event],
      });
    }
    if (target === this.mode) {
      return result(true, null, {
        unchanged: true,
        previousMode: this.mode,
        mode: this.mode,
        events: [],
      });
    }
    const previousMode = this.mode;
    this._previousMode = previousMode;
    this.mode = target;
    this._blend = 0;
    return result(true, null, {
      unchanged: false,
      previousMode,
      mode: target,
      speedKmh: speed,
      events: [{ type: DRIVE_EVENT.MODE_CHANGED, from: previousMode, to: target, speedKmh: speed }],
    });
  }

  toggle(speedKmh = this.speedKmh) {
    const target = this.mode === DRIVE_MODE.HIGH ? DRIVE_MODE.LOW : DRIVE_MODE.HIGH;
    return this.switchMode(target, speedKmh);
  }

  update(dt, speedKmh = this.speedKmh) {
    if (finite(speedKmh)) this.speedKmh = Math.abs(speedKmh);
    const step = finite(dt) && dt > 0 ? dt : 0;
    if (this._blend < 1) {
      this._blend = Math.min(1, this._blend + step / Math.max(EPSILON, this.transitionSec));
    }
    return this.getState();
  }

  getState() {
    const params = this._blend < 1
      ? blendConfig(this._previousMode, this.mode, this._blend)
      : { ...DRIVE_MODE_CONFIG[this.mode], blend: 1 };
    return {
      vehicleId: this.vehicleId,
      mode: this.mode,
      previousMode: this._previousMode,
      speedKmh: this.speedKmh,
      switchMaxKmh: DRIVE_MODE_RULES.switchMaxKmh,
      canToggle: isDriveModeSupported(this.vehicleId)
        && this.speedKmh <= DRIVE_MODE_RULES.switchMaxKmh + EPSILON,
      transitioning: this._blend < 1,
      params,
    };
  }

  // 供物理层接入：4L 油门曲线更缓，但保留原始输入作为上层状态。
  shapeThrottle(throttle) {
    const input = finite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;
    const response = DRIVE_MODE_CONFIG[this.mode].throttleResponse;
    // 对低开度作更明显抑制，接近全油门时仍可请求完整扭矩。
    const shaped = Math.pow(input, 1 + (1 - response) * 1.4);
    return clamp01(shaped);
  }

  serialize() {
    return {
      version: 1,
      vehicleId: this.vehicleId,
      mode: this.mode,
    };
  }

  load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return this;
    if (typeof snapshot.vehicleId === 'string') this.vehicleId = snapshot.vehicleId;
    const mode = normalizeMode(snapshot.mode);
    if (mode) {
      this.mode = mode;
      this._previousMode = mode;
      this._blend = 1;
    }
    return this;
  }

  static deserialize(snapshot) {
    return new DriveModeController().load(snapshot);
  }
}

export function createDriveModeController(options = {}) {
  return new DriveModeController(options);
}



