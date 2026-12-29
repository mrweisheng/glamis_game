import assert from 'node:assert/strict';
import { test } from 'node:test';
import { landmarkInSight, createSightingTracker, SIGHTING_DEFAULTS } from '../public/js/discovery.js';

const flatTerrain = { height: () => 0 };
const camera = { x: 0, y: 2, z: 0 };
const forward = { x: 0, y: 0, z: 1 };
const target = { x: 0, z: 1000, topY: 60, heightM: 60 };

test('远眺发现：目标在正前视锥内且投影足够大时可见', () => {
  assert.equal(landmarkInSight({ camera, forward, target, fovDeg: 62, aspect: 16 / 9, terrainData: flatTerrain }), true);
});

test('远眺发现：背对、超出视锥或距离过远不可发现', () => {
  assert.equal(landmarkInSight({ camera, forward: { x: 0, y: 0, z: -1 }, target, terrainData: flatTerrain }), false);
  assert.equal(landmarkInSight({ camera, forward: { x: 1, y: 0, z: 0 }, target, terrainData: flatTerrain }), false);
  assert.equal(landmarkInSight({ camera, forward, target: { ...target, z: 99999 }, terrainData: flatTerrain }), false);
});

test('远眺发现：投影低于可辨尺寸或有山体遮挡时不可发现', () => {
  // 远而矮的地标投影过小
  const tiny = { x: 0, z: 4000, topY: 10, heightM: 3 };
  assert.equal(landmarkInSight({ camera, forward, target: tiny, terrainData: flatTerrain, minProjectedPx: 10 }), false);
  // 中途有山脊挡住
  const ridge = { height: (x, z) => (z > 300 && z < 500 ? 80 : 0) };
  assert.equal(landmarkInSight({ camera, forward, target, terrainData: ridge }), false);
  // 正当的缓坡低于视线则不阻挡
  const gentle = { height: () => 1 };
  assert.equal(landmarkInSight({ camera, forward, target, terrainData: gentle }), true);
});

test('远眺发现：持续可见 0.6 秒才触发，遮挡或中断会清零', () => {
  const tracker = createSightingTracker();
  assert.equal(SIGHTING_DEFAULTS.holdSec, 0.6);
  assert.equal(SIGHTING_DEFAULTS.checksPerSec, 4);
  assert.equal(tracker.update('O05', true, 0.25), false);
  assert.equal(tracker.update('O05', true, 0.25), false);
  assert.ok(Math.abs(tracker.progress('O05') - 0.5) < 1e-9);
  // 中间被遮挡一次：累计清零
  assert.equal(tracker.update('O05', false, 0.25), false);
  assert.equal(tracker.progress('O05'), 0);
  assert.equal(tracker.update('O05', true, 0.25), false);
  assert.equal(tracker.update('O05', true, 0.25), false);
  assert.equal(tracker.update('O05', true, 0.25), true, '连续 0.75 秒（含首个 0.25 步）触发');
  assert.equal(tracker.progress('O05'), 0, '触发后累计清零，不会重复发奖');
});
