// 世界资产契约：GLB 清单、节点/材质/锚点命名与运行时约定保持一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validateWorldAssets, CONTRACT, MANIFEST_PATH } from '../tools/world-assets-check.mjs';

test('世界资产：全部 GLB 与 manifest 通过契约检查', () => {
  const res = validateWorldAssets();
  assert.equal(res.ok, true, res.errors.join('\n'));
  assert.ok(res.rows.length >= 40, '世界资产数量不足');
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

test('世界资产：十个主题站点已接入配方且资产/锚点/机制节点有效', async () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const { WORLD_ASSET_FILES } = await import('../public/js/world-asset-files.js');
  const { SITE_RECIPES, siteRecipeFor } = await import('../public/js/site-recipes.js');
  const { MISSION_BY_ID } = await import('../public/js/mission-data.js');
  const stemOf = (assetKey) => path.basename(WORLD_ASSET_FILES[assetKey] || '', '.glb');
  const usedAssets = new Set();
  for (const id of ['M04', 'M05', 'M06', 'O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07']) {
    const recipe = siteRecipeFor(MISSION_BY_ID[id]);
    assert.ok(SITE_RECIPES[id], `${id} 缺少主题配方（仍是通用现场站）`);
    const key = stemOf(recipe.asset);
    assert.ok(key && manifest.assets[key], `${id} 配方资产 ${recipe.asset} 未登记或未构建`);
    assert.ok(!usedAssets.has(key), `${id} 与其它点位共用同一 GLB（${key}），违反差异化规则`);
    usedAssets.add(key);
    const entry = manifest.assets[key];
    for (const name of recipe.glow?.anchors || []) assert.ok(entry.anchors[name] != null, `${id} 缺少锚点 Glow:${name}`);
    for (const name of [recipe.label?.anchor || 'Label']) assert.ok(entry.anchors[name] != null, `${id} 缺少标签锚点 ${name}`);
    for (const [role, nodeName] of Object.entries(recipe.mechanism || {})) {
      assert.ok(entry.nodes.includes(nodeName), `${id} 机制角色 ${role} 对应节点 ${nodeName} 不在 ${key} 中`);
    }
    for (const mat of recipe.segments || []) assert.ok(entry.dynamicMaterials.includes(mat), `${id} 缺少灯段材质 ${mat}`);
  }
  for (const id of ['M04', 'O03', 'O06']) {
    const recipe = siteRecipeFor(MISSION_BY_ID[id]);
    assert.ok(recipe.mechanism && Object.keys(recipe.mechanism).length > 0, `${id} 应带可动机构`);
  }
});

test('世界资产：GLB 路径清单与 manifest 一一对应，营地地标结构已登记', async () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const { WORLD_ASSET_FILES } = await import('../public/js/world-asset-files.js');
  const stems = Object.values(WORLD_ASSET_FILES).map((p) => path.basename(p, '.glb')).sort();
  const keys = Object.keys(manifest.assets).sort();
  assert.deepEqual(stems, keys, 'WORLD_ASSET_FILES 与 manifest 资产列表不一致');
  for (const [key, stem] of Object.entries({
    overlookDeck: 'overlook_deck', swingSet: 'swing_set', bleachers: 'bleachers',
    campCanopy: 'camp_canopy', campRamada: 'camp_ramada', camperTrailer: 'camper_trailer',
    trailSign: 'trail_sign', spawnSignpost: 'spawn_signpost', utilityPole: 'utility_pole',
  })) {
    assert.ok(WORLD_ASSET_FILES[key]?.endsWith(`${stem}.glb`), `缺少营地地标资产登记 ${key}`);
    assert.ok(manifest.assets[stem], `${stem} 未构建进 manifest`);
  }
});

test('世界资产：第三方 CC0 资产有来源/许可台账且不占任务点专用配方', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const third = Object.entries(manifest.assets).filter(([, e]) => e.meta?.thirdParty);
  assert.ok(third.length >= 20, '第三方资产数量不足');
  for (const [key, e] of third) {
    const tp = e.meta.thirdParty;
    assert.equal(tp.provider, 'Poly Haven');
    assert.ok(/CC0/.test(tp.license), key + ' 许可应为 CC0');
    assert.ok(tp.id && tp.url && tp.authors, key + ' 缺少 id/url/authors');
    assert.ok(e.tris <= e.meta.budgetTris, key + ' 超出三角面预算');
    assert.ok(e.bytes <= 900 * 1024, key + ' 体积过大');
  }
});
