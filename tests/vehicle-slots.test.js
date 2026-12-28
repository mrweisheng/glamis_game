import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VehicleSlots, createVehicleSlots, defaultPose, SWITCH_REASON,
  VEHICLE_SANDRAIL, VEHICLE_PICKUP, STABLE_FORBIDDEN_RADIUS_M,
} from '../public/js/vehicle-slots.js';
import { MISSION_BY_ID } from '../public/js/mission-data.js';

test('双车：初始只有沙地车可选，皮卡默认锁定', () => {
  const slots = createVehicleSlots();
  assert.equal(slots.current, VEHICLE_SANDRAIL);
  assert.equal(slots.isUnlocked(VEHICLE_PICKUP), false);
  assert.deepEqual(slots.canSwitch(VEHICLE_PICKUP), { ok: false, reason: SWITCH_REASON.LOCKED });
  assert.deepEqual(slots.canSwitch('hovercraft'), { ok: false, reason: SWITCH_REASON.UNKNOWN_VEHICLE });
  assert.equal(slots.getDriveMode(VEHICLE_PICKUP), '4H');
  assert.equal(slots.getDriveMode(VEHICLE_SANDRAIL), null);
});

test('双车：解锁后切车只切换当前指针，不复制另一辆车坐标', () => {
  const slots = createVehicleSlots();
  slots.recordPosition(VEHICLE_SANDRAIL, { x: 940, y: 1, z: -800, yaw: 0.5 });
  slots.recordPosition(VEHICLE_PICKUP, { x: 671, y: 2, z: -1273, yaw: -1.2 });
  assert.equal(slots.unlock(VEHICLE_PICKUP), true);
  assert.equal(slots.unlock(VEHICLE_PICKUP), false);

  const switched = slots.switchTo(VEHICLE_PICKUP);
  assert.equal(switched.ok, true);
  assert.equal(switched.previous, VEHICLE_SANDRAIL);
  assert.equal(slots.current, VEHICLE_PICKUP);
  assert.deepEqual(slots.getPosition(VEHICLE_PICKUP), { x: 671, y: 2, z: -1273, yaw: -1.2 });
  assert.deepEqual(slots.getPosition(VEHICLE_SANDRAIL), { x: 940, y: 1, z: -800, yaw: 0.5 });

  const back = slots.switchTo(VEHICLE_SANDRAIL);
  assert.equal(back.ok, true);
  assert.deepEqual(slots.getPosition(VEHICLE_SANDRAIL), { x: 940, y: 1, z: -800, yaw: 0.5 });
  assert.deepEqual(slots.canSwitch(VEHICLE_SANDRAIL), { ok: false, reason: SWITCH_REASON.SAME });
});

test('双车：四驱模式按车保存，沙地车没有四驱模式', () => {
  const slots = createVehicleSlots();
  assert.equal(slots.setDriveMode(VEHICLE_PICKUP, '4l'), '4L');
  assert.equal(slots.setDriveMode(VEHICLE_PICKUP, '4x'), '4L');
  assert.equal(slots.setDriveMode(VEHICLE_SANDRAIL, '4L'), null);
  assert.equal(slots.getDriveMode(VEHICLE_PICKUP), '4L');
});

test('双车：稳定位置拒绝北杆附近，脱困不会把车送回北杆', () => {
  const slots = createVehicleSlots();
  const pole = MISSION_BY_ID.M03.interaction.point;
  assert.equal(slots.recordStable(VEHICLE_SANDRAIL, { x: pole.x + 10, y: 0, z: pole.z + 10, yaw: 0 }), null);
  assert.equal(slots.recordStable(VEHICLE_SANDRAIL, { x: Number.NaN, z: 0 }), null);
  const ok = slots.recordStable(VEHICLE_SANDRAIL, { x: pole.x + STABLE_FORBIDDEN_RADIUS_M + 40, y: 3, z: pole.z, yaw: 1 });
  assert.deepEqual(ok, { x: pole.x + STABLE_FORBIDDEN_RADIUS_M + 40, y: 3, z: pole.z, yaw: 1 });
  assert.deepEqual(slots.getStable(VEHICLE_SANDRAIL), ok);
  // 没有记录时回落到出生点，而不是北杆
  assert.deepEqual(slots.getStable(VEHICLE_PICKUP), defaultPose(VEHICLE_PICKUP));
});

test('双车：序列化往返保持解锁、当前车辆、模式与位置', () => {
  const slots = createVehicleSlots();
  slots.unlock(VEHICLE_PICKUP);
  slots.switchTo(VEHICLE_PICKUP);
  slots.setDriveMode(VEHICLE_PICKUP, '4L');
  slots.recordPosition(VEHICLE_PICKUP, { x: 10, y: 1, z: 20, yaw: 0.3 });
  slots.recordStable(VEHICLE_PICKUP, { x: 30, y: 1, z: 40, yaw: 0.6 });

  const restored = VehicleSlots.deserialize(JSON.parse(JSON.stringify(slots.serialize())));
  assert.deepEqual(restored.serialize(), slots.serialize());
  assert.equal(restored.current, VEHICLE_PICKUP);
  assert.equal(restored.getDriveMode(VEHICLE_PICKUP), '4L');
});

test('双车：读档时未解锁的当前车辆与非法字段回落到安全值', () => {
  const slots = createVehicleSlots();
  slots.load({ unlocked: ['pickup', 'ufo'], current: 'ufo', driveModes: { pickup: 'nope' }, positions: { pickup: { x: 'a' } } });
  assert.equal(slots.current, VEHICLE_SANDRAIL);
  assert.equal(slots.isUnlocked(VEHICLE_PICKUP), true);
  assert.equal(slots.isUnlocked('ufo'), false);
  assert.equal(slots.getDriveMode(VEHICLE_PICKUP), '4H');
  assert.equal(slots.getPosition(VEHICLE_PICKUP), null);
});
