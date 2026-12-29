// 双车独立状态槽（纯逻辑）：解锁判定、当前车辆、每车四驱模式、最近稳定位置与存档序列化。
// 不依赖 DOM / three.js / 物理实现；物理对象与模型由主程序按槽位各自持有。
// 切车只切换“当前车辆”指针，绝不复制另一辆车的坐标、朝向或物理状态。
import { MISSION_BY_ID, PICKUP_SPAWN } from './mission-data.js';

export const VEHICLE_SANDRAIL = 'sandrail';
export const VEHICLE_PICKUP = 'pickup';
export const VEHICLE_IDS = Object.freeze([VEHICLE_SANDRAIL, VEHICLE_PICKUP]);
export const SANDRAIL_SPAWN = Object.freeze({ x: 940, z: -800 });
export const DRIVE_MODES = Object.freeze(['4H', '4L']);
export const DEFAULT_DRIVE_MODE = '4H';

export const SWITCH_REASON = Object.freeze({
  UNKNOWN_VEHICLE: 'vehicle.unknown',
  LOCKED: 'vehicle.locked',
  SAME: 'vehicle.same',
});

// 脱困不得把车送回北杆：北杆现场交互点这一半径内不记录稳定位置。
export const STABLE_FORBIDDEN_RADIUS_M = 60;

const NORTH_POLE = MISSION_BY_ID.M03?.interaction?.point || { x: 650, z: -1250 };

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizePose(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!finite(raw.x) || !finite(raw.z)) return null;
  return {
    x: raw.x,
    y: finite(raw.y) ? raw.y : 0,
    z: raw.z,
    yaw: finite(raw.yaw) ? raw.yaw : 0,
  };
}

function normalizeDriveMode(mode) {
  if (typeof mode !== 'string') return null;
  const value = mode.trim().toUpperCase();
  return DRIVE_MODES.includes(value) ? value : null;
}

export function defaultPose(vehicleId) {
  return vehicleId === VEHICLE_PICKUP
    ? { x: PICKUP_SPAWN.x, y: 0, z: PICKUP_SPAWN.z, yaw: 0 }
    : { x: SANDRAIL_SPAWN.x, y: 0, z: SANDRAIL_SPAWN.z, yaw: 0 };
}

export class VehicleSlots {
  constructor(initial = null) {
    this.reset();
    if (initial) this.load(initial);
  }

  reset() {
    this.unlocked = new Set([VEHICLE_SANDRAIL]);
    this.current = VEHICLE_SANDRAIL;
    this.driveModes = { [VEHICLE_SANDRAIL]: null, [VEHICLE_PICKUP]: DEFAULT_DRIVE_MODE };
    this.positions = { [VEHICLE_SANDRAIL]: null, [VEHICLE_PICKUP]: null };
    this.stable = { [VEHICLE_SANDRAIL]: null, [VEHICLE_PICKUP]: null };
    return this;
  }

  isUnlocked(id) { return this.unlocked.has(id); }

  unlock(id) {
    if (!VEHICLE_IDS.includes(id)) return false;
    const before = this.unlocked.size;
    this.unlocked.add(id);
    return this.unlocked.size !== before;
  }

  getUnlocked() { return VEHICLE_IDS.filter((id) => this.unlocked.has(id)); }

  canSwitch(id) {
    if (!VEHICLE_IDS.includes(id)) return { ok: false, reason: SWITCH_REASON.UNKNOWN_VEHICLE };
    if (!this.unlocked.has(id)) return { ok: false, reason: SWITCH_REASON.LOCKED };
    if (id === this.current) return { ok: false, reason: SWITCH_REASON.SAME };
    return { ok: true, reason: null };
  }

  // 只切换当前指针；两辆车各自的位置 / 朝向 / 物理状态保持不变。
  switchTo(id) {
    const check = this.canSwitch(id);
    if (!check.ok) return { ...check, previous: this.current, current: this.current };
    const previous = this.current;
    this.current = id;
    return { ok: true, reason: null, previous, current: id };
  }

  getDriveMode(id) { return this.driveModes[id] ?? null; }

  setDriveMode(id, mode) {
    if (!VEHICLE_IDS.includes(id)) return null;
    const normalized = normalizeDriveMode(mode);
    if (!normalized) return this.driveModes[id] ?? null;
    this.driveModes[id] = id === VEHICLE_PICKUP ? normalized : null;
    return this.driveModes[id];
  }

  recordPosition(id, pose) {
    if (!VEHICLE_IDS.includes(id)) return null;
    const normalized = normalizePose(pose);
    if (!normalized) return null;
    this.positions[id] = normalized;
    return normalized;
  }

  getPosition(id) { return this.positions[id] ? { ...this.positions[id] } : null; }

  // 只接受可行驶稳定位置；北杆交互点附近一律拒绝，保证脱困不会把车送回北杆。
  recordStable(id, pose) {
    if (!VEHICLE_IDS.includes(id)) return null;
    const normalized = normalizePose(pose);
    if (!normalized) return null;
    if (Math.hypot(normalized.x - NORTH_POLE.x, normalized.z - NORTH_POLE.z) < STABLE_FORBIDDEN_RADIUS_M) return null;
    this.stable[id] = normalized;
    return normalized;
  }

  getStable(id) {
    const pose = this.stable[id];
    return pose ? { ...pose } : defaultPose(id);
  }

  serialize() {
    return {
      version: 1,
      unlocked: this.getUnlocked(),
      current: this.current,
      driveModes: { ...this.driveModes },
      positions: {
        [VEHICLE_SANDRAIL]: this.positions[VEHICLE_SANDRAIL] ? { ...this.positions[VEHICLE_SANDRAIL] } : null,
        [VEHICLE_PICKUP]: this.positions[VEHICLE_PICKUP] ? { ...this.positions[VEHICLE_PICKUP] } : null,
      },
      stable: {
        [VEHICLE_SANDRAIL]: this.stable[VEHICLE_SANDRAIL] ? { ...this.stable[VEHICLE_SANDRAIL] } : null,
        [VEHICLE_PICKUP]: this.stable[VEHICLE_PICKUP] ? { ...this.stable[VEHICLE_PICKUP] } : null,
      },
    };
  }

  load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return this;
    // 完整重置后再读入，避免不完整快照把上一槽的解锁与位置残留下来。
    this.reset();
    if (Array.isArray(snapshot.unlocked)) {
      this.unlocked = new Set([VEHICLE_SANDRAIL, ...snapshot.unlocked.filter((id) => VEHICLE_IDS.includes(id))]);
    }
    if (typeof snapshot.current === 'string' && this.unlocked.has(snapshot.current)) {
      this.current = snapshot.current;
    } else {
      this.current = VEHICLE_SANDRAIL;
    }
    if (snapshot.driveModes && typeof snapshot.driveModes === 'object') {
      for (const id of VEHICLE_IDS) {
        if (id === VEHICLE_PICKUP) {
          this.driveModes[id] = normalizeDriveMode(snapshot.driveModes[id]) || DEFAULT_DRIVE_MODE;
        } else {
          this.driveModes[id] = null;
        }
      }
    }
    for (const id of VEHICLE_IDS) {
      this.positions[id] = normalizePose(snapshot.positions?.[id]);
      this.stable[id] = normalizePose(snapshot.stable?.[id]);
    }
    return this;
  }

  static deserialize(snapshot) { return new VehicleSlots(snapshot); }
}

export function createVehicleSlots(initial = null) { return new VehicleSlots(initial); }
