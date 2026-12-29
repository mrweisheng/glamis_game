import test from 'node:test';
import assert from 'node:assert/strict';
import { MissionSystem, MISSION_STATUS } from '../public/js/missions.js';
import { MISSION_BY_ID } from '../public/js/mission-data.js';
import { normalizeRouteState, stepRouteProgress } from '../public/js/route-progress.js';

const circle = (id, x, z, radius) => ({ id, kind: 'circle', center: { x, z }, radius });
const step = (id, text, target) => ({ id, objectiveText: text, targets: [target] });

test('任务目标接口：没有 route 的任务保持现场交互语义', () => {
  const missions = new MissionSystem();
  const obj = missions.getObjective('M03');
  assert.equal(obj.kind, 'onsite');
  assert.equal(obj.textKey, 'mission.m03.objective');
  assert.equal(obj.canInteract, true);
  assert.deepEqual(obj.point, MISSION_BY_ID.M03.interaction.point);
});

test('路线任务：路线未完成不能直接结算，getObjective 跟随当前阶段，存读档保留进度', () => {
  const mission = MISSION_BY_ID.M01;
  const originalRoute = mission.route;
  const route = {
    version: 1,
    missionId: 'M01',
    steps: [
      step('entry', '先驶过旗口', circle('flag', 0, 0, 5)),
      step('exit', '在坡顶停车收车', circle('finish', 20, 0, 5)),
    ],
  };
  mission.route = route;
  try {
    const missions = new MissionSystem();
    const o0 = missions.getObjective('M01');
    assert.equal(o0.kind, 'route');
    assert.equal(o0.text, '先驶过旗口');
    assert.equal(o0.canInteract, false, '路线未走通时不应开放现场停车结算');
    const blocked = missions.complete('M01');
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'mission.routeIncomplete');

    const r1 = stepRouteProgress({
      route, state: missions.getRouteState('M01'), vehicleId: 'sandrail',
      prev: { x: 0, z: -10 }, curr: { x: 0, z: 0 }, grounded: true,
    });
    assert.equal(r1.changed, true);
    missions.setRouteState('M01', r1.state);
    const o1 = missions.getObjective('M01');
    assert.equal(o1.kind, 'route');
    assert.equal(o1.text, '在坡顶停车收车');
    assert.equal(o1.stepIndex, 1);
    assert.equal(o1.canInteract, false);

    const saved = missions.serialize();
    const restored = new MissionSystem(saved);
    assert.equal(restored.getRouteState('M01').stepIndex, 1, '中途路线阶段必须随任务状态保存');

    const r2 = stepRouteProgress({
      route, state: restored.getRouteState('M01'), vehicleId: 'sandrail',
      prev: { x: 10, z: 0 }, curr: { x: 20, z: 0 }, grounded: true,
    });
    assert.equal(r2.changed, true);
    restored.setRouteState('M01', r2.state);
    assert.equal(restored.getRouteState('M01').completed, true);
    const done = restored.complete('M01');
    assert.equal(done.ok, true);
    assert.equal(restored.getStatus('M01'), MISSION_STATUS.COMPLETED);
    const completedObjective = restored.getObjective('M01');
    assert.equal(completedObjective.kind, 'onsite');
    assert.equal(completedObjective.canInteract, false);

    // 热加载空快照会清空路线进度
    const clean = new MissionSystem();
    clean.setRouteState('M01', r1.state);
    clean.load({});
    assert.equal(clean.getRouteState('M01').stepIndex, 0);
  } finally {
    if (originalRoute === undefined) delete mission.route;
    else mission.route = originalRoute;
  }
});
