// 停车现场交互状态机：按距离、车速和单次触发判定，不依赖 DOM 或物理模块。
// 关键动作按下一次即开始，约 1～2 秒自动完成；期间车辆移动超过阈值会自动取消，可原地重试。

export const PARKING_STATE = Object.freeze({
  IDLE: 'idle',
  FAR: 'far',
  TOO_FAST: 'tooFast',
  READY: 'ready',
  IN_PROGRESS: 'inProgress',
  COMPLETED: 'completed',
});

export const PARKING_REASON = Object.freeze({
  NONE: null,
  NO_TARGET: 'noTarget',
  OUT_OF_RANGE: 'outOfRange',
  TOO_FAST: 'tooFast',
  AIRBORNE: 'airborne',
  MOVED: 'moved',
  CANCELLED: 'cancelled',
});

export const PARKING_EVENT = Object.freeze({
  FEEDBACK: 'parking.feedback',
  STARTED: 'parking.started',
  PROGRESS: 'parking.progress',
  CANCELLED: 'parking.cancelled',
  COMPLETED: 'parking.completed',
});

export const PARKING_DEFAULTS = Object.freeze({
  radiusM: 8,
  stopSpeedKmh: 5,
  cancelSpeedKmh: 3,
  minDurationSec: 1,
  maxDurationSec: 2,
  defaultDurationSec: 1.5,
  feedbackDeadlineMs: 100,
});

function finite(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value, lo, hi) {
  return value < lo ? lo : (value > hi ? hi : value);
}

function resolveDuration(interaction) {
  const raw = interaction?.durationSec;
  let value = PARKING_DEFAULTS.defaultDurationSec;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    value = raw;
  } else if (Array.isArray(raw) && raw.length >= 2) {
    const lo = finite(raw[0], PARKING_DEFAULTS.minDurationSec);
    const hi = finite(raw[1], PARKING_DEFAULTS.maxDurationSec);
    value = (lo + hi) * 0.5;
  }
  // 声明时长低于关键动作下限（1 s）即视为“普通动作”：按一次立即完成，不走 1～2 s 机械过程。
  if (value < PARKING_DEFAULTS.minDurationSec) {
    return { durationSec: Math.max(0, value), immediate: true };
  }
  return {
    durationSec: clamp(value, PARKING_DEFAULTS.minDurationSec, PARKING_DEFAULTS.maxDurationSec),
    immediate: false,
  };
}

export class ParkingInteractionController {
  constructor(options = {}) {
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;
    this.target = null;
    this.state = PARKING_STATE.IDLE;
    this.reason = PARKING_REASON.NO_TARGET;
    this.progress = 0;
    this.distanceM = Infinity;
    this.speedKmh = 0;
    this.grounded = true;
    this.durationSec = PARKING_DEFAULTS.defaultDurationSec;
    this._wasTriggerDown = false;
    this._startedAtMs = null;
    this.feedbackAtMs = null;
    this.feedbackDeadlineMs = PARKING_DEFAULTS.feedbackDeadlineMs;
  }

  setTarget(target) {
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.z)) {
      this.target = null;
      this.durationSec = PARKING_DEFAULTS.defaultDurationSec;
      this._resetState(PARKING_STATE.IDLE, PARKING_REASON.NO_TARGET);
      return this.getState();
    }
    const resolved = resolveDuration(target.interaction || target);
    this.durationSec = resolved.durationSec;
    const stopSpeedKmh = Math.max(0, finite(target.stopSpeedKmh, PARKING_DEFAULTS.stopSpeedKmh));
    const cancelSpeedKmh = Math.max(0, finite(target.cancelSpeedKmh, PARKING_DEFAULTS.cancelSpeedKmh));
    this.target = {
      id: String(target.id ?? ''),
      x: target.x,
      z: target.z,
      radiusM: clamp(finite(target.radiusM, PARKING_DEFAULTS.radiusM), 1, 50),
      stopSpeedKmh,
      cancelSpeedKmh,
      // 过程动作必须降到取消阈值以下才能起步，避免显示“可按”却一按就因 >3 km/h 取消。
      startSpeedKmh: resolved.immediate ? stopSpeedKmh : cancelSpeedKmh,
      durationSec: resolved.durationSec,
      immediate: resolved.immediate,
      actionKey: target.actionKey || 'interact',
      actionLabel: target.actionLabel || '',
      record: target.record || null,
    };
    this._resetState(PARKING_STATE.FAR, PARKING_REASON.OUT_OF_RANGE);
    return this.getState();
  }

  _resetState(state, reason) {
    this.state = state;
    this.reason = reason;
    this.progress = 0;
    this._wasTriggerDown = false;
    this._startedAtMs = null;
  }

  cancel(reason = PARKING_REASON.CANCELLED) {
    if (this.state !== PARKING_STATE.IN_PROGRESS) return this.getState();
    this.progress = 0;
    this._startedAtMs = null;
    if (this.distanceM > this.target.radiusM) {
      this.state = PARKING_STATE.FAR;
      this.reason = PARKING_REASON.OUT_OF_RANGE;
    } else {
      this.state = PARKING_STATE.READY;
      this.reason = reason;
    }
    // 保留 _wasTriggerDown：若玩家仍按住按键，必须先松开再按一次才会重试。
    this._emit(PARKING_EVENT.CANCELLED, { reason });
    return this.getState();
  }

  _emit(type, extra = {}) {
    if (this.onEvent) this.onEvent({ type, ...extra });
  }

  update({ x, z, speedKmh = 0, grounded = true, dt = 0, nowMs, trigger = false, pressed = false, holding = false } = {}) {
    this.speedKmh = Math.abs(finite(speedKmh, 0));
    this.grounded = grounded === true;
    const triggerDown = !!trigger || !!pressed || !!holding;
    // 一次按下只触发一帧；按住不放不会重复触发，松开也不会取消进行中的动作。
    const pressedNow = triggerDown && !this._wasTriggerDown;
    this._wasTriggerDown = triggerDown;

    if (!this.target) {
      this.state = PARKING_STATE.IDLE;
      this.reason = PARKING_REASON.NO_TARGET;
      this.progress = 0;
      return this.getState();
    }

    this.distanceM = Math.hypot(finite(x, 0) - this.target.x, finite(z, 0) - this.target.z);

    if (this.state === PARKING_STATE.COMPLETED) return this.getState();

    if (this.state === PARKING_STATE.IN_PROGRESS) {
      if (!this.grounded || this.speedKmh > this.target.cancelSpeedKmh || this.distanceM > this.target.radiusM) {
        this.cancel(this.grounded ? PARKING_REASON.MOVED : PARKING_REASON.AIRBORNE);
        return this.getState();
      }
      let nextProgress = this.progress;
      if (Number.isFinite(nowMs) && this._startedAtMs !== null) {
        const elapsed = Math.max(0, nowMs - this._startedAtMs) / 1000;
        nextProgress = Math.max(nextProgress, elapsed / this.durationSec);
      } else {
        nextProgress += Math.max(0, finite(dt, 0)) / this.durationSec;
      }
      this.progress = Math.min(1, nextProgress);
      if (this.progress >= 1) {
        this.state = PARKING_STATE.COMPLETED;
        this.reason = PARKING_REASON.NONE;
        this._emit(PARKING_EVENT.COMPLETED, {
          progress: 1,
          durationSec: this.durationSec,
          record: this.target.record,
          elapsedMs: Number.isFinite(nowMs) && this._startedAtMs !== null ? Math.max(0, nowMs - this._startedAtMs) : null,
        });
        return this.getState();
      }
      this._emit(PARKING_EVENT.PROGRESS, { progress: this.progress, durationSec: this.durationSec });
      return this.getState();
    }

    if (this.distanceM > this.target.radiusM) {
      this.state = PARKING_STATE.FAR;
      this.reason = PARKING_REASON.OUT_OF_RANGE;
      this.progress = 0;
      this._startedAtMs = null;
      return this.getState();
    }
    // 腾空经过停车圈不能操作：先落地再判断低速。
    if (!this.grounded) {
      this.state = PARKING_STATE.TOO_FAST;
      this.reason = PARKING_REASON.AIRBORNE;
      this.progress = 0;
      this._startedAtMs = null;
      return this.getState();
    }
    if (this.speedKmh > this.target.startSpeedKmh) {
      this.state = PARKING_STATE.TOO_FAST;
      this.reason = PARKING_REASON.TOO_FAST;
      this.progress = 0;
      this._startedAtMs = null;
      return this.getState();
    }

    this.state = PARKING_STATE.READY;
    this.reason = PARKING_REASON.NONE;
    this.progress = 0;

    if (pressedNow) {
      const stamp = Number.isFinite(nowMs) ? nowMs : 0;
      this._startedAtMs = stamp;
      this.feedbackAtMs = stamp;
      // 同步发出反馈事件，保证按键后的首帧内就有视觉、声音或手柄反馈。
      this._emit(PARKING_EVENT.FEEDBACK, {
        progress: 0,
        durationSec: this.durationSec,
        actionKey: this.target.actionKey,
        feedbackDeadlineMs: PARKING_DEFAULTS.feedbackDeadlineMs,
      });
      this._emit(PARKING_EVENT.STARTED, { durationSec: this.durationSec, actionKey: this.target.actionKey });
      if (this.target.immediate) {
        // 普通动作：按一次立即完成，同一帧内结算。
        this.state = PARKING_STATE.COMPLETED;
        this.reason = PARKING_REASON.NONE;
        this.progress = 1;
        this._emit(PARKING_EVENT.COMPLETED, {
          progress: 1,
          durationSec: this.durationSec,
          record: this.target.record,
          elapsedMs: 0,
        });
        return this.getState();
      }
      this.state = PARKING_STATE.IN_PROGRESS;
      this.reason = PARKING_REASON.NONE;
      this.progress = 0;
    }
    return this.getState();
  }

  getState() {
    return {
      state: this.state,
      reason: this.reason,
      progress: this.progress,
      distanceM: this.distanceM,
      speedKmh: this.speedKmh,
      grounded: this.grounded,
      durationSec: this.durationSec,
      immediate: !!(this.target && this.target.immediate),
      target: this.target,
    };
  }
}

export function createParkingInteractionController(options = {}) {
  return new ParkingInteractionController(options);
}
