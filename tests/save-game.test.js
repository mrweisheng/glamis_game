import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SAVE_VERSION, SAVE_SLOT_COUNT, SAVE_KEY_PREFIX, SAVE_AUTO_INTERVAL_MS,
  SAVE_REASONS, normalizeSnapshot, createEmptySnapshot, createSaveManager,
  createAutoSaver, getSaveKey, getSaveCopyKey, getSavePointerKey,
} from '../public/js/save-game.js';
import { PICKUP_RECOVERY_ANCHOR } from '../public/js/vehicle-slots.js';
import { getNewGameStart } from '../public/js/mission-data.js';
import { createMissionSystem, MISSION_STATUS } from '../public/js/missions.js';
import { ExplorationMap, BITMAP_ENCODING } from '../public/js/exploration.js';

const EMPTY_BITMAP = Buffer.alloc(512 * 512).toString('base64');

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
  };
}

function fullSnapshot(overrides = {}) {
  return {
    version: 1,
    playTimeSec: 4321,
    missions: {
      version: 1,
      status: {
        M01: 'completed', M02: 'available', M03: 'completed', M04: 'available',
        M05: 'available', M06: 'hidden', O01: 'available',
      },
      unlockedVehicles: ['sandrail', 'pickup'],
      worldChanges: ['world.m03.northPolePowered', 'world.pickupUnlocked'],
    },
    exploration: {
      version: 1,
      worldSize: 16384,
      cellSize: 32,
      bitmap: EMPTY_BITMAP,
      activeNodes: { M03: { type: 'core', x: 650, z: -1250, radius: 800 } },
    },
    unlockedVehicles: ['sandrail', 'pickup'],
    currentVehicle: 'pickup',
    vehicles: {
      sandrail: {
        position: { x: 940, y: 22, z: -800 },
        yaw: 0.3,
        physics: { v: [1, 2, 3], q: [0, 0, 0, 1] },
        driveMode: null,
      },
      pickup: {
        position: { x: 650, y: 18, z: -1250 },
        yaw: 1.2,
        physics: { v: [0, 0, 0], q: [0, 0.3, 0, 0.95] },
        driveMode: '4L',
      },
    },
    lastStablePositions: {
      sandrail: { x: 938, y: 22, z: -798, yaw: 0.3 },
      pickup: { x: 760, y: 18, z: -1250, yaw: 1.2 },
    },
    settings: {
      gameplay: { gravity: 1 },
      audio: { volume: 0.7 },
    },
    ...overrides,
  };
}

test('提供 3 个存档槽位并返回空槽摘要', () => {
  const manager = createSaveManager(memoryStorage(), { now: () => 1700000000000 });
  assert.equal(SAVE_SLOT_COUNT, 3);
  assert.equal(getSaveKey(1), `${SAVE_KEY_PREFIX}1`);
  assert.equal(getSaveKey(4), null);
  const slots = manager.listSlots();
  assert.equal(slots.length, 3);
  assert.deepEqual(slots.map((s) => s.slot), [1, 2, 3]);
  assert.ok(slots.every((s) => s.ok === false && s.empty === true));
  assert.ok(slots.every((s) => s.reason === SAVE_REASONS.NOT_FOUND));
});

test('快照完整覆盖任务、探索、双车状态、世界变化与设置', () => {
  const storage = memoryStorage();
  let now = 1700000000000;
  const manager = createSaveManager(storage, { now: () => now });
  const saved = manager.save(1, fullSnapshot());
  assert.equal(saved.ok, true);
  assert.equal(saved.save.version, SAVE_VERSION);
  assert.equal(saved.save.savedAt, now);
  assert.ok(saved.bytes > 0);
  now += 60000;

  const loaded = manager.load(1);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.save.version, SAVE_VERSION);
  assert.equal(loaded.save.savedAt, 1700000000000);
  assert.equal(loaded.save.playTimeSec, 4321);
  assert.equal(loaded.save.currentVehicle, 'pickup');
  assert.deepEqual(loaded.save.unlockedVehicles, ['sandrail', 'pickup']);
  assert.deepEqual(loaded.save.vehicles.sandrail.position, { x: 940, y: 22, z: -800 });
  assert.deepEqual(loaded.save.vehicles.pickup.position, { x: 650, y: 18, z: -1250 });
  assert.equal(loaded.save.vehicles.pickup.yaw, 1.2);
  assert.equal(loaded.save.vehicles.pickup.driveMode, '4L');
  assert.deepEqual(loaded.save.vehicles.pickup.physics.q, [0, 0.3, 0, 0.95]);
  assert.equal(loaded.save.vehicles.sandrail.driveMode, null);
  assert.deepEqual(loaded.save.lastStablePositions.pickup, { x: 760, y: 18, z: -1250, yaw: 1.2 });
  assert.deepEqual(loaded.save.worldChanges, ['world.m03.northPolePowered', 'world.pickupUnlocked']);
  assert.deepEqual(loaded.save.nodes.M03, { type: 'core', x: 650, z: -1250, radius: 800 });
  assert.equal(loaded.save.exploration.bitmap, EMPTY_BITMAP);
  assert.equal(loaded.save.missions.status.M03, 'completed');
  assert.deepEqual(loaded.save.settings, {
    gameplay: { gravity: 1 },
    audio: { volume: 0.7 },
  });
});

test('快照规范化会回退非法车辆与异常组合并丢弃未知字段', () => {
  const raw = fullSnapshot({
    currentVehicle: 'pickup',
    unlockedVehicles: ['sandrail', 'not-a-car'],
    extraRuntimeBlob: { huge: true },
    vehicles: {
      sandrail: { pos: [940, 21, -800], yaw: 0.2, physics: { ok: true } },
      pickup: { position: { x: 'bad', y: 0, z: 0 }, driveMode: 'LOCKED' },
      bogus: { position: { x: 1, y: 2, z: 3 } },
    },
  });
  const normalized = normalizeSnapshot(raw, { now: 123456 });
  assert.equal(normalized.currentVehicle, 'sandrail', '未解锁车辆不能被选为当前车辆');
  assert.deepEqual(normalized.unlockedVehicles, ['sandrail']);
  assert.equal('extraRuntimeBlob' in normalized, false);
  assert.equal('bogus' in normalized.vehicles, false);
  assert.deepEqual(normalized.vehicles.sandrail.position, { x: 940, y: 21, z: -800 });
  assert.equal(normalized.vehicles.pickup.driveMode, '4H');
  assert.equal(normalized.vehicles.pickup.position, null);
});

test('新档与显式新建共用出生朝向、初始追踪与稳定锚', () => {
  const start = getNewGameStart();
  const empty = createEmptySnapshot({ now: 1000 });
  assert.equal(empty.savedAt, 1000);
  assert.equal(empty.currentVehicle, 'sandrail');
  assert.deepEqual(empty.unlockedVehicles, ['sandrail']);
  assert.deepEqual(empty.vehicles.sandrail.position, { x: 940, y: 0, z: -800 });
  assert.ok(Math.abs(empty.vehicles.sandrail.yaw - start.yaw) < 1e-12, '新档朝向必须指向 M01 真门');
  assert.ok(Math.abs(start.yaw - 2.356194490192345) < 1e-6, '出生朝向不应退回 yaw=0');
  assert.equal(empty.lastStablePositions.sandrail.yaw, start.yaw);
  assert.equal(empty.missions.trackedId, 'M01');
  assert.deepEqual(empty.missions.status, { M01: 'tracked', M02: 'available', M03: 'available' });
  assert.equal(empty.vehicles.pickup.driveMode, '4H');
  assert.deepEqual(empty.vehicles.pickup.position, { x: 626, y: 0, z: -1335 });
  assert.deepEqual(empty.lastStablePositions.pickup, { x: 760, y: 0, z: -1250, yaw: 0 });
  const restored = createMissionSystem(empty.missions);
  assert.equal(restored.trackedId, 'M01');
  assert.equal(restored.getStatus('M01'), MISSION_STATUS.TRACKED);
  assert.equal(restored.getStatus('M02'), MISSION_STATUS.AVAILABLE);
});

test('槽位摘要包含解锁、主线进度、可选发现、节点与游玩时间', () => {
  const manager = createSaveManager(memoryStorage(), { now: () => 5000 });
  manager.save(2, fullSnapshot());
  const summary = manager.getSummary(2);
  assert.equal(summary.ok, true);
  assert.deepEqual(summary.summary, {
    savedAt: 5000,
    playTimeSec: 4321,
    currentVehicle: 'pickup',
    unlockedVehicles: ['sandrail', 'pickup'],
    pickupUnlocked: true,
    mainCompleted: 2,
    mainTotal: 6,
    optionalDiscovered: 1,
    nodesActivated: 1,
  });
});

test('损坏或未来版本存档安全回退且不抛出异常', async () => {
  const broken = memoryStorage({
    [`${SAVE_KEY_PREFIX}1`]: '{not json',
    [`${SAVE_KEY_PREFIX}2`]: JSON.stringify({ version: SAVE_VERSION + 9, missions: {} }),
    [`${SAVE_KEY_PREFIX}3`]: JSON.stringify(null),
  });
  const manager = createSaveManager(broken, { now: () => 10 });
  assert.deepEqual(manager.load(1), {
    ok: false, slot: 1, empty: false, reason: SAVE_REASONS.CORRUPT, save: null,
  });
  assert.deepEqual(manager.load(2), {
    ok: false, slot: 2, empty: false, reason: SAVE_REASONS.INCOMPATIBLE, save: null,
  });
  assert.deepEqual(manager.load(3), {
    ok: false, slot: 3, empty: false, reason: SAVE_REASONS.CORRUPT, save: null,
  });
  assert.equal(manager.getSummary(1).summary, null);
  assert.equal(manager.getSummary(1).reason, SAVE_REASONS.CORRUPT);
});

test('旧版无版本字段存档可迁移字段别名并保留安全默认值', () => {
  const storage = memoryStorage({
    [`${SAVE_KEY_PREFIX}1`]: JSON.stringify({
      playTimeSec: 77,
      missionState: {
        status: { M03: 'completed', M04: 'available' },
        unlockedVehicles: ['sandrail', 'pickup'],
        worldChanges: ['world.pickupUnlocked'],
      },
      explorationState: {
        version: 1,
        bitmap: EMPTY_BITMAP,
        activeNodes: { M03: { type: 'core', x: 650, z: -1250, radius: 800 } },
      },
      player: { position: [650, 18, -1250], yaw: 1.4, physics: { gear: 1 } },
      lastStablePosition: { x: 760, y: 18, z: -1250, yaw: 1.4 },
      settings: { gravity: 1 },
    }),
  });
  const manager = createSaveManager(storage, { now: () => 9999 });
  const loaded = manager.load(1);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.migratedFrom, 0);
  assert.equal(loaded.save.version, SAVE_VERSION);
  assert.equal(loaded.save.savedAt, 9999);
  assert.equal(loaded.save.playTimeSec, 77);
  assert.equal(loaded.save.missions.status.M03, 'completed');
  assert.deepEqual(loaded.save.unlockedVehicles, ['sandrail', 'pickup']);
  assert.equal(loaded.save.currentVehicle, 'sandrail', '旧档未指定当前车时回退沙地车');
  assert.deepEqual(loaded.save.vehicles.sandrail.position, { x: 650, y: 18, z: -1250 });
  assert.equal(loaded.save.vehicles.sandrail.yaw, 1.4);
  assert.equal(loaded.save.vehicles.pickup.driveMode, '4H');
  assert.deepEqual(loaded.save.lastStablePositions.sandrail, { x: 760, y: 18, z: -1250, yaw: 1.4 });
  assert.equal(loaded.save.nodes.M03.type, 'core');
  assert.equal(loaded.save.settings.gameplay.audio, undefined);
});

test('非法槽位、非法快照与存储异常均返回明确失败结果', () => {
  const storage = memoryStorage();
  const manager = createSaveManager(storage, { now: () => 1 });
  assert.equal(manager.save(0, {}).reason, SAVE_REASONS.INVALID_SLOT);
  assert.equal(manager.save(4, {}).reason, SAVE_REASONS.INVALID_SLOT);
  assert.equal(manager.save('abc', {}).reason, SAVE_REASONS.INVALID_SLOT);
  assert.equal(manager.save(1, null).reason, SAVE_REASONS.INVALID_SNAPSHOT);
  assert.equal(manager.save(1, []).reason, SAVE_REASONS.INVALID_SNAPSHOT);
  assert.equal(manager.load(0).reason, SAVE_REASONS.INVALID_SLOT);

  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('denied'); },
  };
  const failed = createSaveManager(throwing);
  assert.equal(failed.load(1).reason, SAVE_REASONS.STORAGE_ERROR);
  assert.equal(failed.save(1, {}).reason, SAVE_REASONS.STORAGE_ERROR);
  assert.equal(failed.deleteSlot(1).reason, SAVE_REASONS.STORAGE_ERROR);
});

test('删除与重置槽位可清空指定槽位且不影响其他槽位', () => {
  const storage = memoryStorage();
  const manager = createSaveManager(storage, { now: () => 50 });
  manager.save(1, fullSnapshot());
  manager.save(2, fullSnapshot({ playTimeSec: 2 }));
  assert.equal(manager.deleteSlot(1).ok, true);
  assert.equal(manager.load(1).empty, true);
  assert.equal(manager.load(2).ok, true);
  assert.equal(manager.resetSlot(2).ok, true);
  assert.equal(manager.load(2).empty, true);
  const rewritten = manager.resetSlot(3, createEmptySnapshot({ now: 60 }));
  assert.equal(rewritten.ok, true);
  assert.equal(manager.load(3).save.playTimeSec, 0);
});

test('自动保存控制器按间隔保存、页面隐藏立即保存并可停止', () => {
  const storage = memoryStorage();
  const manager = createSaveManager(storage, { now: () => 10000 });
  let tick = null;
  let cleared = false;
  const successes = [];
  const saver = createAutoSaver({
    manager,
    getSnapshot: () => fullSnapshot(),
    intervalMs: SAVE_AUTO_INTERVAL_MS,
    setIntervalFn: (fn, ms) => {
      assert.equal(ms, SAVE_AUTO_INTERVAL_MS);
      tick = fn;
      return 77;
    },
    clearIntervalFn: (id) => { assert.equal(id, 77); cleared = true; },
    onSuccess: (result) => successes.push(result),
  });
  assert.equal(saver.isRunning(), false);
  assert.equal(saver.start(1).ok, true);
  assert.equal(saver.isRunning(), true);
  assert.equal(typeof tick, 'function');
  tick();
  assert.equal(successes.length, 1, '定时保存成功也必须走统一成功回报');
  assert.equal(successes[0].ok, true);
  assert.equal(SAVE_AUTO_INTERVAL_MS >= 30000 && SAVE_AUTO_INTERVAL_MS <= 60000, true);
  assert.equal(manager.load(1).ok, true);

  storage.map.clear();
  assert.equal(saver.notifyVisibility(false).skipped, true);
  assert.equal(manager.load(1).empty, true);
  assert.equal(saver.notifyVisibility(true).ok, true);
  assert.equal(manager.load(1).ok, true);
  assert.equal(saver.stop().stopped, true);
  assert.equal(cleared, true);
  assert.equal(saver.isRunning(), false);
  assert.equal(saver.start(9).reason, SAVE_REASONS.INVALID_SLOT);
});

test('自动保存快照或存储失败时通过 onError 汇报', () => {
  const errors = [];
  const manager = createSaveManager({
    getItem() { return null; },
    setItem() { throw new Error('full'); },
    removeItem() {},
  });
  const saver = createAutoSaver({
    manager,
    getSnapshot: () => ({ currentVehicle: 'sandrail' }),
    onError: (failure) => errors.push(failure),
  });
  const result = saver.flush(1);
  assert.equal(result.ok, false);
  assert.equal(result.reason, SAVE_REASONS.STORAGE_ERROR);
  assert.equal(errors.length, 1);

  const badSnapshot = createAutoSaver({
    manager,
    getSnapshot: () => { throw new Error('broken runtime'); },
    onError: (failure) => errors.push(failure),
  });
  assert.equal(badSnapshot.flush(1).reason, SAVE_REASONS.INVALID_SNAPSHOT);
  assert.equal(errors.length, 2);
});

test('双副本写入：交替副本并保留上一份有效存档，活动副本损坏时回退并修正指针', () => {
  const storage = memoryStorage();
  let now = 1000;
  const manager = createSaveManager(storage, { now: () => now });
  assert.equal(manager.save(1, fullSnapshot({ playTimeSec: 11 })).ok, true);
  assert.equal(storage.map.get(getSavePointerKey(1)), 'a');
  now = 2000;
  assert.equal(manager.save(1, fullSnapshot({ playTimeSec: 22 })).ok, true);
  assert.equal(storage.map.get(getSavePointerKey(1)), 'b');
  // 两次写入分别落在 A/B 两份副本
  assert.equal(JSON.parse(storage.map.get(getSaveCopyKey(1, 'a'))).playTimeSec, 11);
  assert.equal(JSON.parse(storage.map.get(getSaveCopyKey(1, 'b'))).playTimeSec, 22);
  // 破坏当前活动副本 B：摘要应从 A 恢复并标明 recovered，同时修正指针
  storage.map.set(getSaveCopyKey(1, 'b'), '{broken');
  const summary = manager.getSummary(1);
  assert.equal(summary.ok, true);
  assert.equal(summary.summary.recovered, true);
  assert.equal(summary.summary.playTimeSec, 11);
  assert.equal(storage.map.get(getSavePointerKey(1)), 'a');
  const recovered = manager.load(1);
  assert.equal(recovered.ok, true);
  assert.equal(recovered.save.playTimeSec, 11);
});

test('双副本写入：回读校验失败或指针写入失败时不切换有效副本', () => {
  const map = new Map();
  let corruptWrite = false;
  let failPointer = false;
  const storage = {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      if (failPointer && key.endsWith(':ptr')) throw new Error('quota');
      map.set(key, corruptWrite && key.endsWith(':b') ? '{"truncated"' : String(value));
    },
    removeItem(key) { map.delete(key); },
  };
  const manager = createSaveManager(storage, { now: () => 500 });
  assert.equal(manager.save(1, fullSnapshot({ playTimeSec: 7 })).ok, true);
  corruptWrite = true;
  const verifyFailed = manager.save(1, fullSnapshot({ playTimeSec: 8 }));
  assert.equal(verifyFailed.ok, false);
  assert.equal(verifyFailed.reason, SAVE_REASONS.VERIFY_ERROR);
  assert.equal(manager.load(1).save.playTimeSec, 7, '回读校验失败必须保留原有效存档');
  corruptWrite = false;
  failPointer = true;
  const pointerFailed = manager.save(1, fullSnapshot({ playTimeSec: 9 }));
  assert.equal(pointerFailed.ok, false);
  assert.equal(pointerFailed.reason, SAVE_REASONS.STORAGE_ERROR);
  assert.equal(manager.load(1).save.playTimeSec, 7, '指针写失败时仍读取旧指针指向的有效副本');
});

test('未来版本不被旧副本降级覆盖：活动副本为未来版本时按不兼容只读处理', () => {
  const storage = memoryStorage({
    [getSaveCopyKey(1, 'a')]: JSON.stringify({ version: SAVE_VERSION + 5, missions: {} }),
    [getSaveCopyKey(1, 'b')]: JSON.stringify(fullSnapshot({ playTimeSec: 3 })),
    [getSavePointerKey(1)]: 'a',
  });
  const manager = createSaveManager(storage, { now: () => 1 });
  const loaded = manager.load(1);
  assert.equal(loaded.ok, false);
  assert.equal(loaded.reason, SAVE_REASONS.INCOMPATIBLE);
  assert.equal(manager.getSummary(1).summary, null);
});

test('读入白名单：未知任务、非法位图、越界位姿与禁区稳定点会被丢弃并记录警告', () => {
  const raw = fullSnapshot({
    missions: {
      status: { M03: 'completed', ZZ99: 'completed', M01: 'weird' },
      trackedId: 'ZZ99',
      routeProgress: { M01: { version: 1, stepIndex: 99, completed: false, ownerVehicleId: 'sandrail' }, X: { stepIndex: 1 } },
    },
    exploration: { version: 1, worldSize: 16384, cellSize: 32, bitmap: 'AQID', activeNodes: { M03: { type: 'core', x: 650, z: -1250, radius: 800 } } },
    vehicles: {
      sandrail: { position: { x: 99999, y: 0, z: 0 }, yaw: 0, physics: { p: [0, 0, 0], q: [0, 0, 0, 0] } },
      pickup: { position: { x: 760, y: 0, z: -1250 }, yaw: 0, physics: { p: [0, NaN, 0], q: [0, 0, 0, 1] } },
    },
    lastStablePositions: {
      sandrail: { x: 625, y: 0, z: -1314, yaw: 0 },
      pickup: { x: 99999, y: 0, z: 0, yaw: 0 },
    },
    settings: { gameplay: { skin: 'pro', gravity: 99, grip: 1.1, softness: 1, steerAssist: false, autoTrans: true, evil: 1, wheelieControl: 'yes' } },
  });
  const normalized = normalizeSnapshot(raw, { now: 123 });
  assert.deepEqual(normalized.missions.status, { M03: 'completed' });
  assert.equal(normalized.missions.trackedId, null);
  assert.deepEqual(Object.keys(normalized.missions.routeProgress), ['M01']);
  assert.equal(normalized.missions.routeProgress.M01.stepIndex, 2, '路线进度按当前步骤数收敛');
  assert.equal(normalized.missions.routeProgress.M01.branchId, null);
  assert.deepEqual(normalized.exploration, {});
  assert.equal(normalized.vehicles.sandrail.position, null);
  assert.deepEqual(normalized.vehicles.sandrail.physics, {});
  assert.equal(normalized.vehicles.pickup.position.x, 760);
  assert.deepEqual(normalized.vehicles.pickup.physics, {}, '物理字段出现非有限值应整体丢弃');
  assert.equal(normalized.lastStablePositions.sandrail, null, '北杆 60 m 内稳定点无效');
  assert.equal(normalized.lastStablePositions.pickup, null, '越界稳定点无效');
  assert.deepEqual(normalized.settings.gameplay, {
    skin: 'pro', grip: 1.1, softness: 1, steerAssist: false, autoTrans: true,
  });

  const storage = memoryStorage({ [getSaveCopyKey(1, 'a')]: JSON.stringify(raw) });
  const loaded = createSaveManager(storage, { now: () => 1 }).load(1);
  assert.equal(loaded.ok, true);
  assert.ok(Array.isArray(loaded.warnings) && loaded.warnings.length > 0);
  assert.equal(createEmptySnapshot().lastStablePositions.pickup.x, PICKUP_RECOVERY_ANCHOR.x);
});

test('导入预览：先解析与迁移，不写入任何槽位', async () => {
  const { parseSaveText } = await import('../public/js/save-game.js');
  assert.equal(parseSaveText('').ok, false);
  assert.equal(parseSaveText('{bad').reason, SAVE_REASONS.CORRUPT);
  assert.equal(parseSaveText(JSON.stringify({ version: SAVE_VERSION + 1 })).reason, SAVE_REASONS.INCOMPATIBLE);
  const ok = parseSaveText(JSON.stringify(fullSnapshot({ savedAt: 1234, playTimeSec: 99 })), { now: 9999 });
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.savedAt, 1234);
  assert.equal(ok.snapshot.playTimeSec, 99);
  assert.deepEqual(ok.warnings, []);
});

test('M02 出口分支随存档往返保留，旧版本与非法分支被安全清理', () => {
  const manager = createSaveManager(memoryStorage());
  const snap = createEmptySnapshot({ now: 1000 });
  snap.missions.status.M02 = 'completed';
  snap.missions.routeProgress = {
    M02: { version: 3, stepIndex: 3, completed: true, ownerVehicleId: null, branchId: 'east' },
  };
  assert.equal(manager.save(1, snap).ok, true);
  assert.equal(manager.load(1).save.missions.routeProgress.M02.branchId, 'east');

  const invalid = normalizeSnapshot({ ...snap, missions: { ...snap.missions, status: { ...snap.missions.status, M02: 'available' }, routeProgress: {
    M02: { version: 3, stepIndex: 2, completed: false, ownerVehicleId: 'sandrail', branchId: 'unknown' },
  } } });
  assert.equal(invalid.missions.routeProgress.M02.branchId, null);
  const oldVersion = normalizeSnapshot({ ...snap, missions: { ...snap.missions, status: { ...snap.missions.status, M02: 'available' }, routeProgress: {
    M02: { version: 2, stepIndex: 2, completed: false, ownerVehicleId: 'sandrail', branchId: 'west' },
  } } });
  assert.equal(oldVersion.missions.routeProgress.M02.stepIndex, 0, '路线版本升级后部分旧进度回到第一步');
  assert.equal(oldVersion.missions.routeProgress.M02.branchId, null);
});

test('探索位图 rle-v1 存档通过校验并可由探索模块还原，未知编码与损坏位图被拒绝', async () => {
  const { parseSaveText } = await import('../public/js/save-game.js');
  const map = new ExplorationMap();
  map.recordDrivingPosition(940, -800);
  map.recordDrivingPosition(1000, -800);
  map.activateNode('M03', 624, -1314, 'core');
  map.commitNode('M03');

  const parsed = parseSaveText(JSON.stringify(fullSnapshot({ exploration: map.serialize() })), { now: 1000 });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.warnings, []);
  assert.equal(parsed.snapshot.exploration.bitmapEncoding, BITMAP_ENCODING.RLE);

  const restored = new ExplorationMap();
  restored.load(JSON.parse(JSON.stringify(parsed.snapshot.exploration)));
  assert.equal(restored.getExploredCount(), map.getExploredCount());
  assert.equal(restored.isExploredAt(940, -800), true);
  assert.equal(restored.isExploredAt(624 + 700, -1314), true);

  const badEncoding = parseSaveText(JSON.stringify(fullSnapshot({ exploration: { ...map.serialize(), bitmapEncoding: 'zip-v9' } })), { now: 1000 });
  assert.ok(badEncoding.warnings.includes('exploration.bitmapEncoding'));
  assert.deepEqual(badEncoding.snapshot.exploration, {});

  // 该 RLE 只覆盖 4 个格子，不等于整张 512×512 位图，必须拒绝
  const badRle = parseSaveText(JSON.stringify(fullSnapshot({ exploration: { ...map.serialize(), bitmap: Buffer.from([1, 255, 0, 0, 1, 0]).toString('base64') } })), { now: 1000 });
  assert.ok(badRle.warnings.includes('exploration.bitmap'));
  assert.deepEqual(badRle.snapshot.exploration, {});
});
