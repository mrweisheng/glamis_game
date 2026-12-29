import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../public/vendor/three.module.js';
import { TerrainData } from '../public/js/terrain-data.js';
import { SandrailPhysics, SANDRAIL_SPEC } from '../public/js/vehicle-physics.js';
import { SandTracks } from '../public/js/sand-tracks.js';
import { createDriveModeController } from '../public/js/drive-mode.js';
import { createWorldSurfaceMap } from '../public/js/world-zones.js';
import { buildPickupSpec } from '../public/js/pickup-spec.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const readU16 = (file) => {
  const buf = fs.readFileSync(file);
  return new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const terrainBase = new TerrainData(
  JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'terrain.json'), 'utf8')),
  readU16(path.join(DATA_DIR, 'height_fine.u16')),
  readU16(path.join(DATA_DIR, 'height_coarse.u16')),
);
const pickupPhysics = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/offroad_pickup/pickup.physics.json'), 'utf8'));
const pickupSpec = buildPickupSpec(
  { label: '四驱越野皮卡' },
  pickupPhysics,
  ['FL', 'FR', 'RL', 'RR'].map(() => ({ p: new THREE.Vector3(), radius: 0.47, width: 0.34 })),
  (v) => new THREE.Vector3(-v.x, v.y, -v.z),
);

function isolatedTerrain() {
  // 明确覆盖 _tracks：只继承地形采样方法，不能把正式会话车辙带进台架。
  return Object.assign(Object.create(terrainBase), { _tracks: new SandTracks() });
}

function makePickup() {
  const c = new SandrailPhysics(isolatedTerrain(), pickupSpec);
  const d = createDriveModeController({ vehicleId: 'pickup' });
  const s = createWorldSurfaceMap();
  Object.assign(c, { autoTrans: true, gravity: 9.81, grip: 1, softness: 1, wheelieControl: true, steerAssist: true });
  return { c, d, s };
}

function stepVehicle(o, dt, input = {}) {
  Object.assign(o.c.input, { throttle: 0, brake: 0, steer: 0, handbrake: false }, input);
  o.c.update(dt);
  o.c.applyDriveMode(o.d.update(dt, o.c.speed * 3.6).params);
  o.c.applySurface(o.s.update(dt, o.c.pos.x, o.c.pos.z).params);
}

function stateFinite(c) {
  const vals = [c.pos.x, c.pos.y, c.pos.z, c.quat.x, c.quat.y, c.quat.z, c.quat.w,
    c.vel.x, c.vel.y, c.vel.z, c.angVelB.x, c.angVelB.y, c.angVelB.z,
    c.engW, c.rpm, c.axleOmega, c.frontAxleOmega, c.rearAxleOmega];
  if (!vals.every(Number.isFinite)) return false;
  return c.wheels.every((w) => Number.isFinite(w.omega + w.angle + w.comp + w.compVel));
}

function runLaunch({ x, z, yaw, mode, hz }) {
  const o = makePickup();
  const { c, d, s } = o;
  if (c.tracks === terrainBase._tracks || c.tracks.chunks.size) throw new Error('台架未隔离车辙');
  c.reset(x, z, yaw);
  let firstBadSec = null;
  let peakRpm = 0;
  const origStep = c.step.bind(c);
  c.step = (dt) => {
    origStep(dt);
    if (!stateFinite(c)) firstBadSec ??= c.time;
    else peakRpm = Math.max(peakRpm, c.rpm);
  };
  for (let i = -2 * hz; i < 4 * hz; i++) {
    if (i === -hz && mode === '4L') d.toggle(c.speed * 3.6);
    c.input.throttle = Math.max(0, Math.min(1, ((i + 1) * 5) / hz));
    c.update(1 / hz);
    c.applyDriveMode(d.update(1 / hz, c.speed * 3.6).params);
    c.applySurface(s.update(1 / hz, c.pos.x, c.pos.z).params);
    if (!stateFinite(c)) firstBadSec ??= (i + 1) / hz;
  }
  const along = (c.pos.x - x) * Math.sin(yaw) + (c.pos.z - z) * Math.cos(yaw);
  return {
    mode: d.mode, hz,
    along: +along.toFixed(2),
    kmh: +(c.forwardSpeed * 3.6).toFixed(1),
    gear: c.gear,
    firstBadSec,
    peakRpm: Math.round(peakRpm),
  };
}

test('皮卡四驱：4H/4L × 两处地形 × 三种外层频率均正向起步且全子步有限', () => {
  const locations = [[671, -1273, 0], [2882, -4086, Math.PI]];
  const rows = [];
  for (const [x, z, yaw] of locations) {
    for (const mode of ['4H', '4L']) {
      for (const hz of [30, 60, 120]) rows.push({ x, expectedMode: mode, ...runLaunch({ x, z, yaw, mode, hz }) });
    }
  }
  for (const r of rows) {
    assert.equal(r.mode, r.expectedMode, `${r.x}/${r.expectedMode}/${r.hz}Hz 未进入指定模式`);
    assert.equal(r.firstBadSec, null, `${r.x}/${r.mode}/${r.hz}Hz 出现非有限子步`);
    assert.ok(r.along > 0, `${r.x}/${r.mode}/${r.hz}Hz 应正向起步，实际位移 ${r.along}`);
    assert.ok(r.kmh > 0, `${r.x}/${r.mode}/${r.hz}Hz 末速应为正，实际 ${r.kmh}`);
    assert.ok(r.peakRpm > 0 && r.peakRpm < 5200, `${r.x}/${r.mode}/${r.hz}Hz 转速失控：${r.peakRpm}`);
  }
  // 同地点同模式跨外层频率位移差目标 ≤5%，避免只在 60Hz 偶然成立。
  for (const x of [671, 2882]) for (const mode of ['4H', '4L']) {
    const group = rows.filter((r) => r.x === x && r.expectedMode === mode).map((r) => r.along);
    const max = Math.max(...group), min = Math.min(...group);
    assert.ok((max - min) / max <= 0.05, `${x}/${mode} 跨频率位移差 ${min}..${max} 超过 5%`);
  }
});

test('皮卡四驱：静置、轻油门、收油、制动、倒车、落地、切回与存读档保持有限', () => {
  // 静置
  {
    const o = makePickup(); o.c.reset(671, -1273, 0);
    for (let i = 0; i < 120; i++) stepVehicle(o, 1 / 60);
    assert.ok(stateFinite(o.c));
    assert.ok(Math.abs(o.c.forwardSpeed) < 0.2, `静置不应自行加速：${o.c.forwardSpeed}`);
  }
  // 4L 轻油门正向缓起
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.d.toggle(0);
    for (let i = 0; i < 120; i++) stepVehicle(o, 1 / 60, { throttle: 0.2 });
    assert.ok(stateFinite(o.c));
    assert.equal(o.d.mode, '4L');
    assert.ok(o.c.forwardSpeed > 0.2, `轻油门应正向移动：${o.c.forwardSpeed}`);
  }
  // 收油滑行
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.d.toggle(0);
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.6 });
    const v1 = o.c.forwardSpeed;
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60);
    assert.ok(stateFinite(o.c));
    assert.ok(v1 > 1 && o.c.forwardSpeed > 0 && o.c.forwardSpeed < v1, `收油应减速不回弹：${v1} -> ${o.c.forwardSpeed}`);
  }
  // 制动
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.d.toggle(0);
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.6 });
    const v1 = o.c.forwardSpeed;
    for (let i = 0; i < 30; i++) stepVehicle(o, 1 / 60, { brake: 1 });
    assert.ok(stateFinite(o.c));
    assert.ok(o.c.forwardSpeed < v1, `制动应降低车速：${v1} -> ${o.c.forwardSpeed}`);
  }
  // 倒车
  {
    const o = makePickup(); o.c.reset(671, -1273, 0);
    for (let i = 0; i < 90; i++) stepVehicle(o, 1 / 60, { brake: 1 });
    assert.ok(stateFinite(o.c));
    assert.equal(o.c.gear, -1);
    assert.ok(o.c.forwardSpeed < -0.5, `倒车应向后移动：${o.c.forwardSpeed}`);
  }
  // 落地后继续可控
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.c.pos.y += 6;
    for (let i = 0; i < 120; i++) stepVehicle(o, 1 / 60);
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.5 });
    assert.ok(stateFinite(o.c));
    assert.ok(o.c.forwardSpeed > 0.5, `落地后应可继续起步：${o.c.forwardSpeed}`);
  }
  // 4L -> 4H
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.d.toggle(0);
    const switched = o.d.toggle(0);
    assert.equal(switched.mode, '4H');
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.5 });
    assert.ok(stateFinite(o.c) && o.c.forwardSpeed > 0.5);
  }
  // 存读档
  {
    const o = makePickup(); o.c.reset(671, -1273, 0); o.d.toggle(0);
    for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.5 });
    const snap = o.c.serializeState();
    const o2 = makePickup();
    assert.equal(o2.c.restoreState(snap), true);
    o2.d.load({ vehicleId: 'pickup', mode: '4L' });
    o2.c.applyDriveMode(o2.d.getState().params);
    for (let i = 0; i < 90; i++) stepVehicle(o2, 1 / 60, { throttle: 0.5 });
    assert.ok(stateFinite(o2.c));
    assert.ok(o2.c.forwardSpeed > 0.5, `读档后应继续行驶：${o2.c.forwardSpeed}`);
  }
});

test('物理故障保护：出现非有限状态时停在有效快照，脱困重置后可恢复', () => {
  const o = makePickup();
  o.c.reset(671, -1273, 0);
  for (let i = 0; i < 20; i++) stepVehicle(o, 1 / 60, { throttle: 0.3 });
  assert.equal(o.c.fault, false);
  // 人为注入一次非法状态，模拟数值异常；保护应回滚到最近有效快照并锁存故障。
  o.c.pos.x = Number.NaN;
  o.c.update(1 / 60);
  assert.equal(o.c.fault, true);
  assert.equal(o.c.isStateFinite(), true, '故障后车辆状态必须仍是有限值');
  assert.ok(Number.isFinite(o.c.pos.x));
  const frozenX = o.c.pos.x, frozenZ = o.c.pos.z;
  o.c.update(1 / 30);
  assert.equal(o.c.pos.x, frozenX);
  assert.equal(o.c.pos.z, frozenZ);
  // 重置清故障，并可重新起步。
  o.c.reset(671, -1273, 0);
  assert.equal(o.c.fault, false);
  for (let i = 0; i < 60; i++) stepVehicle(o, 1 / 60, { throttle: 0.5 });
  assert.equal(o.c.isStateFinite(), true);
  assert.ok(o.c.forwardSpeed > 0.5);
});

test('沙地车后驱分支机构不因四驱参数或切车状态发生改变', () => {
  const run = (params) => {
    const c = new SandrailPhysics(isolatedTerrain(), SANDRAIL_SPEC);
    c.reset(940, -800, 0);
    if (params) c.applyDriveMode(params);
    for (let i = 0; i < 60; i++) c.update(1 / 60);
    for (let i = 0; i < 120; i++) {
      c.input.throttle = 0.5;
      c.update(1 / 60);
    }
    return {
      fourWheelDrive: c.fourWheelDrive,
      along: +((c.pos.x - 940) * 0 + (c.pos.z + 800)).toFixed(4),
      kmh: +(c.forwardSpeed * 3.6).toFixed(3),
      finite: stateFinite(c),
    };
  };
  const base = run(null);
  const with4L = run({ finalDriveMultiplier: 2.1, wheelTorqueMultiplier: 2.1, throttleResponse: 0.62, engineBraking: 1.35 });
  assert.equal(base.fourWheelDrive, false);
  assert.equal(with4L.fourWheelDrive, false);
  assert.equal(base.finite, true);
  assert.deepEqual(with4L, base, '后驱沙地车不应消费四驱模式倍率');
});
