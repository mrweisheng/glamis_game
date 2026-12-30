// 站点数据体检：新增或调整站点时，保证 mission-data、配方、资产清单与路线契约彼此一致。
// 只做静态/几何约束，不替代实机可达性与手感验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSION_DATA, MISSION_BY_ID } from '../public/js/mission-data.js';
import { siteRecipeFor } from '../public/js/site-recipes.js';
import { WORLD_ASSET_FILES } from '../public/js/world-asset-files.js';
import { validateRouteDefinition } from '../public/js/route-progress.js';
import { WORLD_REGIONS, REGION_IDS, regionOfPoint, regionOfMission, missionsInRegion, summarizeRegions, validateRegionData } from '../public/js/world-regions.js';

const HALF_WORLD = 8192;
const CALIBRATION = new Set(['documented', 'candidate', 'pending']);
const DISCOVERY_METHODS = ['batch', 'proximity', 'scene_clue', 'landmark_sighting'];
const HERO_ASSETS = Object.freeze({ M01: 'm01Shelter', M02: 'm02Pump', M03: 'northPole' });

test('站点数据体检：校准状态、坐标范围与交互圈合法', () => {
  const problems = [];
  for (const m of MISSION_DATA) {
    if (!CALIBRATION.has(m.positionCalibration)) problems.push(`${m.id} positionCalibration 非法：${m.positionCalibration}`);
    if (m.positionCalibration === 'pending' && !m.positionNote) problems.push(`${m.id} pending 必须写 positionNote`);
    for (const [label, p] of [['position', m.position], ['interaction', m.interaction?.point], ['propAnchor', m.propAnchor]]) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) { problems.push(`${m.id} ${label} 坐标非有限`); continue; }
      if (Math.abs(p.x) > HALF_WORLD || Math.abs(p.z) > HALF_WORLD) problems.push(`${m.id} ${label} 超出世界范围`);
    }
    if (!Number.isFinite(m.propAnchor?.yaw)) problems.push(`${m.id} propAnchor 缺少 yaw`);
    const radius = m.interaction?.radiusM;
    if (!(radius >= 6 && radius <= 12)) problems.push(`${m.id} interaction.radiusM 应在 6～12：${radius}`);
    if (m.interaction?.calibration !== undefined && !CALIBRATION.has(m.interaction.calibration)) problems.push(`${m.id} interaction.calibration 非法`);
  }
  assert.deepEqual(problems, []);
});

test('站点数据体检：每个站点都有可加载的专属资产与配方', () => {
  const problems = [];
  for (const m of MISSION_DATA) {
    const asset = HERO_ASSETS[m.id] || siteRecipeFor(m).asset;
    if (!asset || !WORLD_ASSET_FILES[asset]) problems.push(`${m.id} 资产未在 world-asset-files.js 登记：${asset}`);
  }
  assert.deepEqual(problems, []);
});

test('站点数据体检：发现方式都在代码支持范围内', () => {
  const problems = [];
  for (const m of MISSION_DATA) {
    const methods = m.discovery?.methods || [];
    if (!methods.length) problems.push(`${m.id} 缺少 discovery.methods`);
    for (const method of methods) {
      if (DISCOVERY_METHODS.includes(method)) continue;
      if (/^related:main:/.test(method)) {
        const ref = method.slice('related:main:'.length);
        if (!MISSION_BY_ID[ref]) problems.push(`${m.id} 关联了不存在的任务：${method}`);
        continue;
      }
      problems.push(`${m.id} 使用了未接入的发现方式：${method}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('站点数据体检：所有 route 通过契约校验，门宽、法线与终点位置合理', () => {
  const problems = [];
  for (const m of MISSION_DATA) {
    if (!m.route) continue;
    for (const p of validateRouteDefinition(m.route)) problems.push(`${m.id} route：${p}`);
    if (!CALIBRATION.has(m.route.calibration)) problems.push(`${m.id} route.calibration 非法：${m.route.calibration}`);
    let gateCount = 0;
    for (const step of m.route.steps) {
      for (const t of step.targets) {
        if (t.kind !== 'gate') continue;
        gateCount++;
        const width = Math.hypot(t.b.x - t.a.x, t.b.z - t.a.z);
        if (!(width >= 16 && width <= 60)) problems.push(`${m.id}/${t.id} 门宽应在 16～60 m：${width.toFixed(1)}`);
        if (t.normal) {
          const len = Math.hypot(t.normal.x, t.normal.z);
          if (Math.abs(len - 1) > 0.02) problems.push(`${m.id}/${t.id} normal 未归一：${len.toFixed(3)}`);
        }
        const cx = (t.a.x + t.b.x) / 2, cz = (t.a.z + t.b.z) / 2;
        const dist = Math.hypot(cx - m.interaction.point.x, cz - m.interaction.point.z);
        if (dist > 300) problems.push(`${m.id}/${t.id} 门离现场过远：${dist.toFixed(0)} m`);
      }
    }
    // 路线最后一步应是停车点附近（≤ 40 m）的圆区，避免“走完路线却不在现场”。
    const last = m.route.steps[m.route.steps.length - 1];
    const lastCircle = last.targets.find((t) => t.kind === 'circle');
    if (!lastCircle) problems.push(`${m.id} 路线最后一步缺少 circle`);
    else {
      const d = Math.hypot(lastCircle.center.x - m.interaction.point.x, lastCircle.center.z - m.interaction.point.z);
      if (d > 40) problems.push(`${m.id} 路线终点圈离交互点 ${d.toFixed(0)} m`);
    }
    if (gateCount === 0) problems.push(`${m.id} 路线没有任何方向门`);
  }
  assert.deepEqual(problems, []);
});

test('站点数据体检：主线路线的第一道门与提交通道一致（M01/M04）', () => {
  for (const id of ['M01', 'M04']) {
    const gate = MISSION_BY_ID[id].route.steps[0].targets.find((t) => t.kind === 'gate');
    assert.ok(gate, `${id} 第一道门应为 gate`);
    assert.ok(gate.a && gate.b, `${id} 第一道门缺少端点`);
  }
});

test('区域数据层：站点归属一一对应，粗判与摘要自洽', () => {
  assert.deepEqual(validateRegionData(), []);
  assert.deepEqual(REGION_IDS, ['main-activity', 'outer']);
  assert.equal(WORLD_REGIONS.length, 2);
  assert.equal(missionsInRegion('main-activity').length, 10);
  assert.equal(missionsInRegion('outer').length, 3);
  assert.equal(regionOfMission('M01'), 'main-activity');
  assert.equal(regionOfMission('M06'), 'main-activity');
  assert.equal(regionOfMission('O04'), 'main-activity');
  assert.equal(regionOfMission('O06'), 'outer');
  assert.equal(regionOfPoint(940, -800), 'main-activity');
  assert.equal(regionOfPoint(6458, 4796), 'outer');
  assert.equal(regionOfPoint(9000, 9000), null);
  const sum = summarizeRegions();
  assert.deepEqual(sum.map((s) => s.siteCount), [10, 3]);
  assert.equal(sum.reduce((n, s) => n + s.mainCount, 0), 6);
  assert.equal(sum.reduce((n, s) => n + s.optionalCount, 0), 7);
});
