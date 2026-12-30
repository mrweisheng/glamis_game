// 存档核心：3 个槽位、版本迁移、容错读写与可选自动保存控制器。
// 纯逻辑模块，不直接依赖 DOM；浏览器 localStorage 与 Node 测试存储均可注入。
// 每槽使用双副本（A = 旧版主键，B = 备用键）加单键有效指针：
// 写入先写非活动副本并回读校验，最后切换指针；任一时刻至少保留上一份有效副本。
import { MISSION_DATA, MISSION_BY_ID, PICKUP_SPAWN, getNewGameStart } from './mission-data.js';
import { MISSION_STATUS } from './mission-status.js';
import { STABLE_FORBIDDEN_RADIUS_M, PICKUP_RECOVERY_ANCHOR } from './vehicle-slots.js';
import { normalizeRouteState } from './route-progress.js';
import { EXPLORATION, BITMAP_ENCODING, decodeBitmapRle } from './exploration.js';

export const SAVE_VERSION = 1;
export const SAVE_SLOT_COUNT = 3;
export const SAVE_AUTO_INTERVAL_MS = 45000;
export const SAVE_KEY_PREFIX = 'glamis-save-slot-';

export const SAVE_REASONS = Object.freeze({
  NOT_FOUND: 'save.notFound',
  CORRUPT: 'save.corrupt',
  INCOMPATIBLE: 'save.incompatible',
  STORAGE_ERROR: 'save.storageError',
  INVALID_SLOT: 'save.invalidSlot',
  INVALID_SNAPSHOT: 'save.invalidSnapshot',
  VERIFY_ERROR: 'save.verifyError',
});

export const GAMEPLAY_SETTING_KEYS = Object.freeze(['skin', 'gravity', 'grip', 'softness', 'steerAssist', 'wheelieControl', 'autoTrans']);
const GAMEPLAY_RANGES = Object.freeze({ gravity: [1, 20], grip: [0.5, 1.5], softness: [0.4, 2] });
const WORLD_LIMIT_M = 8500;
// 探索规格只从 exploration.js 读取，避免扩展地图时两处硬编码漂移。
const EXPLORATION_GRID = EXPLORATION.gridSize;
const EXPLORATION_BITMAP_BYTES = EXPLORATION_GRID * EXPLORATION_GRID;
const EXPLORATION_WORLD_SIZE = EXPLORATION.worldSize;
const EXPLORATION_CELL_SIZE = EXPLORATION.cellSize;
const VALID_MISSION_STATUS = new Set(Object.values(MISSION_STATUS));
const MISSION_ID_SET = new Set(MISSION_DATA.map((m) => m.id));
const NORTH_POLE = MISSION_BY_ID.M03?.interaction?.point || { x: 650, z: -1250 };

const VEHICLE_IDS = Object.freeze(['sandrail', 'pickup']);
const PLAYABLE_VEHICLE_IDS = new Set(VEHICLE_IDS);
const DRIVE_MODE_VALUES = new Set(['4H', '4L']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson(value, fallback = null) {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

function normalizeSlot(slot) {
  const n = typeof slot === 'string' && slot.trim() !== '' ? Number(slot) : slot;
  return Number.isInteger(n) && n >= 1 && n <= SAVE_SLOT_COUNT ? n : null;
}

function normalizeDriveMode(mode) {
  if (typeof mode !== 'string') return null;
  const next = mode.toUpperCase();
  return DRIVE_MODE_VALUES.has(next) ? next : null;
}

function inWorld(x, z) {
  return Math.abs(x) <= WORLD_LIMIT_M && Math.abs(z) <= WORLD_LIMIT_M;
}

function normalizePosition(raw) {
  let x;
  let y;
  let z;
  if (Array.isArray(raw) && raw.length >= 3) {
    [x, y, z] = raw;
  } else if (isPlainObject(raw)) {
    x = raw.x;
    y = raw.y ?? 0;
    z = raw.z;
  }
  if (![x, y, z].every(Number.isFinite)) return null;
  if (!inWorld(x, z)) return null;
  return { x, y, z };
}

function finiteArray(value, len) {
  return Array.isArray(value)
    && value.length >= len
    && value.slice(0, len).every((n) => typeof n === 'number' && Number.isFinite(n));
}

// 只保留可验证的物理字段：位置、四元数与速度必须有限，四元数不能退化为零向量。
function normalizePhysics(raw, warnings) {
  if (!isPlainObject(raw)) return {};
  if (raw.p !== undefined && !finiteArray(raw.p, 3)) { warnings.push('vehicle.physics.position'); return {}; }
  if (raw.q !== undefined) {
    if (!finiteArray(raw.q, 4)) { warnings.push('vehicle.physics.quaternion'); return {}; }
    const len2 = raw.q.slice(0, 4).reduce((sum, n) => sum + n * n, 0);
    if (!(len2 > 1e-8)) { warnings.push('vehicle.physics.quaternion'); return {}; }
  }
  if (raw.v !== undefined && !finiteArray(raw.v, 3)) { warnings.push('vehicle.physics.velocity'); return {}; }
  if (raw.angVelB !== undefined && !finiteArray(raw.angVelB, 3)) { warnings.push('vehicle.physics.angularVelocity'); return {}; }
  if (raw.wheels !== undefined && !Array.isArray(raw.wheels)) { warnings.push('vehicle.physics.wheels'); return {}; }
  return cloneJson(raw, {});
}

function normalizeVehicle(raw, vehicleId, warnings) {
  const base = {
    position: null,
    yaw: 0,
    physics: {},
    driveMode: vehicleId === 'pickup' ? '4H' : null,
  };
  if (!isPlainObject(raw)) return base;
  const rawPos = raw.position ?? raw.pos ?? raw.p;
  const position = normalizePosition(rawPos) || null;
  if (rawPos !== undefined && rawPos !== null && !position) warnings.push(`${vehicleId}.position`);
  const physics = normalizePhysics(raw.physics, warnings);
  return {
    position,
    yaw: Number.isFinite(raw.yaw) ? raw.yaw : 0,
    physics,
    driveMode: vehicleId === 'pickup'
      ? (normalizeDriveMode(raw.driveMode) || '4H')
      : null,
  };
}

function normalizeStablePositions(raw, warnings) {
  const out = { sandrail: null, pickup: null };
  if (!isPlainObject(raw)) return out;
  for (const id of VEHICLE_IDS) {
    const value = raw[id];
    const position = normalizePosition(value);
    if (!position) {
      if (value !== undefined && value !== null) warnings.push(`${id}.stablePosition`);
      continue;
    }
    // 禁区校验：北杆交互点附近不得作为脱困稳定点，防止把车送回北杆。
    if (Math.hypot(position.x - NORTH_POLE.x, position.z - NORTH_POLE.z) < STABLE_FORBIDDEN_RADIUS_M) {
      warnings.push(`${id}.stablePosition.forbiddenZone`);
      continue;
    }
    out[id] = {
      ...position,
      yaw: Number.isFinite(value?.yaw) ? value.yaw : 0,
    };
  }
  return out;
}

function normalizeNodes(raw, exploration, warnings) {
  const source = isPlainObject(raw) ? raw : exploration?.activeNodes;
  if (Array.isArray(source)) {
    const out = {};
    for (const id of source) {
      if (typeof id === 'string' && id) out[id] = { activated: true };
    }
    return out;
  }
  if (!isPlainObject(source)) return {};
  const out = {};
  for (const [id, node] of Object.entries(source)) {
    if (!id) continue;
    if (node && typeof node === 'object' && (node.x !== undefined || node.z !== undefined)) {
      if (!Number.isFinite(node.x) || !Number.isFinite(node.z) || !inWorld(node.x, node.z)) {
        warnings.push('exploration.node');
        continue;
      }
      out[id] = cloneJson(node, {});
    } else {
      out[id] = cloneJson(node, {});
    }
  }
  return out;
}

function normalizeWorldChanges(raw, missions) {
  const source = Array.isArray(raw) ? raw : missions?.worldChanges;
  if (!Array.isArray(source)) return [];
  return [...new Set(source.filter((item) => typeof item === 'string' && item))];
}

// 槽内只保存影响驾驶的偏好（白名单）；画质、声音、按键、舒适度等属于设备级设置，不进存档。
function normalizeGameplaySettings(raw, warnings) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  if (typeof raw.skin === 'string' && raw.skin.trim()) out.skin = raw.skin.trim().slice(0, 32);
  for (const [key, [lo, hi]] of Object.entries(GAMEPLAY_RANGES)) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key]) && raw[key] >= lo && raw[key] <= hi) {
      out[key] = raw[key];
    } else warnings.push(`settings.gameplay.${key}`);
  }
  for (const key of ['steerAssist', 'wheelieControl', 'autoTrans']) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
    else warnings.push(`settings.gameplay.${key}`);
  }
  return out;
}

function normalizeSettings(raw, warnings) {
  const settings = isPlainObject(raw) ? cloneJson(raw, {}) : {};
  settings.gameplay = normalizeGameplaySettings(settings.gameplay, warnings);
  return settings;
}

function normalizeUnlockedVehicles(raw, missions) {
  const source = Array.isArray(raw)
    ? raw
    : (Array.isArray(missions?.unlockedVehicles) ? missions.unlockedVehicles : []);
  const out = ['sandrail'];
  for (const id of source) {
    if (PLAYABLE_VEHICLE_IDS.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

// 任务快照白名单：只接受已知任务 ID、合法状态和合法路线进度，未知字段丢弃。
function normalizeMissions(raw, warnings) {
  if (!isPlainObject(raw)) return {};
  const out = cloneJson(raw, {});
  if (raw.status !== undefined) {
    const status = {};
    if (isPlainObject(raw.status)) {
      for (const [id, value] of Object.entries(raw.status)) {
        if (!MISSION_ID_SET.has(id)) { warnings.push('missions.unknownId'); continue; }
        if (!VALID_MISSION_STATUS.has(value)) { warnings.push('missions.invalidStatus'); continue; }
        status[id] = value;
      }
    } else warnings.push('missions.status');
    out.status = status;
  }
  if (out.trackedId !== undefined && (typeof out.trackedId !== 'string' || !MISSION_BY_ID[out.trackedId])) {
    out.trackedId = null;
  }
  for (const key of ['discoveredBy', 'discoveredAt', 'completedAt', 'relatedUnlockable']) {
    if (out[key] === undefined) continue;
    if (!isPlainObject(out[key])) { delete out[key]; continue; }
    const filtered = {};
    for (const [id, value] of Object.entries(out[key])) if (MISSION_ID_SET.has(id)) filtered[id] = value;
    out[key] = filtered;
  }
  if (out.unlockedVehicles !== undefined) {
    out.unlockedVehicles = normalizeUnlockedVehicles(out.unlockedVehicles, out);
  }
  if (out.worldChanges !== undefined) {
    out.worldChanges = normalizeWorldChanges(out.worldChanges, out);
  }
  if (out.pendingRelatedDiscoveries !== undefined) {
    if (!isPlainObject(out.pendingRelatedDiscoveries)) delete out.pendingRelatedDiscoveries;
    else {
      const filtered = {};
      for (const [id, list] of Object.entries(out.pendingRelatedDiscoveries)) {
        if (!MISSION_ID_SET.has(id) || !Array.isArray(list)) continue;
        filtered[id] = [...new Set(list.filter((x) => MISSION_ID_SET.has(x)))];
      }
      out.pendingRelatedDiscoveries = filtered;
    }
  }
  if (out.routeProgress !== undefined) {
    const progress = {};
    if (isPlainObject(out.routeProgress)) {
      for (const [id, state] of Object.entries(out.routeProgress)) {
        if (!MISSION_ID_SET.has(id) || !isPlainObject(state)) continue;
        const def = MISSION_BY_ID[id]?.route;
        if (!def) continue;
        // 路线版本升级时，旧的部分进度回退到第一步；已完成任务仍保留完成状态与可验证的分支记录。
        progress[id] = normalizeRouteState(def, state, {
          missionCompleted: isPlainObject(out.status) && out.status[id] === MISSION_STATUS.COMPLETED,
        });
      }
    }
    out.routeProgress = progress;
  }
  return out;
}

function decodeBase64Bytes(text) {
  try {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

// 探索快照校验：地图尺寸、网格与位图长度必须匹配当前世界，否则退回空探索并记录警告。
function normalizeExploration(raw, warnings) {
  if (!isPlainObject(raw)) return {};
  if (raw.worldSize !== undefined && raw.worldSize !== EXPLORATION_WORLD_SIZE) {
    warnings.push('exploration.worldSize');
    return {};
  }
  if (raw.cellSize !== undefined && raw.cellSize !== EXPLORATION_CELL_SIZE) {
    warnings.push('exploration.cellSize');
    return {};
  }
  let bytes = null;
  let encodingOk = true;
  if (typeof raw.bitmap === 'string' && raw.bitmap.length > 0) {
    bytes = decodeBase64Bytes(raw.bitmap);
    if (bytes && raw.bitmapEncoding === BITMAP_ENCODING.RLE) {
      bytes = decodeBitmapRle(bytes, EXPLORATION_BITMAP_BYTES);
    } else if (raw.bitmapEncoding !== undefined && raw.bitmapEncoding !== BITMAP_ENCODING.RAW) {
      bytes = null;
      encodingOk = false;
    }
  } else if (Array.isArray(raw.bitmap)) {
    bytes = Uint8Array.from(raw.bitmap);
  } else if (raw.bitmap instanceof Uint8Array) {
    bytes = raw.bitmap;
  }
  if (!encodingOk) warnings.push('exploration.bitmapEncoding');
  if (!bytes || bytes.length !== EXPLORATION_BITMAP_BYTES) {
    if (raw.bitmap !== undefined && raw.bitmap !== null && raw.bitmap !== '') warnings.push('exploration.bitmap');
    return {};
  }
  const out = cloneJson(raw, {});
  out.activeNodes = normalizeNodes(raw.activeNodes, raw, warnings);
  return out;
}

function normalizeSnapshotInternal(raw, options = {}) {
  const source = isPlainObject(raw) ? raw : {};
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const warnings = [];
  const missions = normalizeMissions(source.missions, warnings);
  const exploration = normalizeExploration(source.exploration, warnings);
  const unlockedVehicles = normalizeUnlockedVehicles(source.unlockedVehicles, missions);
  const requestedVehicle = typeof source.currentVehicle === 'string'
    ? source.currentVehicle
    : 'sandrail';
  const currentVehicle = unlockedVehicles.includes(requestedVehicle)
    ? requestedVehicle
    : 'sandrail';
  const rawVehicles = isPlainObject(source.vehicles) ? source.vehicles : {};
  const vehicles = {};
  for (const id of VEHICLE_IDS) vehicles[id] = normalizeVehicle(rawVehicles[id], id, warnings);

  const snapshot = {
    version: SAVE_VERSION,
    savedAt: Number.isFinite(source.savedAt) ? source.savedAt : now,
    playTimeSec: Number.isFinite(source.playTimeSec) && source.playTimeSec >= 0
      ? source.playTimeSec
      : 0,
    missions,
    exploration,
    unlockedVehicles,
    currentVehicle,
    vehicles,
    worldChanges: normalizeWorldChanges(source.worldChanges, missions),
    nodes: normalizeNodes(source.nodes, exploration, warnings),
    lastStablePositions: normalizeStablePositions(source.lastStablePositions, warnings),
    settings: normalizeSettings(source.settings, warnings),
  };
  return { snapshot, warnings: [...new Set(warnings)] };
}

// 生成标准快照；未知的额外字段会被丢弃，避免把运行时对象或大块临时数据写进存档。
export function normalizeSnapshot(raw, options = {}) {
  return normalizeSnapshotInternal(raw, options).snapshot;
}

export function createEmptySnapshot(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const start = getNewGameStart();
  // 新档不是“没有任务状态的空对象”：显式写入开局追踪与批次 1 可用状态，
  // 让空槽直开和新建后刷新遵循同一套初始朝向、任务与稳定锚。
  const status = {};
  for (const m of MISSION_DATA) {
    if (m.type === 'main' && m.batch === 1) status[m.id] = m.id === start.trackedId ? 'tracked' : 'available';
  }
  return normalizeSnapshot({
    version: SAVE_VERSION,
    savedAt: now,
    playTimeSec: 0,
    missions: { version: 1, status, trackedId: start.trackedId },
    exploration: {},
    unlockedVehicles: ['sandrail'],
    currentVehicle: 'sandrail',
    vehicles: {
      sandrail: {
        position: { x: start.x, y: 0, z: start.z },
        yaw: start.yaw,
        physics: {},
        driveMode: null,
      },
      pickup: {
        position: { x: PICKUP_SPAWN.x, y: 0, z: PICKUP_SPAWN.z },
        yaw: 0,
        physics: {},
        driveMode: '4H',
      },
    },
    worldChanges: [],
    nodes: {},
    lastStablePositions: {
      sandrail: { x: start.x, y: 0, z: start.z, yaw: start.yaw },
      pickup: { x: PICKUP_RECOVERY_ANCHOR.x, y: 0, z: PICKUP_RECOVERY_ANCHOR.z, yaw: 0 },
    },
    settings: { gameplay: {} },
  }, { now });
}

function toLegacySnapshot(raw) {
  const legacy = { ...raw, version: SAVE_VERSION };
  legacy.missions = raw.missions ?? raw.missionState;
  legacy.exploration = raw.exploration ?? raw.explorationState;
  legacy.unlockedVehicles = raw.unlockedVehicles
    ?? raw.missions?.unlockedVehicles
    ?? raw.missionState?.unlockedVehicles;
  legacy.worldChanges = raw.worldChanges
    ?? raw.missions?.worldChanges
    ?? raw.missionState?.worldChanges;
  legacy.nodes = raw.nodes
    ?? raw.exploration?.activeNodes
    ?? raw.explorationState?.activeNodes;

  if (!isPlainObject(raw.vehicles)) {
    const player = isPlainObject(raw.player) ? raw.player : null;
    const position = player?.position ?? raw.position;
    const yaw = player?.yaw ?? raw.yaw;
    const physics = player?.physics ?? raw.physics;
    if (position != null || yaw != null || physics != null) {
      legacy.vehicles = {
        sandrail: { position, yaw, physics, driveMode: null },
      };
    }
  }
  if (!raw.lastStablePositions && raw.lastStablePosition) {
    legacy.lastStablePositions = { sandrail: raw.lastStablePosition, pickup: null };
  }
  return legacy;
}

function migrateSnapshot(raw, now) {
  if (!isPlainObject(raw)) return { ok: false, reason: SAVE_REASONS.CORRUPT };
  let version = 0;
  if (raw.version !== undefined && raw.version !== null) {
    version = typeof raw.version === 'string' ? Number(raw.version) : raw.version;
    if (!Number.isInteger(version) || version < 0) {
      return { ok: false, reason: SAVE_REASONS.CORRUPT };
    }
  }
  if (version > SAVE_VERSION) return { ok: false, reason: SAVE_REASONS.INCOMPATIBLE };
  let source = raw;
  let migratedFrom = null;
  if (version < SAVE_VERSION) {
    // 版本 0（或没有版本号）是旧存档；只做字段别名迁移，不信任其中的异常结构。
    source = toLegacySnapshot(raw);
    migratedFrom = version;
  }
  const { snapshot, warnings } = normalizeSnapshotInternal(source, { now });
  return { ok: true, snapshot, migratedFrom, warnings };
}

export function getSaveKey(slot) {
  const n = normalizeSlot(slot);
  return n === null ? null : `${SAVE_KEY_PREFIX}${n}`;
}

// 导入预览：只解析、迁移与校验，不写入任何槽位；执行前需玩家确认。
export function parseSaveText(text, options = {}) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: SAVE_REASONS.CORRUPT };
  let parsed;
  try { parsed = JSON.parse(text); } catch { return { ok: false, reason: SAVE_REASONS.CORRUPT }; }
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const migrated = migrateSnapshot(parsed, now);
  if (!migrated.ok) return { ok: false, reason: migrated.reason };
  return migrated;
}

function readStorage(storage, key) {
  try {
    if (!storage || typeof storage.getItem !== 'function') {
      return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
    }
    const text = storage.getItem(key);
    if (text == null || text === '') {
      return { ok: false, missing: true, reason: SAVE_REASONS.NOT_FOUND };
    }
    return { ok: true, text };
  } catch {
    return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
  }
}

function writeStorage(storage, key, text) {
  try {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
    }
    storage.setItem(key, text);
    return { ok: true };
  } catch {
    return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
  }
}

function removeStorage(storage, key) {
  try {
    if (!storage || typeof storage.removeItem !== 'function') {
      return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
    }
    storage.removeItem(key);
    return { ok: true };
  } catch {
    return { ok: false, reason: SAVE_REASONS.STORAGE_ERROR };
  }
}

export function getSaveCopyKey(slot, side = 'a') {
  const n = normalizeSlot(slot);
  if (n === null) return null;
  return side === 'b' ? `${SAVE_KEY_PREFIX}${n}:b` : `${SAVE_KEY_PREFIX}${n}`;
}

export function getSavePointerKey(slot) {
  const n = normalizeSlot(slot);
  return n === null ? null : `${SAVE_KEY_PREFIX}${n}:ptr`;
}

export function createSaveManager(storage, options = {}) {
  const clock = typeof options.now === 'function' ? options.now : () => Date.now();
  const timestamp = () => {
    const value = clock();
    return Number.isFinite(value) ? value : Date.now();
  };

  function readPointer(n) {
    try {
      const value = storage?.getItem?.(getSavePointerKey(n));
      return value === 'a' || value === 'b' ? value : null;
    } catch {
      return null;
    }
  }

  function writePointer(n, side) {
    return writeStorage(storage, getSavePointerKey(n), side);
  }

  function load(slot) {
    const n = normalizeSlot(slot);
    if (n === null) {
      return { ok: false, slot, empty: false, reason: SAVE_REASONS.INVALID_SLOT, save: null };
    }
    const pointer = readPointer(n);
    const order = pointer ? [pointer, pointer === 'a' ? 'b' : 'a'] : ['a', 'b'];
    let firstProblem = null;
    let anyPresent = false;
    for (const side of order) {
      const raw = readStorage(storage, getSaveCopyKey(n, side));
      if (!raw.ok) {
        if (!raw.missing && !firstProblem) firstProblem = raw;
        continue;
      }
      anyPresent = true;
      let parsed;
      try {
        parsed = JSON.parse(raw.text);
      } catch {
        if (!firstProblem) firstProblem = { reason: SAVE_REASONS.CORRUPT };
        continue;
      }
      const migrated = migrateSnapshot(parsed, timestamp());
      if (!migrated.ok) {
        // 活动副本是未来版本时不得静默回退到旧副本并覆盖它：按只读/不兼容处理。
        if (migrated.reason === SAVE_REASONS.INCOMPATIBLE && (!pointer || side === pointer)) {
          return { ok: false, slot: n, empty: false, reason: SAVE_REASONS.INCOMPATIBLE, save: null };
        }
        if (!firstProblem) firstProblem = { reason: migrated.reason };
        continue;
      }
      const recovered = pointer ? side !== pointer : side !== 'a';
      if (recovered) writePointer(n, side); // 回退读取后修正指针；指针写失败不丢这份有效副本
      const out = {
        ok: true,
        slot: n,
        empty: false,
        reason: null,
        save: migrated.snapshot,
        migratedFrom: migrated.migratedFrom,
      };
      if (recovered) out.recovered = true;
      if (migrated.warnings?.length) out.warnings = migrated.warnings;
      return out;
    }
    if (!anyPresent) {
      return firstProblem
        ? { ok: false, slot: n, empty: false, reason: firstProblem.reason, save: null }
        : { ok: false, slot: n, empty: true, reason: SAVE_REASONS.NOT_FOUND, save: null };
    }
    return {
      ok: false,
      slot: n,
      empty: false,
      reason: firstProblem?.reason || SAVE_REASONS.CORRUPT,
      save: null,
    };
  }

  function save(slot, snapshot) {
    const n = normalizeSlot(slot);
    if (n === null) {
      return { ok: false, slot, reason: SAVE_REASONS.INVALID_SLOT, save: null };
    }
    if (!isPlainObject(snapshot)) {
      return { ok: false, slot: n, reason: SAVE_REASONS.INVALID_SNAPSHOT, save: null };
    }
    const savedAt = timestamp();
    let normalized;
    let text;
    try {
      const withStamp = { ...snapshot, version: SAVE_VERSION, savedAt };
      normalized = normalizeSnapshot(withStamp, { now: savedAt });
      text = JSON.stringify(normalized);
    } catch {
      return { ok: false, slot: n, reason: SAVE_REASONS.INVALID_SNAPSHOT, save: null };
    }
    // 双副本写入：先确定当前活动副本，再把新快照写到另一份并回读校验，最后切换指针。
    let active = readPointer(n);
    if (!active) {
      if (readStorage(storage, getSaveCopyKey(n, 'a')).ok) active = 'a';
      else if (readStorage(storage, getSaveCopyKey(n, 'b')).ok) active = 'b';
    }
    const target = active === 'a' ? 'b' : 'a';
    const wrote = writeStorage(storage, getSaveCopyKey(n, target), text);
    if (!wrote.ok) {
      return { ok: false, slot: n, reason: wrote.reason, save: null };
    }
    const verified = readStorage(storage, getSaveCopyKey(n, target));
    if (!verified.ok || verified.text !== text) {
      return { ok: false, slot: n, reason: SAVE_REASONS.VERIFY_ERROR, save: null };
    }
    const pointed = writePointer(n, target);
    if (!pointed.ok) {
      return { ok: false, slot: n, reason: pointed.reason, save: null };
    }
    const bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(text).length
      : text.length;
    return { ok: true, slot: n, reason: null, savedAt, bytes, save: normalized, copy: target };
  }

  function getSummary(slot) {
    const loaded = load(slot);
    if (!loaded.ok) {
      return {
        ok: false,
        slot: loaded.slot,
        empty: loaded.empty,
        reason: loaded.reason,
        summary: null,
      };
    }
    const snapshot = loaded.save;
    const statuses = isPlainObject(snapshot.missions?.status) ? snapshot.missions.status : {};
    const mainMissions = MISSION_DATA.filter((m) => m.type === 'main');
    const optionalMissions = MISSION_DATA.filter((m) => m.type === 'optional');
    const mainCompleted = mainMissions.filter((m) => statuses[m.id] === 'completed').length;
    const optionalDiscovered = optionalMissions.filter((m) => {
      const status = statuses[m.id];
      return status && status !== 'hidden';
    }).length;
    return {
      ok: true,
      slot: loaded.slot,
      empty: false,
      reason: null,
      summary: {
        savedAt: snapshot.savedAt,
        playTimeSec: snapshot.playTimeSec,
        currentVehicle: snapshot.currentVehicle,
        unlockedVehicles: [...snapshot.unlockedVehicles],
        pickupUnlocked: snapshot.unlockedVehicles.includes('pickup'),
        mainCompleted,
        mainTotal: mainMissions.length,
        optionalDiscovered,
        nodesActivated: Object.keys(snapshot.nodes || {}).length,
        ...(loaded.recovered === true ? { recovered: true } : {}),
      },
    };
  }

  function listSlots() {
    const out = [];
    for (let slot = 1; slot <= SAVE_SLOT_COUNT; slot++) out.push(getSummary(slot));
    return out;
  }

  function deleteSlot(slot) {
    const n = normalizeSlot(slot);
    if (n === null) {
      return { ok: false, slot, reason: SAVE_REASONS.INVALID_SLOT };
    }
    // 先移除指针，再清两份副本；任一写失败都如实返回，避免残留“有效指针指向旧副本”。
    for (const key of [getSavePointerKey(n), getSaveCopyKey(n, 'a'), getSaveCopyKey(n, 'b')]) {
      const removed = removeStorage(storage, key);
      if (!removed.ok) return { ok: false, slot: n, reason: removed.reason };
    }
    return { ok: true, slot: n, reason: null, empty: true };
  }

  function resetSlot(slot, snapshot = null) {
    if (snapshot !== null && snapshot !== undefined) return save(slot, snapshot);
    return deleteSlot(slot);
  }

  return {
    save,
    load,
    getSummary,
    listSlots,
    deleteSlot,
    resetSlot,
    getSlotKey: getSaveKey,
  };
}

// 自动保存控制器只负责定时/页面隐藏时触发保存，不绑定 DOM 事件；
// 主循环在关键事件和 pagehide 时直接调用 flush() 或 notifyVisibility(true) 即可。
export function createAutoSaver(options = {}) {
  const {
    manager,
    getSnapshot,
    intervalMs = SAVE_AUTO_INTERVAL_MS,
    setIntervalFn = globalThis.setInterval,
    clearIntervalFn = globalThis.clearInterval,
    onError = null,
    onSuccess = null,
  } = options;
  const delay = Number.isFinite(intervalMs) && intervalMs > 0
    ? intervalMs
    : SAVE_AUTO_INTERVAL_MS;
  let timer = null;
  let currentSlot = null;

  function flush(targetSlot = currentSlot) {
    const n = normalizeSlot(targetSlot);
    if (n === null) {
      return { ok: false, slot: targetSlot, reason: SAVE_REASONS.INVALID_SLOT };
    }
    if (!manager || typeof manager.save !== 'function' || typeof getSnapshot !== 'function') {
      const failure = { ok: false, slot: n, reason: SAVE_REASONS.STORAGE_ERROR };
      if (typeof onError === 'function') onError(failure);
      return failure;
    }
    let snapshot;
    try {
      snapshot = getSnapshot(n);
    } catch {
      const failure = { ok: false, slot: n, reason: SAVE_REASONS.INVALID_SNAPSHOT };
      if (typeof onError === 'function') onError(failure);
      return failure;
    }
    const result = manager.save(n, snapshot);
    if (result.ok) { if (typeof onSuccess === 'function') onSuccess(result); }
    else if (typeof onError === 'function') onError(result);
    return result;
  }

  function stop() {
    const wasRunning = timer !== null;
    if (wasRunning) {
      clearIntervalFn(timer);
      timer = null;
    }
    return { ok: true, stopped: wasRunning };
  }

  function start(slot) {
    const n = normalizeSlot(slot);
    if (n === null) {
      return { ok: false, slot, reason: SAVE_REASONS.INVALID_SLOT };
    }
    if (timer !== null) clearIntervalFn(timer);
    currentSlot = n;
    timer = setIntervalFn(() => flush(currentSlot), delay);
    return { ok: true, slot: n, intervalMs: delay };
  }

  function notifyVisibility(hidden, slot = currentSlot) {
    if (!hidden) return { ok: true, skipped: true, reason: null };
    return flush(slot);
  }

  return {
    start,
    stop,
    flush,
    notifyVisibility,
    isRunning: () => timer !== null,
    getSlot: () => currentSlot,
    intervalMs: delay,
  };
}
