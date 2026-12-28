import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DRIVE_MODE, DRIVE_MODES, DRIVE_MODE_RULES, DRIVE_MODE_CONFIG,
  DRIVE_EVENT, DRIVE_REASONS, DriveModeController,
  createDriveModeController, isDriveMode, getDriveModeConfig,
  isDriveModeSupported,
} from '../public/js/drive-mode.js';

test('皮卡只有 4H / 4L 两个模式且默认 4H', () => {
  assert.deepEqual(DRIVE_MODES, ['4H', '4L']);
  assert.equal(DRIVE_MODE.HIGH, '4H');
  assert.equal(DRIVE_MODE.LOW, '4L');
  assert.equal(isDriveMode('4h'), true);
  assert.equal(isDriveMode('LOCKED'), false);
  assert.equal(getDriveModeConfig('4L').finalDriveMultiplier > 1, true);
  assert.equal(getDriveModeConfig('invalid'), null);
  const controller = createDriveModeController();
  assert.equal(controller.getMode(), '4H');
  assert.equal(controller.getState().canToggle, true);
});

test('沙地车不支持四驱模式切换', () => {
  assert.equal(isDriveModeSupported('sandrail'), false);
  assert.equal(isDriveModeSupported('pickup'), true);
  const controller = new DriveModeController({ vehicleId: 'sandrail' });
  const result = controller.toggle(0);
  assert.equal(result.ok, false);
  assert.equal(result.reason, DRIVE_REASONS.VEHICLE_UNSUPPORTED);
  assert.equal(controller.getMode(), '4H');
});

test('15 km/h 以下可自由切换，超过阈值明确拒绝', () => {
  assert.equal(DRIVE_MODE_RULES.switchMaxKmh, 15);
  const controller = new DriveModeController();
  const atLimit = controller.switchMode('4L', 15);
  assert.equal(atLimit.ok, true);
  assert.equal(atLimit.mode, '4L');
  assert.equal(controller.getMode(), '4L');

  const tooFast = controller.switchMode('4H', 15.01);
  assert.equal(tooFast.ok, false);
  assert.equal(tooFast.reason, 'drive.tooFast');
  assert.equal(tooFast.maxKmh, 15);
  assert.equal(controller.getMode(), '4L');
  assert.deepEqual(tooFast.events.map((e) => e.type), [DRIVE_EVENT.SWITCH_REJECTED]);
  assert.equal(controller.getState().canToggle, false);

  const reverseFast = controller.switchMode('4H', -8);
  assert.equal(reverseFast.ok, true);
  assert.equal(controller.getMode(), '4H');
});

test('重复选择当前模式不产生切换事件', () => {
  const controller = new DriveModeController();
  const result = controller.switchMode('4H', 0);
  assert.equal(result.ok, true);
  assert.equal(result.unchanged, true);
  assert.deepEqual(result.events, []);
  assert.equal(controller.getMode(), '4H');
});

test('4L 提供更低终传、更大轮端扭矩和更缓油门响应', () => {
  const high = DRIVE_MODE_CONFIG['4H'];
  const low = DRIVE_MODE_CONFIG['4L'];
  assert.ok(low.finalDriveMultiplier > high.finalDriveMultiplier);
  assert.ok(low.wheelTorqueMultiplier > high.wheelTorqueMultiplier);
  assert.ok(low.throttleResponse < high.throttleResponse);
  const controller = new DriveModeController();
  controller.switchMode('4L', 0);
  assert.ok(controller.shapeThrottle(0.35) < 0.35);
  assert.ok(controller.shapeThrottle(1) <= 1);
  assert.ok(controller.shapeThrottle(0.35) > 0);
  assert.equal(controller.getState().transitioning, true);
  controller.update(DRIVE_MODE_RULES.transitionSec, 0);
  assert.equal(controller.getState().transitioning, false);
  assert.equal(controller.getState().params.finalDriveMultiplier, low.finalDriveMultiplier);
});

test('模式切换参数在 transitionSec 内平滑混合', () => {
  const controller = new DriveModeController({ transitionSec: 0.4 });
  controller.switchMode('4L', 0);
  const start = controller.getState();
  assert.equal(start.transitioning, true);
  assert.equal(start.params.blend, 0);
  assert.equal(start.params.finalDriveMultiplier, DRIVE_MODE_CONFIG['4H'].finalDriveMultiplier);

  controller.update(0.2, 0);
  const middle = controller.getState();
  assert.equal(middle.transitioning, true);
  assert.ok(middle.params.blend > 0.49 && middle.params.blend < 0.51);
  assert.ok(middle.params.finalDriveMultiplier > 1 && middle.params.finalDriveMultiplier < DRIVE_MODE_CONFIG['4L'].finalDriveMultiplier);

  controller.update(0.25, 0);
  const done = controller.getState();
  assert.equal(done.transitioning, false);
  assert.equal(done.params.blend, 1);
  assert.equal(done.params.finalDriveMultiplier, DRIVE_MODE_CONFIG['4L'].finalDriveMultiplier);
});

test('切换返回事件、无效模式与无效速度均安全拒绝', () => {
  const controller = new DriveModeController();
  const ok = controller.switchMode('4L', 3);
  assert.equal(ok.ok, true);
  assert.equal(ok.previousMode, '4H');
  assert.deepEqual(ok.events.map((e) => e.type), [DRIVE_EVENT.MODE_CHANGED]);
  assert.equal(controller.switchMode('LOCKED', 0).reason, DRIVE_REASONS.INVALID_MODE);
  assert.equal(controller.switchMode('4H', NaN).reason, DRIVE_REASONS.INVALID_SPEED);
  const can = controller.canSwitch('4H', 20);
  assert.equal(can.ok, false);
  assert.equal(can.reason, DRIVE_REASONS.TOO_FAST);
});

test('模式可序列化和反序列化，读档后默认不处于过渡态', () => {
  const controller = new DriveModeController({ vehicleId: 'pickup' });
  controller.switchMode('4L', 0);
  controller.update(0.1, 0);
  const snapshot = controller.serialize();
  assert.deepEqual(snapshot, { version: 1, vehicleId: 'pickup', mode: '4L' });
  const restored = DriveModeController.deserialize(snapshot);
  assert.equal(restored.vehicleId, 'pickup');
  assert.equal(restored.getMode(), '4L');
  assert.equal(restored.getState().transitioning, false);
  assert.equal(restored.getState().params.finalDriveMultiplier, DRIVE_MODE_CONFIG['4L'].finalDriveMultiplier);
});
