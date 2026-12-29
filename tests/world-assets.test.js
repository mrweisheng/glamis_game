// 世界资产契约：GLB 清单、节点/材质/锚点命名与运行时约定保持一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateWorldAssets, CONTRACT, MANIFEST_PATH } from '../tools/world-assets-check.mjs';

test('世界资产：全部 GLB 与 manifest 通过契约检查', () => {
  const res = validateWorldAssets();
  assert.equal(res.ok, true, res.errors.join('\n'));
  assert.ok(res.rows.length >= 10, '世界资产数量不足');
});

test('世界资产：三站可动节点、动态材质与灯罩自发光契约', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  for (const key of ['m01_shelter', 'm02_pump', 'north_pole']) {
    const e = manifest.assets[key];
    assert.ok(e, `缺少 ${key}`);
    assert.deepEqual([...e.movable].sort(), [...CONTRACT[key].movable].sort(), `${key} 可动节点与契约不一致`);
    for (const m of CONTRACT[key].dynamic) assert.ok(e.dynamicMaterials.includes(m), `${key} 缺少动态材质 ${m}`);
  }
  assert.ok(manifest.assets.m01_shelter.dynamicMaterials.includes('FlipFront'));
  assert.ok(manifest.assets.m01_shelter.dynamicMaterials.includes('FlipBack'));
  assert.ok(manifest.assets.m02_pump.dynamicMaterials.includes('GaugeFace'));
  assert.ok(manifest.assets.m02_pump.dynamicMaterials.includes('ReflectorFace'));
});

test('世界资产：锚点覆盖运行时发光、标签、灯光与接线', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const anchors = (key) => manifest.assets[key].anchors;
  assert.deepEqual(anchors('m01_shelter').Glow_0, [1.28, 2.28, 0.98]);
  assert.deepEqual(anchors('m02_pump').Glow_0, [-1.75, 2.66, -0.72]);
  assert.deepEqual(anchors('north_pole').Glow_2, [2.2, 10.37, 0.48]);
  assert.deepEqual(anchors('north_pole').CableStart, [1.8, 2.16, -0.92]);
  assert.deepEqual(anchors('pickup_carport').Attach, [2.35, 3.12, 3.65]);
  assert.deepEqual(anchors('service_pole').Top, [0, 2.7, 0]);
  for (const key of ['site_normal', 'site_facility']) {
    assert.ok(anchors(key).Glow_0 && anchors(key).Label && anchors(key).Beacon, `${key} 缺少现场锚点`);
  }
});

test('世界资产：每个资产登记了主题/角色/原型与三角面预算', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  for (const [key, e] of Object.entries(manifest.assets)) {
    assert.ok(e.meta.theme, `${key} 缺少 theme`);
    assert.ok(e.meta.role, `${key} 缺少 role`);
    assert.ok(e.meta.archetype, `${key} 缺少 archetype`);
    assert.ok(e.meta.budgetTris >= e.tris, `${key} 超出三角面预算`);
    const size = e.bounds.size;
    assert.ok(size.every((v) => Number.isFinite(v) && v > 0), `${key} 包围盒异常`);
  }
});
