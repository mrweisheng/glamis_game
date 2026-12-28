import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SURFACE_IDS, SURFACE_TYPES, SURFACE_PARAMS, SURFACE_TRANSITION,
  SurfaceMap, createSurfaceMap, blendSurfaceWeights, blendSurfaceParams,
  paramsFromWeights,
} from '../public/js/surface-map.js';

test('五种地表齐全且参数口径满足设计方向', () => {
  assert.deepEqual(SURFACE_IDS, [
    'sand', 'compacted_road', 'gravel', 'bare_rock', 'wash_hardpan',
  ]);
  const sand = SURFACE_PARAMS[SURFACE_TYPES.SAND];
  const road = SURFACE_PARAMS[SURFACE_TYPES.COMPACTED_ROAD];
  const gravel = SURFACE_PARAMS[SURFACE_TYPES.GRAVEL];
  const rock = SURFACE_PARAMS[SURFACE_TYPES.BARE_ROCK];
  const wash = SURFACE_PARAMS[SURFACE_TYPES.WASH_HARDPAN];
  assert.ok(road.gripLong > sand.gripLong);
  assert.ok(road.sinkage < sand.sinkage && road.rollingResistance < sand.rollingResistance);
  assert.ok(gravel.sinkage > road.sinkage && gravel.sinkage < sand.sinkage);
  assert.ok(gravel.gripLat < sand.gripLat);
  assert.ok(rock.gripLong > road.gripLong && rock.gripLat > sand.gripLat);
  assert.ok(rock.sinkage < 0.05);
  assert.ok(wash.sinkage < gravel.sinkage && wash.gripLong > gravel.gripLong);
  assert.ok(wash.gripLong < road.gripLong);
});

test('未配置区域回落到沙地基底', () => {
  const map = new SurfaceMap();
  const sample = map.query(940, -800);
  assert.equal(sample.type, 'sand');
  assert.equal(sample.valid, true);
  assert.deepEqual(sample.weights, {
    sand: 1, compacted_road: 0, gravel: 0, bare_rock: 0, wash_hardpan: 0,
  });
  assert.deepEqual(sample.params, SURFACE_PARAMS.sand);
});

test('圆、矩形和线段走廊区域可查询且内部为对应材质', () => {
  const map = new SurfaceMap({
    zones: [
      { id: 'rock-patch', type: 'bare_rock', shape: 'circle', x: 100, z: 200, r: 80, blendM: 40 },
      { id: 'road', type: 'compacted_road', shape: 'box', xMin: -50, xMax: 150, zMin: -20, zMax: 20, blendM: 20 },
      { id: 'wash', type: 'wash_hardpan', shape: 'corridor', width: 16, blendM: 20, points: [{ x: 300, z: 0 }, { x: 500, z: 100 }] },
      { id: 'loose', type: 'gravel', shape: 'corridor', width: 10, blendM: 10, points: [{ x: 0, z: 300 }, { x: 200, z: 300 }] },
    ],
  });
  assert.equal(map.query(100, 200).type, 'bare_rock');
  assert.equal(map.query(100, 0).type, 'compacted_road');
  assert.equal(map.query(400, 50).type, 'wash_hardpan');
  assert.equal(map.query(100, 300).type, 'gravel');
  assert.equal(map.query(-500, -500).type, 'sand');
  assert.equal(map.query(100, 200).zoneIds.includes('rock-patch'), true);
});

test('区域边缘在 blendM 内平滑衰减而非瞬变', () => {
  const map = new SurfaceMap({
    zones: [{ id: 'road', type: 'compacted_road', shape: 'box', xMin: 0, xMax: 100, zMin: 0, zMax: 100, blendM: 40 }],
  });
  const inside = map.query(50, 50);
  const halfway = map.query(50, 120);
  const outside = map.query(50, 160);
  assert.equal(inside.type, 'compacted_road');
  assert.equal(outside.type, 'sand');
  assert.ok(halfway.weights.compacted_road > 0 && halfway.weights.compacted_road < 1);
  assert.ok(halfway.weights.sand > 0 && halfway.weights.sand < 1);
  assert.ok(Math.abs(halfway.weights.sand + halfway.weights.compacted_road - 1) < 1e-9);
});

test('重叠区域权重归一化且狭缝始终空出沙地比例', () => {
  const map = new SurfaceMap({
    zones: [
      { id: 'road', type: 'compacted_road', shape: 'circle', x: 0, z: 0, r: 100, blendM: 0 },
      { id: 'rock', type: 'bare_rock', shape: 'circle', x: 0, z: 0, r: 100, blendM: 0 },
    ],
  });
  const sample = map.query(0, 0);
  const total = Object.values(sample.weights).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.ok(sample.weights.compacted_road >= 0.49 && sample.weights.compacted_road <= 0.51);
  assert.ok(sample.weights.bare_rock >= 0.49 && sample.weights.bare_rock <= 0.51);
});

test('材质切换默认 0.2 s，且限制在 0.1～0.3 s', () => {
  assert.equal(SURFACE_TRANSITION.minSec, 0.1);
  assert.equal(SURFACE_TRANSITION.maxSec, 0.3);
  assert.equal(SURFACE_TRANSITION.defaultSec, 0.2);
  assert.equal(new SurfaceMap().transitionSec, 0.2);
  assert.equal(new SurfaceMap({ transitionSec: 0.01 }).transitionSec, 0.1);
  assert.equal(new SurfaceMap({ transitionSec: 2 }).transitionSec, 0.3);
});

test('进入新材质时在 0.1～0.3 s 内平滑过渡并在结束后精确落位', () => {
  const map = new SurfaceMap({
    transitionSec: 0.2,
    zones: [{ id: 'rock', type: 'bare_rock', shape: 'box', xMin: 0, xMax: 200, zMin: 0, zMax: 200, blendM: 0 }],
  });
  map.update(0.05, -50, -50);
  assert.equal(map.getCurrent().type, 'sand');

  map.update(0.05, 100, 100);
  const quarter = map.getCurrent();
  assert.equal(quarter.transitioning, true);
  assert.ok(quarter.progress > 0.2 && quarter.progress < 0.3);
  assert.ok(quarter.params.sinkage < 1 && quarter.params.sinkage > SURFACE_PARAMS.bare_rock.sinkage);

  map.update(0.10, 100, 100);
  const threeQuarter = map.getCurrent();
  assert.ok(threeQuarter.progress > 0.7 && threeQuarter.progress < 0.8);

  map.update(0.1, 100, 100);
  const done = map.getCurrent();
  assert.equal(done.transitioning, false);
  assert.equal(done.progress, 1);
  assert.deepEqual(done.params, SURFACE_PARAMS.bare_rock);
  assert.equal(done.type, 'bare_rock');
});

test('过渡中目标改变会从当前混合值无跳变地重新起算', () => {
  const map = new SurfaceMap({
    transitionSec: 0.2,
    zones: [
      { id: 'rock', type: 'bare_rock', shape: 'box', xMin: 0, xMax: 100, zMin: 0, zMax: 100, blendM: 0 },
      { id: 'road', type: 'compacted_road', shape: 'box', xMin: 200, xMax: 300, zMin: 0, zMax: 100, blendM: 0 },
    ],
  });
  map.update(0.1, 50, 50);
  const mid = map.getCurrent();
  assert.ok(mid.weights.bare_rock > 0 && mid.weights.sand > 0);
  map.update(0.05, 250, 50);
  const changed = map.getCurrent();
  assert.ok(changed.weights.bare_rock > 0 && changed.weights.compacted_road > 0);
  assert.ok(Math.abs(changed.weights.bare_rock + changed.weights.compacted_road + changed.weights.sand - 1) < 1e-9);
});

test('混合函数、paramsFromWeights 和序列化往返正确', () => {
  const from = { sand: 1, compacted_road: 0, gravel: 0, bare_rock: 0, wash_hardpan: 0 };
  const to = { sand: 0, compacted_road: 0, gravel: 0, bare_rock: 1, wash_hardpan: 0 };
  const half = blendSurfaceWeights(from, to, 0.5);
  assert.ok(Math.abs(half.sand - 0.5) < 1e-9 && Math.abs(half.bare_rock - 0.5) < 1e-9);
  const params = blendSurfaceParams(SURFACE_PARAMS.sand, SURFACE_PARAMS.bare_rock, 0.5);
  assert.ok(Math.abs(params.gripLong - 1.11) < 1e-9);
  assert.deepEqual(paramsFromWeights(half), params);

  const map = createSurfaceMap({
    baseType: 'sand',
    transitionSec: 0.25,
    zones: [{ id: 'road', type: 'compacted_road', shape: 'box', xMin: 10, xMax: 20, zMin: 10, zMax: 20, blendM: 5 }],
  });
  map.update(0.25, 15, 15);
  const snapshot = map.serialize();
  const restored = SurfaceMap.deserialize(snapshot);
  assert.equal(restored.transitionSec, 0.25);
  assert.equal(restored.zones.length, 1);
  assert.equal(restored.getCurrent().type, 'compacted_road');
  assert.deepEqual(restored.getCurrent().weights, map.getCurrent().weights);
});

test('无效输入、重置区域和基底切换均安全处理', () => {
  const map = new SurfaceMap({ zones: [{ type: 'bare_rock', shape: 'circle', x: 0, z: 0, r: 50 }] });
  assert.equal(map.query(NaN, 0).valid, false);
  assert.equal(map.addZone({ type: 'unknown', shape: 'circle', x: 0, z: 0, r: 10 }), null);
  assert.equal(map.addZone({ type: 'gravel', shape: 'box', xMin: 5, xMax: 1, zMin: 0, zMax: 1 }), null);
  assert.equal(map.removeZone('zone-0'), true);
  assert.equal(map.removeZone('zone-0'), false);
  map.setBaseType('compacted_road');
  assert.equal(map.query(9999, 9999).type, 'compacted_road');
  assert.equal(map.setBaseType('lava'), false);
});

