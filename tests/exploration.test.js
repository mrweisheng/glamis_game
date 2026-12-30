import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExplorationMap, EXPLORATION, BITMAP_ENCODING } from '../public/js/exploration.js';

test('探索网格按 32 m 划分并覆盖 16 km 真实地图', () => {
  const map = new ExplorationMap();
  assert.equal(EXPLORATION.worldSize, 16384);
  assert.equal(EXPLORATION.cellSize, 32);
  assert.equal(EXPLORATION.sampleDistance, 30);
  assert.equal(EXPLORATION.trailRadius, 150);
  assert.equal(map.gridSize, 512);
  assert.equal(map.getExploredCount(), 0);
});

test('连续驾驶按约 30 m 采样并沿线段连续点亮约 150 m 范围', () => {
  const map = new ExplorationMap();
  map.markDiscontinuity();
  const first = map.recordDrivingPosition(940, -800);
  assert.equal(first.revealed, 0);
  assert.equal(first.connected, false);
  assert.equal(map.isExploredAt(940, -800), false);

  const second = map.recordDrivingPosition(970, -800);
  assert.equal(second.connected, true);
  assert.ok(second.revealed > 0);
  assert.equal(map.isExploredAt(955, -800), true);
  assert.equal(map.isExploredAt(955, -740), true);   // 60 m 侧向，位于 150 m 轨迹范围内
  assert.equal(map.isExploredAt(955, -600), false);  // 200 m 侧向，超出范围
});

test('跨传送/脱困/翻正/切车断点后不生成连接线', () => {
  const map = new ExplorationMap();
  map.recordDrivingPosition(0, 0);
  map.recordDrivingPosition(30, 0);
  const before = map.getExploredCount();

  map.markDiscontinuity();
  assert.equal(map.recordDrivingPosition(3000, 0).revealed, 0);
  assert.equal(map.isExploredAt(1500, 0), false);

  map.recordDrivingPosition(3030, 0);
  assert.equal(map.isExploredAt(1500, 0), false);
  assert.equal(map.isExploredAt(3015, 0), true);
  assert.ok(map.getExploredCount() > before);
});

test('脱困或切车调用断点后，新位置没有行驶前不额外点亮', () => {
  const map = new ExplorationMap();
  map.recordDrivingPosition(100, 100);
  const c0 = map.getExploredCount();
  map.markDiscontinuity();
  map.recordDrivingPosition(5000, 5000);
  assert.equal(map.getExploredCount(), c0);
});

test('单次超长跳点自动按断点处理，不画虚假轨迹', () => {
  const map = new ExplorationMap();
  map.recordDrivingPosition(0, 0);
  map.recordDrivingPosition(30, 0);
  const c0 = map.getExploredCount();
  map.recordDrivingPosition(4000, 4000); // 未显式 markDiscontinuity 的保护性保护
  assert.equal(map.getExploredCount(), c0);
  assert.equal(map.isExploredAt(2000, 2000), false);
});

test('关键节点激活只返回一次扩散动画，位图在动画结束后才写入且只扩张一次', () => {
  const facility = new ExplorationMap();
  const a = facility.activateNode('M02', -78, -1972, 'facility');
  assert.equal(a.activated, true);
  assert.equal(a.radius, 450);
  assert.equal(a.pending, true);
  assert.equal(a.revealed, 0);
  assert.ok(a.animation && a.animation.durationSec >= 0.8 && a.animation.durationSec <= 1.2);
  // 动画还没结束：位图不写入，地图上不能提前显示已点亮。
  assert.equal(facility.isExploredAt(-78 + 430, -1972), false);
  const committed = facility.commitNode('M02');
  assert.equal(committed.committed, true);
  assert.ok(committed.revealed > 0);
  assert.equal(facility.isExploredAt(-78 + 430, -1972), true);
  assert.equal(facility.isExploredAt(-78 + 470, -1972), false);
  // 每个节点只扩张一次
  const twice = facility.commitNode('M02');
  assert.equal(twice.committed, false);
  assert.equal(twice.revealed, 0);
  const b = facility.activateNode('M02', -78, -1972, 'facility');
  assert.equal(b.activated, false);
  assert.equal(b.animation, null);
  assert.equal(b.revealed, 0);

  const core = new ExplorationMap();
  const c = core.activateNode('M03', 650, -1250, 'core');
  assert.equal(c.activated, true);
  assert.equal(c.radius, 800);
  assert.equal(core.isExploredAt(650 + 780, -1250), false);
  core.commitNode('M03');
  assert.equal(core.isExploredAt(650 + 780, -1250), true);
  assert.equal(core.isExploredAt(650 + 820, -1250), false);

  // 普通发现点不额外扩散：没有动画，也不需要 commit
  const normal = new ExplorationMap();
  const n = normal.activateNode('L01', 100, 100, 'normal');
  assert.equal(n.activated, true);
  assert.equal(n.radius, 0);
  assert.equal(n.pending, false);
  assert.equal(n.animation, null);
  assert.equal(normal.commitNode('L01').committed, false);
  assert.equal(normal.getExploredCount(), 0);
});

test('节点激活与探索位图可序列化，读档补齐位图但不重播动画', () => {
  const map = new ExplorationMap();
  map.recordDrivingPosition(940, -800);
  map.recordDrivingPosition(970, -800);
  map.activateNode('M03', 650, -1250, 'core');
  const count = map.getExploredCount();   // 动画未结束，位图里还没有节点范围
  const snapshot = map.serialize();
  assert.equal(typeof snapshot.bitmap, 'string');
  assert.ok(snapshot.bitmap.length > 0);

  const restored = new ExplorationMap();
  restored.load(snapshot);
  assert.equal(restored.isExploredAt(955, -800), true);
  assert.equal(restored.isNodeActive('M03'), true);
  // 读档补写已激活节点的位图（存档时动画可能没播完），但不重播动画
  assert.equal(restored.isExploredAt(650 + 780, -1250), true);
  assert.ok(restored.getExploredCount() > count);
  const again = restored.activateNode('M03', 650, -1250, 'core');
  assert.equal(again.activated, false);
  assert.equal(again.animation, null);
  assert.equal(again.revealed, 0);
  assert.equal(restored.commitNode('M03').committed, false);
});

test('奖励扩散与点亮不会自动发现隐藏可选任务', () => {
  const map = new ExplorationMap();
  map.activateNode('M03', 650, -1250, 'core');
  map.commitNode('M03');
  // 探索模块不持有任务状态；这里只确认 800 m 点亮不等价于任务发现。
  assert.equal(map.isExploredAt(650, -1250), true);
  assert.equal(map.isExploredAt(1500, -300), false);
});


test('探索版本号：位图变化时递增，供地图雾层缓存失效', () => {
  const map = new ExplorationMap();
  const v0 = map.version;
  map.recordDrivingPosition(940, -800);
  map.recordDrivingPosition(980, -800);
  assert.ok(map.version > v0, '新轨迹点亮后版本号应递增');
  const v1 = map.version;
  map.recordDrivingPosition(980, -800);
  assert.equal(map.version, v1, '没有新点亮时不应无谓失效缓存');
  map.activateNode('M03', 650, -1250, 'core');
  map.commitNode('M03');
  assert.ok(map.version > v1, '节点扩散写入位图后应递增');
  const v2 = map.version;
  map.load(map.serialize());
  assert.ok(map.version > v2, '读档替换位图后应递增');
});

test('探索位图以 rle-v1 序列化：体积显著小于全量位图，往返一致且兼容旧格式', () => {
  const map = new ExplorationMap();
  map.recordDrivingPosition(940, -800);
  map.recordDrivingPosition(1200, -1100);
  map.recordDrivingPosition(1500, -1400);
  map.activateNode('M03', 624, -1314, 'core');
  map.commitNode('M03');

  const snapshot = map.serialize();
  assert.equal(snapshot.bitmapEncoding, BITMAP_ENCODING.RLE);
  const rawBase64 = Buffer.from(map.bitmap).toString('base64');
  assert.ok(snapshot.bitmap.length < rawBase64.length / 20,
    `压缩后应显著变小：${snapshot.bitmap.length} vs ${rawBase64.length}`);

  const restored = new ExplorationMap();
  restored.load(snapshot);
  assert.equal(restored.getExploredCount(), map.getExploredCount());
  for (const [x, z] of [[940, -800], [1200, -1100], [1500, -1400], [624, -1314], [-5000, 5000]]) {
    assert.equal(restored.isExploredAt(x, z), map.isExploredAt(x, z), `坐标 (${x},${z}) 探索状态应一致`);
  }

  // 旧存档：无 bitmapEncoding 的全量 base64 位图仍可读取
  const legacy = { ...snapshot, bitmap: rawBase64 };
  delete legacy.bitmapEncoding;
  const legacyRestored = new ExplorationMap();
  legacyRestored.load(legacy);
  assert.equal(legacyRestored.getExploredCount(), map.getExploredCount());

  // 损坏的 RLE 不得覆盖当前位图，退回空图
  const broken = { ...snapshot, bitmap: Buffer.from([1, 2, 3]).toString('base64') };
  const empty = new ExplorationMap();
  empty.load(broken);
  assert.equal(empty.getExploredCount(), 0);
});
