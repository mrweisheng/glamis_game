import test from 'node:test';
import assert from 'node:assert/strict';
import { tachometerState } from '../public/js/hud-ui.js';
import { SANDRAIL_SPEC } from '../public/js/vehicle-physics.js';

test('仪表量程按车辆规格归一化：皮卡 4500 断油不能被压到固定 7500 量程内', () => {
  const sand = tachometerState(SANDRAIL_SPEC, 3750);
  assert.equal(sand.limit, 7500);
  assert.equal(sand.redline, 7050);
  assert.ok(Math.abs(sand.ratio - 0.5) < 1e-9);
  assert.equal(sand.hot, false);
  const pickup = tachometerState({ revLimit: 4500, shiftUp: 3850 }, 4000);
  assert.equal(pickup.limit, 4500);
  assert.equal(pickup.redline, 3850);
  assert.ok(pickup.ratio > 0.88 && pickup.ratio < 0.90);
  assert.equal(pickup.hot, true);
  const over = tachometerState({ revLimit: 4500, shiftUp: 3850 }, 99999);
  assert.equal(over.ratio, 1);
  const fallback = tachometerState({}, NaN);
  assert.equal(fallback.limit, 7500);
  assert.equal(fallback.ratio, 0);
  assert.equal(fallback.hot, false);
});