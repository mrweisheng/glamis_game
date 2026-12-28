import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BASE_DRIVE_PARAMS,
  isFourWheelDrive,
  normalizeDriveModeParams,
  getDriveTorqueScale,
  allocateFourWheelDriveTorque,
  shapeDriveModeThrottle,
  stepWheelOmega,
} from '../public/js/drivetrain.js';

test('只有显式 4WD 规格进入四驱分支', () => {
  assert.equal(isFourWheelDrive({ drivetrain: { type: '4WD' } }), true);
  assert.equal(isFourWheelDrive({ drivetrain: { type: 'RWD' } }), false);
  assert.equal(isFourWheelDrive(null), false);
});

test('4L 轮端额外倍率抵消终传倍率，避免重复平方叠加', () => {
  const low = { finalDriveMultiplier: 2.1, wheelTorqueMultiplier: 2.1 };
  assert.ok(Math.abs(getDriveTorqueScale(low) - 1) < 1e-9);
  const high = { finalDriveMultiplier: 1, wheelTorqueMultiplier: 1 };
  assert.equal(getDriveTorqueScale(high), 1);
  assert.ok(Math.abs(allocateFourWheelDriveTorque(1000, low).total - 1000) < 1e-9);
});

test('四驱固定 50/50 分配前后桥且左右轮各得一半桥扭矩', () => {
  const out = allocateFourWheelDriveTorque(800, BASE_DRIVE_PARAMS);
  assert.equal(out.frontAxle, 400);
  assert.equal(out.rearAxle, 400);
  assert.equal(out.frontWheel, 200);
  assert.equal(out.rearWheel, 200);
  assert.ok(Math.abs(out.frontAxle + out.rearAxle - out.total) < 1e-9);
});

test('4L 油门低开度更缓而全油门仍到满值', () => {
  assert.ok(shapeDriveModeThrottle(0.35, 0.62) < 0.35);
  assert.equal(shapeDriveModeThrottle(1, 0.62), 1);
  assert.equal(shapeDriveModeThrottle(-5, 0.62), 0);
  assert.equal(shapeDriveModeThrottle(Number.NaN, 0.62), 0);
});

test('单轮角速度积分保留驱动与路面反力，制动不会把轮子拖成反转', () => {
  const accelerated = stepWheelOmega(0, 600, 200, 10, 2, 0.1);
  assert.ok(accelerated > 0);
  const braked = stepWheelOmega(1, 0, 0, 1000, 2, 0.1);
  assert.equal(braked, 0);
});

test('非法传动参数安全回退到基础值', () => {
  const p = normalizeDriveModeParams({ finalDriveMultiplier: -1, wheelTorqueMultiplier: 0, throttleResponse: 9, engineBraking: 'x' });
  assert.deepEqual(p, BASE_DRIVE_PARAMS);
  assert.equal(getDriveTorqueScale(null), 1);
});
