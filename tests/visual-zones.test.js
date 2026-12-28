import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVisualZoneMask, sampleVisualZoneMask, ZONE_MASK_WORLD } from '../public/js/visual-zones.js';
import { SURFACE_ZONES } from '../public/js/world-zones.js';
import { SURFACE_TYPES } from '../public/js/surface-map.js';
import { MISSION_BY_ID } from '../public/js/mission-data.js';

test('视觉地表遮罩：五种地表区域都能生成非零权重，且各自由对应通道表示', () => {
  const mask = buildVisualZoneMask(SURFACE_ZONES, 256, ZONE_MASK_WORLD);
  assert.equal(mask.data.length, 256 * 256 * 4);
  const expect = [
    ['M06', SURFACE_TYPES.BARE_ROCK],
    ['O03', SURFACE_TYPES.COMPACTED_ROAD],
    ['O01', SURFACE_TYPES.COMPACTED_ROAD],
    ['O02', SURFACE_TYPES.GRAVEL],
    ['O02', SURFACE_TYPES.WASH_HARDPAN],
  ];
  for (const [id, type] of expect) {
    const p = MISSION_BY_ID[id].interaction.point;
    const w = sampleVisualZoneMask(mask, p.x, p.z);
    assert.ok(w[type] > 0.8, `${id} 在 ${type} 上的视觉权重应接近 1，实际 ${w[type]}`);
  }
});

test('视觉地表遮罩：远离区域的出生点保持纯沙地（四通道为 0）', () => {
  const mask = buildVisualZoneMask(SURFACE_ZONES, 256, ZONE_MASK_WORLD);
  const w = sampleVisualZoneMask(mask, 940, -800);
  assert.equal(w.compacted_road, 0);
  assert.equal(w.gravel, 0);
  assert.equal(w.wash_hardpan, 0);
  assert.equal(w.bare_rock, 0);
});
