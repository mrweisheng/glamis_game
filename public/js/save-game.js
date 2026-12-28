// 存档核心：3 个槽位、版本迁移、容错读写与可选自动保存控制器。
// 纯逻辑模块，不直接依赖 DOM；浏览器 localStorage 与 Node 测试存储均可注入。
import { MISSION_DATA, PICKUP_SPAWN } from './mission-data.js';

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
});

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
  return { x, y, z };
}

function normalizeVehicle(raw, vehicleId) {
  const base = {
    position: null,
    yaw: 0,
    physics: {},
    driveMode: vehicleId === 'pickup' ? '4H' : null,
  };
  if (!isPlainObject(raw)) return base;
  const position = normalizePosition(raw.position)
    || normalizePosition(raw.pos)
    || normalizePosition(raw.p)
    || null;
  const physics = isPlainObject(raw.physics) ? cloneJson(raw.physics, {}) : {};
  return {
    position,
    yaw: Number.isFinite(raw.yaw) ? raw.yaw : 0,
    physics,
    driveMode: vehicleId === 'pickup'
      ? (normalizeDriveMode(raw.driveMode) || '4H')
      : null,
  };
}

function normalizeStablePositions(raw) {
  const out = { sandrail: null, pickup: null };
  if (!isPlainObject(raw)) return out;
  for (const id of VEHICLE_IDS) {
    const value = raw[id];
    const position = normalizePosition(value);
    if (!position) continue;
    out[id] = {
      ...position,
      yaw: Number.isFinite(value?.yaw) ? value.yaw : 0,
    };
  }
  return out;
}

function normalizeNodes(raw, exploration) {
  const source = isPlainObject(raw) ? raw : exploration?.activeNodes;
  if (Array.isArray(source)) {
    const out = {};
    for (const id of source) {
      if (typeof id === 'string' && id) out[id] = { activated: true };
    }
    return out;
  }
  return isPlainObject(source) ? cloneJson(source, {}) : {};
}

function normalizeWorldChanges(raw, missions) {
  const source = Array.isArray(raw) ? raw : missions?.worldChanges;
  if (!Array.isArray(source)) return [];
  return [...new Set(source.filter((item) => typeof item === 'string' && item))];
}

function normalizeSettings(raw) {
  const settings = isPlainObject(raw) ? cloneJson(raw, {}) : {};
  settings.gameplay = isPlainObject(settings.gameplay) ? settings.gameplay : {};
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

// 生成标准快照；未知的额外字段会被丢弃，避免把运行时对象或大块临时数据写进存档。
export function normalizeSnapshot(raw, options = {}) {
  const source = isPlainObject(raw) ? raw : {};
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const missions = isPlainObject(source.missions) ? cloneJson(source.missions, {}) : {};
  const exploration = isPlainObject(source.exploration) ? cloneJson(source.exploration, {}) : {};
  const unlockedVehicles = normalizeUnlockedVehicles(source.unlockedVehicles, missions);
  const requestedVehicle = typeof source.currentVehicle === 'string'
    ? source.currentVehicle
    : 'sandrail';
  const currentVehicle = unlockedVehicles.includes(requestedVehicle)
    ? requestedVehicle
    : 'sandrail';
  const rawVehicles = isPlainObject(source.vehicles) ? source.vehicles : {};
  const vehicles = {};
  for (const id of VEHICLE_IDS) vehicles[id] = normalizeVehicle(rawVehicles[id], id);

  return {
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
    nodes: normalizeNodes(source.nodes, exploration),
    lastStablePositions: normalizeStablePositions(source.lastStablePositions),
    settings: normalizeSettings(source.settings),
  };
}

export function createEmptySnapshot(options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  return normalizeSnapshot({
    version: SAVE_VERSION,
    savedAt: now,
    playTimeSec: 0,
    missions: {},
    exploration: {},
    unlockedVehicles: ['sandrail'],
    currentVehicle: 'sandrail',
    vehicles: {
      sandrail: {
        position: { x: 940, y: 0, z: -800 },
        yaw: 0,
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
      sandrail: { x: 940, y: 0, z: -800, yaw: 0 },
      pickup: { x: PICKUP_SPAWN.x, y: 0, z: PICKUP_SPAWN.z, yaw: 0 },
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
  if (version === SAVE_VERSION) {
    return { ok: true, snapshot: normalizeSnapshot(raw, { now }), migratedFrom: null };
  }
  // 版本 0（或没有版本号）是旧存档；只做字段别名迁移，不信任其中的异常结构。
  return {
    ok: true,
    snapshot: normalizeSnapshot(toLegacySnapshot(raw), { now }),
    migratedFrom: version,
  };
}

export function getSaveKey(slot) {
  const n = normalizeSlot(slot);
  return n === null ? null : `${SAVE_KEY_PREFIX}${n}`;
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

export function createSaveManager(storage, options = {}) {
  const clock = typeof options.now === 'function' ? options.now : () => Date.now();
  const timestamp = () => {
    const value = clock();
    return Number.isFinite(value) ? value : Date.now();
  };

  function load(slot) {
    const n = normalizeSlot(slot);
    if (n === null) {
      return { ok: false, slot, empty: false, reason: SAVE_REASONS.INVALID_SLOT, save: null };
    }
    const key = `${SAVE_KEY_PREFIX}${n}`;
    const raw = readStorage(storage, key);
    if (!raw.ok) {
      return {
        ok: false,
        slot: n,
        empty: !!raw.missing,
        reason: raw.reason,
        save: null,
      };
    }
    let parsed;
    try {
      parsed = JSON.parse(raw.text);
    } catch {
      return { ok: false, slot: n, empty: false, reason: SAVE_REASONS.CORRUPT, save: null };
    }
    const migrated = migrateSnapshot(parsed, timestamp());
    if (!migrated.ok) {
      return {
        ok: false,
        slot: n,
        empty: false,
        reason: migrated.reason,
        save: null,
      };
    }
    return {
      ok: true,
      slot: n,
      empty: false,
      reason: null,
      save: migrated.snapshot,
      migratedFrom: migrated.migratedFrom,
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
    const wrote = writeStorage(storage, `${SAVE_KEY_PREFIX}${n}`, text);
    if (!wrote.ok) {
      return { ok: false, slot: n, reason: wrote.reason, save: null };
    }
    const bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(text).length
      : text.length;
    return { ok: true, slot: n, reason: null, savedAt, bytes, save: normalized };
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
    const removed = removeStorage(storage, `${SAVE_KEY_PREFIX}${n}`);
    if (!removed.ok) return { ok: false, slot: n, reason: removed.reason };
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
    if (!result.ok && typeof onError === 'function') onError(result);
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
