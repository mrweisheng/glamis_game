import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  groundSpeedKmh, forwardSpeedKmh, isVehicleGrounded, groundedWheelCount,
  evaluateStableCandidate, evaluateStableMotion, evaluateStableTerrain, advanceStableHold, LOW_SPEED_LIMITS,
} from '../public/js/speed.js';
import {
  createParkingInteractionController, PARKING_STATE, PARKING_REASON,
} from '../public/js/parking-interaction.js';

const target = () => ({
  id: 'M02', x: 650, z: -1250, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3,
  durationSec: [1, 2], actionKey: 'interact',
});
const wheels = (flags) => flags.map((onGround, i) => ({ onGround, vLat: 0, sink: 0.1, digSink: 0, id: i }));

test('低速读数：横滑与倒车按地面水平速率计算，不被纵向速度掩盖', () => {
  // 车头纵向速度为 0，但侧滑 4 m/s：横向滑行仍应读出 14.4 km/h。
  const sliding = { vel: { x: 4, y: 0, z: 0 }, forwardSpeed: 0, wheels: wheels([true, true, true, true]) };
  assert.equal(Math.round(groundSpeedKmh(sliding) * 10) / 10, 14.4);
  assert.equal(forwardSpeedKmh(sliding), 0);
  // 倒车：水平速率保持正值，带符号读数保留负号给仪表与测试。
  const reversing = { vel: { x: 0, y: 0, z: -2 }, forwardSpeed: -2, wheels: wheels([true, true, true, true]) };
  assert.equal(Math.round(groundSpeedKmh(reversing)), 7);
  assert.ok(forwardSpeedKmh(reversing) < 0);
  // 非有限输入安全回落
  assert.equal(groundSpeedKmh({ vel: { x: NaN, y: 0, z: 0 } }), 0);
});

test('低速读数：腾空与落地使用同一接地判定', () => {
  const flying = { vel: { x: 3, y: 2, z: 4 }, forwardSpeed: 5, wheels: wheels([false, false, false, false]) };
  assert.equal(isVehicleGrounded(flying), false);
  assert.equal(groundedWheelCount(flying), 0);
  assert.equal(groundSpeedKmh(flying), 18);
  flying.wheels[2].onGround = true;
  assert.equal(isVehicleGrounded(flying), true);
  assert.equal(groundedWheelCount(flying), 1);
});

test('停车交互：腾空经过停车圈不可操作，操作中离地会取消且落地后可重试', () => {
  const c = createParkingInteractionController();
  c.setTarget(target());
  let s = c.update({ x: 650, z: -1250, speedKmh: 0, grounded: false, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.TOO_FAST);
  assert.equal(s.reason, PARKING_REASON.AIRBORNE);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, grounded: true, dt: 0.1, trigger: true });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, grounded: false, dt: 0.2 });
  assert.equal(s.state, PARKING_STATE.READY);
  assert.equal(s.reason, PARKING_REASON.AIRBORNE);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, grounded: true, dt: 0.1, trigger: true });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
});

test('停车交互：2.9 / 3 / 3.1 / 4 / 5 / 5.1 km/h 阈值与接地组合保持既有口径', () => {
  const c = createParkingInteractionController();
  c.setTarget(target());
  const at = (kmh, grounded = true) => c.update({ x: 650, z: -1250, speedKmh: kmh, grounded, dt: 0.05 });
  assert.equal(at(2.9).state, PARKING_STATE.READY);
  assert.equal(at(3).state, PARKING_STATE.READY);
  assert.equal(at(3.1).state, PARKING_STATE.TOO_FAST);
  assert.equal(at(4).state, PARKING_STATE.TOO_FAST);
  assert.equal(at(5).state, PARKING_STATE.TOO_FAST);
  assert.equal(at(5.1).state, PARKING_STATE.TOO_FAST);
  assert.equal(at(2.9, false).state, PARKING_STATE.TOO_FAST);
  assert.equal(at(2.9, true).state, PARKING_STATE.READY);
});

test('稳定位置候选：至少三轮着地、正立、低速、低侧滑、非深陷、坡度与前方空间同时满足', () => {
  const base = {
    groundedCount: 4, upY: 0.99, speedKmh: 0, angularSpeed: 0.05,
    maxSideslip: 0.2, hullContact: 0, maxSink: 0.2, slopeNormalY: 0.97, aheadRise: 0.3,
  };
  assert.equal(evaluateStableCandidate(base), true);
  assert.equal(evaluateStableCandidate({ ...base, groundedCount: 2 }), false);
  assert.equal(evaluateStableCandidate({ ...base, upY: 0.5 }), false);
  assert.equal(evaluateStableCandidate({ ...base, speedKmh: LOW_SPEED_LIMITS.stableMaxKmh + 0.1 }), false);
  assert.equal(evaluateStableCandidate({ ...base, maxSideslip: 6 }), false);
  assert.equal(evaluateStableCandidate({ ...base, angularSpeed: 2 }), false);
  assert.equal(evaluateStableCandidate({ ...base, hullContact: 0.2 }), false);
  assert.equal(evaluateStableCandidate({ ...base, maxSink: 1.5 }), false);
  assert.equal(evaluateStableCandidate({ ...base, slopeNormalY: 0.6 }), false);
  assert.equal(evaluateStableCandidate({ ...base, aheadRise: 4 }), false);
  assert.equal(evaluateStableCandidate({ ...base, aheadRise: NaN }), false);
});

test('稳定锚累计必须连续满 1 秒，离地或切换造成的中断立即清零', () => {
  let hold = advanceStableHold(0, 0.4, true, 1);
  assert.deepEqual(hold, { heldSec: 0.4, confirmed: false });
  hold = advanceStableHold(hold.heldSec, 0.4, true, 1);
  assert.equal(hold.heldSec, 0.8);
  hold = advanceStableHold(hold.heldSec, 0.05, false, 1);
  assert.deepEqual(hold, { heldSec: 0, confirmed: false });
  assert.equal(advanceStableHold(0.6, 0.4, true, 1).confirmed, true);
  assert.equal(advanceStableHold(0.95, 0.05, true, 1).confirmed, true);
  hold = advanceStableHold(0, 0.2, true, 1);
  assert.equal(hold.heldSec, 0.2);
  assert.equal(evaluateStableMotion({ groundedCount: 3, upY: 1, speedKmh: 1, angularSpeed: 0.1, maxSideslip: 0.1, hullContact: 0, maxSink: 0.1 }), true);
  assert.equal(evaluateStableTerrain({ slopeNormalY: 0.9, aheadRise: 0.2 }), true);
});
