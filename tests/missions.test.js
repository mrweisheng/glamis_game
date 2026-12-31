import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MISSION_DATA, MISSION_IDS, MISSION_BY_ID } from '../public/js/mission-data.js';
import {
  MissionSystem, MISSION_STATUS, MAIN_BATCH_RULES,
} from '../public/js/missions.js';

function completeWithRoute(missions, id) {
  const mission = missions.getMission(id);
  if (mission?.route) {
    missions.setRouteState(id, { version: mission.route.version, stepIndex: mission.route.steps.length, completed: true, ownerVehicleId: null });
  }
  return missions.complete(id);
}

test('任务数据覆盖 6 条主线和 7 条可选任务', () => {
  const main = MISSION_DATA.filter((m) => m.type === 'main');
  const optional = MISSION_DATA.filter((m) => m.type === 'optional');
  assert.equal(main.length, 6);
  assert.equal(optional.length, 7);
  assert.deepEqual(main.map((m) => m.id), ['M01', 'M02', 'M03', 'M04', 'M05', 'M06']);
  assert.deepEqual(optional.map((m) => m.id), ['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07']);
  assert.equal(new Set(MISSION_IDS).size, 13);
});

test('任务坐标与文档一致，未标定落点明确标记', () => {
  const byId = Object.fromEntries(MISSION_DATA.map((m) => [m.id, m]));
  assert.deepEqual(byId.M01.position, { x: 1038, z: -863 });
  assert.deepEqual(byId.M02.position, { x: -78, z: -1972 });
  assert.deepEqual(byId.M03.position, { x: 624, z: -1314 });
  assert.deepEqual(byId.M04.position, { x: -467, z: -2865 });
  assert.deepEqual(byId.M05.position, { x: 2810, z: 1198 });
  assert.deepEqual(byId.M06.position, { x: -2139, z: -3109 });
  assert.equal(byId.O01.positionCalibration, 'pending');
  assert.equal(byId.O02.positionCalibration, 'pending');
  assert.equal(byId.O03.nodeRadius, 450);
  assert.equal(byId.M03.nodeRadius, 800);
  assert.equal(byId.M03.unlocksVehicle, 'pickup');
});

test('首批三站的设施锚点与停车交互点分开建模，并朝向真实来车方向', () => {
  const byId = Object.fromEntries(MISSION_DATA.map((m) => [m.id, m]));
  for (const id of ['M01', 'M02', 'M03']) {
    const m = byId[id];
    assert.ok(m.propAnchor, `${id} 缺少独立设施锚点`);
    assert.notEqual(m.propAnchor, m.interaction.point, `${id} 设施锚点不能复用地标对象`);
    assert.ok(Number.isFinite(m.propAnchor.x) && Number.isFinite(m.propAnchor.z) && Number.isFinite(m.propAnchor.yaw));
  }
  const m01Gate = byId.M01.route.steps[0].targets[0];
  const m01GateMid = { x: (m01Gate.a.x + m01Gate.b.x) * 0.5, z: (m01Gate.a.z + m01Gate.b.z) * 0.5 };
  const m01Yaw = Math.atan2(m01GateMid.x - byId.M01.interaction.point.x, m01GateMid.z - byId.M01.interaction.point.z);
  assert.ok(Math.abs(byId.M01.propAnchor.yaw - m01Yaw) < 0.01, 'M01 计程棚应面向旗口来车方向');
  const m02Low = byId.M02.route.steps[0].targets[0].center;
  const m02Yaw = Math.atan2(m02Low.x - byId.M02.interaction.point.x, m02Low.z - byId.M02.interaction.point.z);
  assert.ok(Math.abs(byId.M02.propAnchor.yaw - m02Yaw) < 0.01, 'M02 泵站正面应朝向低区出口');
  // 停车中心到设施锚点保持至少 8 m，车停在空地上而不是压在设备模型里。
  for (const id of ['M01', 'M02', 'M03', 'M04', 'M05', 'O01', 'O02', 'O04', 'O05', 'O06', 'O07']) {
    const m = byId[id];
    const d = Math.hypot(m.propAnchor.x - m.interaction.point.x, m.propAnchor.z - m.interaction.point.z);
    assert.ok(d >= 7.9, `${id} 设施锚点离停车中心过近：${d.toFixed(1)} m`);
  }
});

test('任务数据具备完整执行字段', () => {
  for (const m of MISSION_DATA) {
    assert.ok(m.id && m.title && m.type && (m.type === 'optional' || m.batch != null));
    assert.ok(m.position && Number.isFinite(m.position.x) && Number.isFinite(m.position.z));
    assert.ok(Array.isArray(m.discovery?.methods) && m.discovery.methods.length > 0);
    assert.ok(m.startCondition && m.objective && m.completion && m.interaction?.point);
    assert.ok(Array.isArray(m.worldChanges));
    assert.equal(typeof m.canCompleteEarly, 'boolean');
  }
});

test('开局批次同时开放三条主线', () => {
  const state = new MissionSystem();
  assert.deepEqual(state.getAvailableMainIds(), ['M01', 'M02', 'M03']);
  assert.equal(MAIN_BATCH_RULES.length, 3);
});

test('每条主线批次规则明确', () => {
  assert.deepEqual(
    MAIN_BATCH_RULES.map((r) => ({ batch: r.batch, requiredCompleted: r.requiredCompleted })),
    [{ batch: 1, requiredCompleted: 0 }, { batch: 2, requiredCompleted: 2 }, { batch: 3, requiredCompleted: 1 }],
  );
});

test('北杆提前完成立即解锁皮卡且不依赖 M01/M02', () => {
  const missions = new MissionSystem();
  const result = missions.complete('M03');
  assert.equal(result.ok, true);
  assert.equal(missions.getStatus('M03'), MISSION_STATUS.COMPLETED);
  assert.ok(missions.unlockedVehicles.includes('pickup'));
  assert.equal(missions.getStatus('M01'), MISSION_STATUS.AVAILABLE);
  assert.equal(missions.getStatus('M02'), MISSION_STATUS.AVAILABLE);
  assert.deepEqual(result.events.map((e) => e.type), ['mission.completed', 'vehicle.unlocked']);
});

test('批次 2 在批次 1 任意完成两个后开放', () => {
  const missions = new MissionSystem();
  completeWithRoute(missions, 'M01');
  assert.equal(missions.isBatchOpen(2), false);
  missions.complete('M03');
  assert.equal(missions.isBatchOpen(2), true);
  assert.deepEqual(missions.getAvailableMainIds(), ['M02', 'M04', 'M05']);
  completeWithRoute(missions, 'M04');
  assert.equal(missions.isBatchOpen(3), true);
  assert.equal(missions.getStatus('M06'), MISSION_STATUS.AVAILABLE);
  assert.deepEqual(missions.getAvailableMainIds(), ['M02', 'M05', 'M06']);
});

test('可选任务未发现前隐藏，发现后永久进入列表且不阻塞主线', () => {
  const missions = new MissionSystem();
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.HIDDEN);
  assert.equal(missions.getDiscoveredOptionalIds().length, 0);
  const events = missions.discover('O01', 'scene_clue');
  assert.equal(events.length, 1);
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.AVAILABLE);
  assert.deepEqual(missions.getDiscoveredOptionalIds(), ['O01']);
  missions.discover('O01', 'scene_clue');
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.AVAILABLE);
  missions.complete('M03');
  assert.ok(missions.unlockedVehicles.includes('pickup'));
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.AVAILABLE);
});

test('related main mission can discover optional mission', () => {
  const missions = new MissionSystem();
  missions.discover('O03', 'related:main:M04', { relatedMainId: 'M04' });
  assert.equal(missions.getStatus('O03'), MISSION_STATUS.HIDDEN);
  completeWithRoute(missions, 'M01');
  missions.complete('M03');
  completeWithRoute(missions, 'M04');
  assert.equal(missions.getStatus('O03'), MISSION_STATUS.AVAILABLE);
});

test('同一时间只能追踪一个任务', () => {
  const missions = new MissionSystem();
  assert.equal(missions.track('M01').ok, true);
  assert.equal(missions.trackedId, 'M01');
  assert.equal(missions.track('M02').ok, true);
  assert.equal(missions.trackedId, 'M02');
  assert.equal(missions.getTracked().id, 'M02');
  assert.equal(missions.untrack().ok, true);
  assert.equal(missions.trackedId, null);
});

test('隐藏和已完成任务不可追踪', () => {
  const missions = new MissionSystem();
  assert.equal(missions.track('O01').ok, false);
  assert.equal(missions.track('O01').reason, 'mission.hidden');
  completeWithRoute(missions, 'M01');
  assert.equal(missions.track('M01').ok, false);
  assert.equal(missions.track('M01').reason, 'mission.completed');
});

test('任务在完成入口当场结算，不产生交付或重玩步骤', () => {
  const missions = new MissionSystem();
  missions.track('M02');
  const result = completeWithRoute(missions, 'M02');
  assert.equal(result.ok, true);
  assert.equal(missions.getTracked(), null);
  assert.equal(missions.getStatus('M02'), MISSION_STATUS.COMPLETED);
  assert.equal(missions.complete('M02').reason, 'mission.completed');
  assert.equal(typeof missions.returnToDeliver, 'undefined');
  assert.equal(typeof missions.replay, 'undefined');
});

test('序列化可恢复任务、解锁、追踪与可选发现', () => {
  const missions = new MissionSystem();
  missions.complete('M03');
  missions.discover('O03', 'proximity');
  missions.track('O03');
  const snapshot = missions.serialize();
  const restored = MissionSystem.deserialize(snapshot);
  assert.equal(restored.getStatus('M03'), MISSION_STATUS.COMPLETED);
  assert.equal(restored.getStatus('O03'), MISSION_STATUS.TRACKED);
  assert.equal(restored.trackedId, 'O03');
  assert.ok(restored.unlockedVehicles.includes('pickup'));
  assert.deepEqual(restored.getAvailableMainIds(), ['M01', 'M02']);
});

test('现场线索（scene_clue）按设施锚点半径发现，已发现后不重复触发', () => {
  const missions = new MissionSystem();
  const o01 = MISSION_DATA.find((m) => m.id === 'O01');
  assert.deepEqual(o01.discovery.methods, ['scene_clue']);
  const r = o01.discovery.radiusM;
  const anchor = o01.propAnchor;

  // 半径外：不发现
  assert.equal(missions.checkProximity(anchor.x + r + 5, anchor.z, 1).length, 0);
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.HIDDEN);

  // 进入场景线索半径：以 scene_clue 真实触发
  const events = missions.checkProximity(anchor.x + r - 1, anchor.z, 2);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'mission.discovered');
  assert.equal(events[0].method, 'scene_clue');
  assert.equal(missions.getStatus('O01'), MISSION_STATUS.AVAILABLE);
  assert.equal(missions.discoveredBy.O01, 'scene_clue');

  // 已发现后不重复返回
  assert.equal(missions.checkProximity(anchor.x, anchor.z, 3).length, 0);

  // 仍声明 proximity 的任务继续按 position 触发
  const o03 = MISSION_DATA.find((m) => m.id === 'O03');
  assert.ok(o03.discovery.methods.includes('proximity'));
  const prox = missions.checkProximity(o03.position.x + o03.discovery.radiusM - 1, o03.position.z, 4);
  assert.ok(prox.some((e) => e.missionId === 'O03' && e.method === 'proximity'));
});

test('M04 路线目标：getObjective 跟随路线阶段，未走通路线不能结算', () => {
  const missions = new MissionSystem();
  completeWithRoute(missions, 'M01');
  missions.complete('M03');
  assert.equal(missions.isBatchOpen(2), true);
  const m04 = MISSION_BY_ID.M04;
  const o0 = missions.getObjective('M04');
  assert.equal(o0.kind, 'route');
  assert.equal(o0.text, m04.route.steps[0].objectiveText);
  assert.equal(o0.canInteract, false);
  assert.equal(missions.complete('M04').reason, 'mission.routeIncomplete');
});
