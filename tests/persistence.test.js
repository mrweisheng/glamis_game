import test from 'node:test';
import assert from 'node:assert/strict';
import { MissionSystem, MISSION_STATUS } from '../public/js/missions.js';
import { ExplorationMap } from '../public/js/exploration.js';
import {
  createVehicleSlots, VEHICLE_SANDRAIL, VEHICLE_PICKUP, defaultPose,
} from '../public/js/vehicle-slots.js';
import { createSaveManager, getSaveKey } from '../public/js/save-game.js';

function memoryStorage() {
  const map = new Map();
  return {
    map,
    failSet: false,
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      if (this.failSet) throw new Error('quota');
      map.set(key, String(value));
    },
    removeItem(key) { map.delete(key); },
  };
}

test('热加载：不完整快照不会继承上一世界的任务、解锁、探索与车辆状态', () => {
  const missions = new MissionSystem();
  missions.complete('M03');
  assert.equal(missions.getStatus('M03'), MISSION_STATUS.COMPLETED);
  assert.ok(missions.unlockedVehicles.includes('pickup'));
  missions.load({});
  assert.notEqual(missions.getStatus('M03'), MISSION_STATUS.COMPLETED);
  assert.deepEqual(missions.unlockedVehicles, ['sandrail']);
  assert.equal(missions.worldChanges.size, 0);
  assert.equal(missions.trackedId, null);

  const exploration = new ExplorationMap();
  exploration.activateNode('M03', 650, -1250, 'core');
  exploration.commitNode('M03');
  assert.equal(exploration.isNodeActive('M03'), true);
  assert.ok(exploration.getExploredCount() > 0);
  exploration.load({});
  assert.equal(exploration.isNodeActive('M03'), false);
  assert.equal(exploration.getExploredCount(), 0);
  assert.equal(exploration.lastSample, null);
  assert.equal(exploration.discontinuity, true);

  const slots = createVehicleSlots();
  slots.unlock(VEHICLE_PICKUP);
  slots.switchTo(VEHICLE_PICKUP);
  slots.recordPosition(VEHICLE_PICKUP, { x: 111, y: 2, z: 222, yaw: 0.4 });
  slots.recordStable(VEHICLE_PICKUP, { x: 333, y: 3, z: 444, yaw: 0.5 });
  slots.load({});
  assert.equal(slots.isUnlocked(VEHICLE_PICKUP), false);
  assert.equal(slots.current, VEHICLE_SANDRAIL);
  assert.equal(slots.getPosition(VEHICLE_PICKUP), null);
  assert.deepEqual(slots.getStable(VEHICLE_PICKUP), defaultPose(VEHICLE_PICKUP));
});

test('三槽存档：槽位彼此隔离，写入失败不会覆盖原有有效字节', () => {
  const storage = memoryStorage();
  const manager = createSaveManager(storage, { now: () => 123456 });
  const base = {
    version: 1, missions: {}, exploration: {}, unlockedVehicles: ['sandrail'],
    currentVehicle: 'sandrail', vehicles: {}, worldChanges: [], nodes: {},
    lastStablePositions: {}, settings: { gameplay: {} },
  };
  assert.equal(manager.save(1, { ...base, playTimeSec: 10 }).ok, true);
  assert.equal(manager.save(2, { ...base, playTimeSec: 20 }).ok, true);
  assert.equal(manager.save(3, { ...base, playTimeSec: 30 }).ok, true);
  assert.equal(manager.load(1).save.playTimeSec, 10);
  assert.equal(manager.load(2).save.playTimeSec, 20);
  assert.equal(manager.load(3).save.playTimeSec, 30);

  const key1 = getSaveKey(1);
  const before = storage.map.get(key1);
  storage.failSet = true;
  const failed = manager.save(1, { ...base, playTimeSec: 99 });
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'save.storageError');
  assert.equal(storage.map.get(key1), before, '写满/抛错时旧槽字节应保持不变');
  assert.equal(manager.load(1).save.playTimeSec, 10);
  storage.failSet = false;
  assert.equal(manager.deleteSlot(1).ok, true);
  assert.equal(manager.load(1).empty, true);
  assert.equal(manager.load(2).save.playTimeSec, 20, '删除槽 1 不得影响槽 2');
});
