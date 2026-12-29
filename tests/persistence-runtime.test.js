import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPersistence } from '../public/js/persistence.js';
import { createVehicleSlots, PICKUP_RECOVERY_ANCHOR } from '../public/js/vehicle-slots.js';
import { createMissionSystem } from '../public/js/missions.js';
import { createExplorationMap } from '../public/js/exploration.js';

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function fakeCar() {
  return {
    pos: { x: 0, y: 0, z: 0 },
    rests: [],
    restoreResult: false,
    serializeState() { return { p: [this.pos.x, this.pos.y, this.pos.z], q: [0, 0, 0, 1] }; },
    restoreState() { return this.restoreResult; },
    reset(x, z, yaw) { this.pos = { x, y: 0, z }; this.rests.push({ x, z, yaw }); },
  };
}

function makeRuntime(settings = {}) {
  const storage = memoryStorage();
  const slots = createVehicleSlots();
  const vehicles = {
    sandrail: { car: fakeCar() },
    pickup: { car: fakeCar(), drive: { loaded: null, load(s) { this.loaded = s; } } },
  };
  const missions = createMissionSystem();
  const exploration = createExplorationMap();
  const applied = [];
  const persistence = createPersistence({
    storage, slots, vehicles, missions, exploration,
    settings: { car: 'pro', gravity: 9.81, grip: 1, softness: 1, steerAssist: true, wheelieControl: true, autoTrans: true, quality: 'high', ...settings },
    sfx: { stopAll() {} },
    nodePulse: { cancel() {} },
    activateVehicle() {},
    yawOf: () => 0.4,
    getPlayTimeSec: () => 42,
    setPlayTimeSec() {},
    onGameplaySettings: (g) => applied.push(g),
  });
  return { storage, slots, vehicles, missions, exploration, persistence, applied };
}

test('槽内驾驶偏好：快照只写白名单，读档恢复并双车重施，设备级设置不进槽', () => {
  const rt = makeRuntime({ gravity: 3.71, grip: 1.25, quality: 'ultra', volume: 0.3 });
  rt.slots.recordStable('pickup', { x: PICKUP_RECOVERY_ANCHOR.x, y: 0, z: PICKUP_RECOVERY_ANCHOR.z, yaw: 0 });
  const snap = rt.persistence.buildSnapshot();
  assert.deepEqual(snap.settings.gameplay, {
    skin: 'pro', gravity: 3.71, grip: 1.25, softness: 1,
    steerAssist: true, wheelieControl: true, autoTrans: true,
  });
  assert.equal('quality' in snap.settings.gameplay, false);
  assert.equal('volume' in snap.settings.gameplay, false);

  rt.missions.complete('M03');
  const applied = rt.persistence.applySnapshot({
    ...snap,
    missions: { status: { M03: 'completed' }, unlockedVehicles: ['sandrail', 'pickup'] },
    unlockedVehicles: ['sandrail', 'pickup'],
    currentVehicle: 'pickup',
    vehicles: {
      sandrail: { position: { x: 900, y: 80, z: -800 }, yaw: 0.1, physics: { p: [900, 80, -800], q: [0, 0, 0, 1] } },
      pickup: { position: null, yaw: 0, physics: {}, driveMode: '4L' },
    },
    lastStablePositions: {
      sandrail: { x: 900, y: 80, z: -800, yaw: 0.1 },
      pickup: { x: PICKUP_RECOVERY_ANCHOR.x, y: 0, z: PICKUP_RECOVERY_ANCHOR.z, yaw: 0.2 },
    },
  });
  assert.ok(applied.warnings.includes('pickup.poseRebuiltFromAnchor'));
  assert.deepEqual(rt.vehicles.pickup.car.rests.at(-1), { x: PICKUP_RECOVERY_ANCHOR.x, z: PICKUP_RECOVERY_ANCHOR.z, yaw: 0.2 });
  assert.deepEqual(rt.vehicles.pickup.drive.loaded, { vehicleId: 'pickup', mode: '4L' });
  assert.deepEqual(rt.applied.at(-1), {
    skin: 'pro', gravity: 3.71, grip: 1.25, softness: 1,
    steerAssist: true, wheelieControl: true, autoTrans: true,
  });
});

test('跨窗口改动：标记只读后停止写入并保留原存档', () => {
  const rt = makeRuntime();
  assert.equal(rt.persistence.saveNow().ok, true);
  const before = [...rt.storage.map.entries()];
  rt.persistence.markExternalChange('另一窗口写入');
  const blocked = rt.persistence.saveNow();
  assert.equal(blocked.ok, false);
  assert.equal(blocked.readOnly, true);
  assert.equal(rt.persistence.readOnly, true);
  assert.deepEqual([...rt.storage.map.entries()], before);
  assert.equal(rt.persistence.startAutosave(), undefined);
  assert.equal(rt.persistence.autoSaver.isRunning(), false);
});
