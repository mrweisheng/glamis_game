import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PARKING_STATE, PARKING_REASON, PARKING_EVENT, PARKING_DEFAULTS,
  createParkingInteractionController,
} from '../public/js/parking-interaction.js';

const target = (over = {}) => ({
  id: 'M03', x: 650, z: -1250, radiusM: 8, stopSpeedKmh: 5, cancelSpeedKmh: 3,
  durationSec: [1, 2], actionKey: 'interact', ...over,
});

test('停车交互：远距、过快、可用三种状态按阈值准确切换', () => {
  const c = createParkingInteractionController();
  c.setTarget(target());
  let s = c.update({ x: 700, z: -1250, speedKmh: 0, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.FAR);
  assert.equal(s.reason, PARKING_REASON.OUT_OF_RANGE);
  s = c.update({ x: 652, z: -1250, speedKmh: 8, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.TOO_FAST);
  s = c.update({ x: 652, z: -1250, speedKmh: 4.9, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.TOO_FAST, '过程动作在 3～5 km/h 不应显示可按');
  assert.equal(s.target.startSpeedKmh, 3);
  s = c.update({ x: 652, z: -1250, speedKmh: 2.9, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.READY);
});

test('停车交互：只按模拟 dt 累计，暂停不补算墙钟，恢复后走完剩余时长', () => {
  const c = createParkingInteractionController();
  c.setTarget(target());
  let s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, trigger: true });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.45 });
  assert.ok(Math.abs(s.progress - 0.3) < 0.02, `20% 进度基准: ${s.progress}`);
  // 暂停期间主循环不调用 update，进度必须冻结；恢复后只补模拟时间，不补墙钟。
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.3 });
  assert.ok(Math.abs(s.progress - 0.5) < 0.02, `恢复后应从 30% 继续: ${s.progress}`);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.74 });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.02 });
  assert.equal(s.state, PARKING_STATE.COMPLETED);
});

test('停车交互：按一次立即反馈，松开按键也继续并在配置时长内完成', () => {
  const events = [];
  const c = createParkingInteractionController({ onEvent: (e) => events.push(e) });
  c.setTarget(target());
  let s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, trigger: true, nowMs: 1000 });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
  const feedback = events.find((e) => e.type === PARKING_EVENT.FEEDBACK);
  assert.ok(feedback);
  assert.equal(feedback.feedbackDeadlineMs, 100);
  assert.equal(feedback.progress, 0);
  const duration = s.durationSec;
  assert.equal(duration, 1.5);
  // 后续帧不再按任何键，动作仍应继续。
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 1.2, nowMs: 2200 });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
  assert.ok(s.progress > 0.79 && s.progress < 0.81);
  assert.ok(events.some((e) => e.type === PARKING_EVENT.PROGRESS));
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.5, nowMs: 2700 });
  assert.equal(s.state, PARKING_STATE.COMPLETED);
  assert.ok(events.some((e) => e.type === PARKING_EVENT.COMPLETED));
});

test('停车交互：操作中移动超过取消阈值自动取消且可重试', () => {
  const events = [];
  const c = createParkingInteractionController({ onEvent: (e) => events.push(e) });
  c.setTarget(target());
  c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, trigger: true, nowMs: 0 });
  let s = c.update({ x: 650, z: -1250, speedKmh: 3.1, dt: 0.1, nowMs: 100 });
  assert.equal(s.state, PARKING_STATE.READY);
  assert.equal(s.reason, PARKING_REASON.MOVED);
  assert.ok(events.some((e) => e.type === PARKING_EVENT.CANCELLED && e.reason === PARKING_REASON.MOVED));
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, nowMs: 200 });
  assert.equal(s.state, PARKING_STATE.READY);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, trigger: true, nowMs: 300 });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
});

test('停车交互：持续按住不会自动重试，松开后再次按下即可开始', () => {
  const c = createParkingInteractionController();
  c.setTarget(target());
  c.update({ x: 650, z: -1250, speedKmh: 0, holding: true, dt: 0.5 });
  let s = c.update({ x: 650, z: -1250, speedKmh: 3.6, holding: true, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.READY);
  assert.equal(s.reason, PARKING_REASON.MOVED);
  // 仍按着不会自动重试
  s = c.update({ x: 650, z: -1250, speedKmh: 0, holding: true, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.READY);
  // 松开后再按一次才重新开始
  c.update({ x: 650, z: -1250, speedKmh: 0, holding: false, dt: 0.1 });
  s = c.update({ x: 650, z: -1250, speedKmh: 0, holding: true, dt: 0.1 });
  assert.equal(s.state, PARKING_STATE.IN_PROGRESS);
});

test('停车交互：普通动作按一次立即完成，并在同一帧给出反馈', () => {
  const events = [];
  const c = createParkingInteractionController({ onEvent: (e) => events.push(e) });
  // 声明时长低于关键动作下限（1 s）即普通动作
  c.setTarget(target({ durationSec: [0.1, 0.2] }));
  let s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, nowMs: 500 });
  assert.equal(s.state, PARKING_STATE.READY);
  assert.equal(s.immediate, true);
  s = c.update({ x: 650, z: -1250, speedKmh: 0, dt: 0.016, trigger: true, nowMs: 516 });
  assert.equal(s.state, PARKING_STATE.COMPLETED);
  assert.equal(s.progress, 1);
  const types = events.map((e) => e.type);
  assert.ok(types.indexOf(PARKING_EVENT.FEEDBACK) >= 0);
  assert.ok(types.indexOf(PARKING_EVENT.COMPLETED) > types.indexOf(PARKING_EVENT.FEEDBACK));
});

test('停车交互：每个目标使用自己声明的时长，而不是控制器默认值', () => {
  const c = createParkingInteractionController();
  c.setTarget(target({ durationSec: [1, 2] }));
  assert.equal(c.getState().durationSec, 1.5);
  c.setTarget(target({ durationSec: 1.2 }));
  assert.equal(c.getState().durationSec, 1.2);
  assert.equal(c.getState().immediate, false);
  c.setTarget(null);
  assert.equal(c.getState().durationSec, PARKING_DEFAULTS.defaultDurationSec);
});

test('停车交互：无目标与非有限输入安全处理', () => {
  const c = createParkingInteractionController();
  let s = c.update({ x: 0, z: 0, speedKmh: 0, trigger: true });
  assert.equal(s.state, PARKING_STATE.IDLE);
  c.setTarget(target());
  s = c.update({ x: NaN, z: 0, speedKmh: Infinity, trigger: true });
  assert.equal(s.state, PARKING_STATE.FAR);
  assert.equal(c.setTarget(null).state, PARKING_STATE.IDLE);
  assert.equal(PARKING_DEFAULTS.feedbackDeadlineMs, 100);
});

test('停车交互：普通动作仍可在 5 km/h 内一次完成，过程动作只在 3 km/h 内开放', () => {
  const immediate = createParkingInteractionController();
  immediate.setTarget(target({ durationSec: [0.1, 0.2] }));
  let s = immediate.update({ x: 650, z: -1250, speedKmh: 4.9, dt: 0.016 });
  assert.equal(s.state, PARKING_STATE.READY);
  assert.equal(s.target.startSpeedKmh, 5);
  s = immediate.update({ x: 650, z: -1250, speedKmh: 4.9, dt: 0.016, trigger: true });
  assert.equal(s.state, PARKING_STATE.COMPLETED);
  const process = createParkingInteractionController();
  process.setTarget(target());
  s = process.update({ x: 650, z: -1250, speedKmh: 3.1, dt: 0.016, trigger: true });
  assert.equal(s.state, PARKING_STATE.TOO_FAST);
  assert.equal(s.target.startSpeedKmh, 3);
});
