import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUTE_EVENT, ROUTE_REASON, validateRouteDefinition, normalizeRouteState, stepRouteProgress,
} from '../public/js/route-progress.js';
import { MISSION_DATA, MISSION_BY_ID } from '../public/js/mission-data.js';

const circle = (id, x, z, radius, extra = {}) => ({ id, kind: 'circle', center: { x, z }, radius, ...extra });
const gate = (id, z, direction = 'both', extra = {}) => ({
  id, kind: 'gate', a: { x: -5, z }, b: { x: 5, z }, direction, ...extra,
});
const step = (id, targets, extra = {}) => ({ id, objectiveText: `${id} 目标`, targets, ...extra });
const route = (steps, extra = {}) => ({ version: 1, missionId: 'T01', steps, ...extra });
const input = (r, state, prev, curr, over = {}) => stepRouteProgress({
  route: r, state, vehicleId: 'sandrail', prev, curr, dt: 1 / 60, grounded: true, ...over,
});

test('路线定义校验：ID、半径、门端点、方向与中文目标文本', () => {
  const valid = route([
    step('s1', [circle('c1', 0, 0, 8)]),
    step('s2', [gate('g1', 20, 'positive')]),
  ]);
  assert.deepEqual(validateRouteDefinition(valid), []);
  const bad = route([
    step('dup', [circle('c', 0, 0, 0)]),
    step('dup', [gate('g', 0, 'sideways'), { id: 'g2', kind: 'gate', a: { x: 0, z: 0 }, b: { x: 0, z: 0 } }]),
    { id: 's3', targets: [] },
  ], { version: 0 });
  const problems = validateRouteDefinition(bad).join('|');
  assert.match(problems, /version/);
  assert.match(problems, /step id 重复/);
  assert.match(problems, /radius 必须为正数/);
  assert.match(problems, /direction 非法/);
  assert.match(problems, /不能重合/);
  assert.match(problems, /缺少 objectiveText/);
  assert.match(problems, /缺少 targets/);
});

test('圆区路线：高速穿透可命中，切线与圈外不误判，完成后边界抖动不重复发事件', () => {
  const r = route([step('entry', [circle('bowl', 0, 0, 5)])]);
  const state0 = normalizeRouteState(r);
  // 两端都在圈外的高速线段穿过圆区
  const high = input(r, state0, { x: -20, z: 0 }, { x: 20, z: 0 });
  assert.equal(high.changed, true);
  assert.equal(high.state.completed, true);
  assert.equal(high.events[0].type, ROUTE_EVENT.STEP);
  assert.equal(high.events[0].stepId, 'entry');
  assert.ok(Math.abs(high.events[0].t - 0.375) < 1e-9);
  // 恰好在圆外 0.1 m 的平行线不命中
  const outside = input(r, state0, { x: -20, z: 5.1 }, { x: 20, z: 5.1 });
  assert.equal(outside.changed, false);
  // 已有进度后再次经过边界不得重复发奖
  const again = input(r, high.state, { x: -20, z: 0 }, { x: 20, z: 0 });
  assert.equal(again.changed, false);
  assert.equal(again.events.length, 0);
  // 当前就在圈内且没有位移：按当前位置命中
  const inside = input(r, state0, { x: 0, z: 0 }, { x: 0, z: 0 });
  assert.equal(inside.changed, true);
});

test('方向门：高速过面、横向范围、方向与切线判定', () => {
  const r = route([step('northGate', [gate('g1', 0, 'positive')])]);
  const state0 = normalizeRouteState(r);
  const hit = input(r, state0, { x: 0, z: -50 }, { x: 0, z: 50 });
  assert.equal(hit.changed, true);
  assert.ok(Math.abs(hit.events[0].t - 0.5) < 1e-9);
  const reverse = input(r, state0, { x: 0, z: 50 }, { x: 0, z: -50 });
  assert.equal(reverse.changed, false, '逆行不得完成有方向门');
  const lateral = input(r, state0, { x: 5.1, z: -10 }, { x: 5.1, z: 10 });
  assert.equal(lateral.changed, false, '门横向范围外不得命中');
  const parallel = input(r, state0, { x: -10, z: 0 }, { x: 10, z: 0 });
  assert.equal(parallel.changed, false, '沿门线不穿过面');
  const fromEdge = input(r, state0, { x: 0, z: 0 }, { x: 0, z: 1 });
  assert.equal(fromEdge.changed, true, '从门线上正向离开应按正向过面');
});

test('同帧多门按交点时间排序；顺序颠倒时只结算先到的那一步', () => {
  const r = route([
    step('g1', [gate('a', 0, 'positive')]),
    step('g2', [gate('b', 10, 'positive')]),
  ]);
  const state0 = normalizeRouteState(r);
  const both = input(r, state0, { x: 0, z: -5 }, { x: 0, z: 15 });
  assert.equal(both.state.completed, true);
  assert.deepEqual(both.events.map((e) => e.type), [ROUTE_EVENT.STEP, ROUTE_EVENT.STEP, ROUTE_EVENT.COMPLETED]);
  assert.equal(both.events[0].stepId, 'g1');
  assert.equal(both.events[1].stepId, 'g2');
  assert.ok(both.events[0].t < both.events[1].t);

  const reversed = route([
    step('g2', [gate('b', 10, 'positive')]),
    step('g1', [gate('a', 0, 'positive')]),
  ]);
  const out = input(reversed, normalizeRouteState(reversed), { x: 0, z: -5 }, { x: 0, z: 15 });
  assert.equal(out.changed, true);
  assert.equal(out.state.stepIndex, 1);
  assert.equal(out.state.completed, false);
  assert.deepEqual(out.events.map((e) => e.stepId), ['g2']);
});

test('跳点、断点、腾空与车辆归属：不连线、不飞越、不让另一辆车补完', () => {
  const r = route([
    step('g1', [gate('a', 0, 'positive')]),
    step('g2', [gate('b', 10, 'positive')]),
  ]);
  const state0 = normalizeRouteState(r);
  const jump = input(r, state0, { x: 0, z: -200 }, { x: 0, z: 200 });
  assert.equal(jump.changed, false);
  assert.equal(jump.reason, ROUTE_REASON.JUMP);
  const discontinuity = input(r, state0, { x: 0, z: -1 }, { x: 0, z: 1 }, { discontinuity: true });
  assert.equal(discontinuity.reason, ROUTE_REASON.DISCONTINUITY);

  const airRoute = route([step('jumpGate', [gate('a', 0, 'positive')])]);
  const air = input(airRoute, normalizeRouteState(airRoute), { x: 0, z: -10 }, { x: 0, z: 10 }, { grounded: false });
  assert.equal(air.changed, false, '未标记冲坡口的门不得靠腾空命中');
  const airAllowed = route([step('jumpGate', [gate('a', 0, 'positive', { allowAirborne: true })])]);
  const airOk = input(airAllowed, normalizeRouteState(airAllowed), { x: 0, z: -10 }, { x: 0, z: 10 }, { grounded: false });
  assert.equal(airOk.changed, true);

  // 沙地车过第一门后切到皮卡：第二门不得由另一辆车补完
  const first = input(r, state0, { x: 0, z: -1 }, { x: 0, z: 1 }, { vehicleId: 'sandrail' });
  assert.equal(first.state.stepIndex, 1);
  assert.equal(first.state.ownerVehicleId, 'sandrail');
  const other = input(r, first.state, { x: 0, z: 9 }, { x: 0, z: 11 }, { vehicleId: 'pickup' });
  assert.equal(other.changed, false);
  assert.equal(other.reason, ROUTE_REASON.VEHICLE_MISMATCH);
  const same = input(r, first.state, { x: 0, z: 9 }, { x: 0, z: 11 }, { vehicleId: 'sandrail' });
  assert.equal(same.state.completed, true);
  // 另一辆车真正从第一道门重新进入时，才原子替换未完成尝试并清掉原车进度。
  const notReenter = input(r, first.state, { x: 0, z: 1 }, { x: 0, z: 2 }, { vehicleId: 'pickup' });
  assert.equal(notReenter.reason, ROUTE_REASON.VEHICLE_MISMATCH);
  const restart = input(r, first.state, { x: 0, z: -1 }, { x: 0, z: 1 }, { vehicleId: 'pickup' });
  assert.equal(restart.changed, true);
  assert.equal(restart.state.ownerVehicleId, 'pickup');
  assert.equal(restart.state.stepIndex, 1);
  assert.equal(restart.events[0].vehicleId, 'pickup');
});

test('路线状态兼容：无效版本回安全起点，已完成任务保留永久完成', () => {
  const r = route([step('s1', [circle('c1', 0, 0, 5)]), step('s2', [circle('c2', 20, 0, 5)])]);
  const badVersion = normalizeRouteState(r, { version: 999, stepIndex: 2, completed: true, ownerVehicleId: 'pickup' });
  assert.deepEqual(badVersion, { version: 1, stepIndex: 0, completed: false, ownerVehicleId: null, branchId: null });
  const kept = normalizeRouteState(r, { version: 999, stepIndex: 0 }, { missionCompleted: true });
  assert.equal(kept.completed, true);
  assert.equal(kept.stepIndex, 2);
  const current = normalizeRouteState(r, { version: 1, stepIndex: 1, completed: false, ownerVehicleId: 'pickup' });
  assert.deepEqual(current, { version: 1, stepIndex: 1, completed: false, ownerVehicleId: 'pickup', branchId: null });
});

test('生产候选路线：M01 先过旗口再收车，M02 必须下低区并经正向出口到泵站', () => {
  for (const m of MISSION_DATA.filter((x) => x.route)) {
    assert.deepEqual(validateRouteDefinition(m.route), [], `${m.id} 的 route 定义不完整`);
  }
  const m01 = MISSION_BY_ID.M01;
  const gate = m01.route.steps[0].targets[0];
  const cx = (gate.a.x + gate.b.x) * 0.5, cz = (gate.a.z + gate.b.z) * 0.5;
  const ex = gate.b.x - gate.a.x, ez = gate.b.z - gate.a.z;
  const len = Math.hypot(ex, ez), nx = -ez / len, nz = ex / len;
  const before = { x: cx - nx * 18, z: cz - nz * 18 };
  const after = { x: cx + nx * 18, z: cz + nz * 18 };
  const p1 = input(m01.route, normalizeRouteState(m01.route), before, after);
  assert.equal(p1.state.stepIndex, 1, 'M01 应先通过试跑旗口');
  assert.equal(p1.state.completed, false);
  const p2 = input(m01.route, p1.state, after, m01.interaction.point);
  assert.equal(p2.state.completed, true, 'M01 进入坡顶收车区后路线完成');

  const m02 = MISSION_BY_ID.M02;
  const bowl = m02.route.steps[0].targets[0];
  const exitGates = m02.route.steps[1].targets.filter((g) => g.kind === 'gate');
  const terrace = m02.route.steps[2].targets[0];
  const pump = m02.interaction.point;
  assert.equal(m02.route.version, 4, '改变分支/阶段定义后路线版本必须升级');
  assert.deepEqual(exitGates.map((g) => g.branch), ['west', 'east'], '必须分别记录西肩与东侧出口');
  assert.ok(Math.hypot(bowl.center.x - terrace.center.x, bowl.center.z - terrace.center.z) > bowl.radius + terrace.radius + 50,
    '低区、出口与台地不得再相互覆盖');

  const terraceNudge = input(m02.route, normalizeRouteState(m02.route), { x: -104, z: -2025 }, { x: -103.9, z: -2020.5 });
  assert.equal(terraceNudge.changed, false, '台地短挪不能代替先下低区');
  const terracePulse = input(m02.route, normalizeRouteState(m02.route), { x: -104, z: -2020 }, { x: -104, z: -2020 });
  assert.equal(terracePulse.changed, false, '在台地原地停着也不能推进路线');

  const toLow = input(m02.route, normalizeRouteState(m02.route), { x: bowl.center.x, z: bowl.center.z + bowl.radius + 8 }, bowl.center);
  assert.equal(toLow.state.stepIndex, 1, '进入低区只完成第一阶段');
  assert.equal(toLow.state.completed, false);
  assert.equal(toLow.state.branchId, null);

  const branches = new Map();
  for (const exitGate of exitGates) {
    const gateMid = { x: (exitGate.a.x + exitGate.b.x) / 2, z: (exitGate.a.z + exitGate.b.z) / 2 };
    const gateOut = { x: gateMid.x + exitGate.normal.x * 6, z: gateMid.z + exitGate.normal.z * 6 };
    const throughGate = input(m02.route, toLow.state, bowl.center, gateOut);
    assert.equal(throughGate.state.stepIndex, 2, `${exitGate.branch} 出口应在低区之后判定`);
    assert.equal(throughGate.state.branchId, exitGate.branch, '必须记住实际走过的出口');
    assert.equal(throughGate.state.completed, false, '出口门不能与台地停车点同帧缩成一步');
    const toPump = input(m02.route, throughGate.state, gateOut, pump);
    assert.equal(toPump.state.completed, true, `经 ${exitGate.branch} 出口抵达台地后才完成路线`);
    assert.equal(toPump.state.branchId, exitGate.branch, '完成后仍保留分支记录');
    branches.set(exitGate.branch, throughGate);
    const reverseGate = input(m02.route, toLow.state, gateOut, bowl.center);
    assert.equal(reverseGate.changed, false, '从台地逆向穿门不能当作出口');
  }

  // 已进低区后从任意真实爬升路线进入泵站台地：容错圈补记出口，不要求压中白环门。
  const rimFallback = input(m02.route, toLow.state, { x: -135, z: -2026 }, { x: pump.x, z: pump.z });
  assert.equal(rimFallback.state.completed, true, '已下低区后进入泵站台地应可完成路线');
  assert.equal(rimFallback.state.branchId, null, '漏过白环门不伪造具体分支');
  // 换车后若仍在原路径中段，不替换路线；真正重新进入低区才清掉旧分支与旧车归属。
  const west = branches.get('west');
  const wrongMid = input(m02.route, west.state, { x: pump.x, z: pump.z }, { x: pump.x + 1, z: pump.z }, { vehicleId: 'pickup' });
  assert.equal(wrongMid.reason, ROUTE_REASON.VEHICLE_MISMATCH);
  const reenter = input(m02.route, west.state, { x: bowl.center.x, z: bowl.center.z + bowl.radius + 8 }, bowl.center, { vehicleId: 'pickup' });
  assert.equal(reenter.changed, true);
  assert.equal(reenter.state.stepIndex, 1);
  assert.equal(reenter.state.ownerVehicleId, 'pickup');
  assert.equal(reenter.state.branchId, null, '重新从入口开始时必须清掉旧出口分支');
});

test('M04 Dogleg 候选路线：错位双门后进岔口，绕过门或逆行不完成', () => {
  const m04 = MISSION_BY_ID.M04;
  assert.ok(m04.route, 'M04 应带路线判定');
  assert.deepEqual(validateRouteDefinition(m04.route), []);
  const [entryStep, turnStep, junctionStep] = m04.route.steps;
  const g1 = entryStep.targets[0], g2 = turnStep.targets[0], zone = junctionStep.targets[0];
  const mid = (g) => ({ x: (g.a.x + g.b.x) / 2, z: (g.a.z + g.b.z) / 2 });
  const c1 = mid(g1), c2 = mid(g2);
  const d1 = g1.normal, d2 = g2.normal;
  const before1 = { x: c1.x - d1.x * 30, z: c1.z - d1.z * 30 };
  const after2 = { x: c2.x + d2.x * 20, z: c2.z + d2.z * 20 };

  const walk = (points) => {
    let state = normalizeRouteState(m04.route);
    let prev = points[0], events = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 1; k <= n; k++) {
        const curr = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n };
        const res = stepRouteProgress({ route: m04.route, state, vehicleId: 'sandrail', prev, curr, dt: 0.02, grounded: true });
        if (res.changed) { state = res.state; events.push(...res.events); }
        prev = curr;
      }
    }
    return { state, events };
  };

  const good = walk([before1, c1, c2, after2, zone.center]);
  assert.equal(good.state.completed, true);
  assert.deepEqual(
    good.events.filter((e) => e.type === ROUTE_EVENT.STEP).map((e) => e.stepId),
    ['m04-entry', 'm04-turn', 'm04-junction'],
  );
  assert.ok(good.events.some((e) => e.type === ROUTE_EVENT.COMPLETED));

  const reverse = walk([zone.center, c2, c1, before1]);
  assert.equal(reverse.state.completed, false, '反向穿过不能完成');
  assert.equal(reverse.state.stepIndex, 0);

  const skipTurn = walk([before1, c1, zone.center]);
  assert.equal(skipTurn.state.completed, false, '只过第一道门直接到岔口不能完成');
  assert.equal(skipTurn.state.stepIndex, 1);
});

test('M05 横切/低绕分支与 M06 岩坡爬升：按方向门顺序判定并记住分支', () => {
  const walk = (route, points) => {
    let state = normalizeRouteState(route);
    let prev = points[0], events = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 1; k <= n; k++) {
        const curr = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n };
        const res = stepRouteProgress({ route, state, vehicleId: 'sandrail', prev, curr, dt: 0.02, grounded: true });
        if (res.changed) { state = res.state; events.push(...res.events); }
        prev = curr;
      }
    }
    return { state, events };
  };
  const mid = (t) => ({ x: (t.a.x + t.b.x) / 2, z: (t.a.z + t.b.z) / 2 });
  const beforeOf = (t) => ({ x: mid(t).x - t.normal.x * 16, z: mid(t).z - t.normal.z * 16 });
  const afterOf = (t) => ({ x: mid(t).x + t.normal.x * 16, z: mid(t).z + t.normal.z * 16 });

  const m05 = MISSION_BY_ID.M05;
  assert.ok(m05.route, 'M05 应带路线判定');
  assert.deepEqual(validateRouteDefinition(m05.route), []);
  const m05Entry = m05.route.steps[0].targets[0];
  const m05Branches = m05.route.steps[1].targets;
  assert.deepEqual(m05Branches.map((t) => t.branch).sort(), ['cross', 'detour']);
  const zone5 = m05.route.steps[2].targets[0];
  for (const branchGate of m05Branches) {
    const res = walk(m05.route, [beforeOf(m05Entry), afterOf(m05Entry), beforeOf(branchGate), afterOf(branchGate), zone5.center]);
    assert.equal(res.state.completed, true, `M05 ${branchGate.branch} 应完成`);
    assert.equal(res.state.branchId, branchGate.branch);
  }
  const skipBranch = walk(m05.route, [beforeOf(m05Entry), afterOf(m05Entry), zone5.center]);
  assert.equal(skipBranch.state.completed, false, 'M05 未过任一分枝门直接到观景点不应完成');
  assert.equal(skipBranch.state.stepIndex, 1);

  const m06 = MISSION_BY_ID.M06;
  assert.ok(m06.route, 'M06 应带路线判定');
  assert.deepEqual(validateRouteDefinition(m06.route), []);
  const g6a = m06.route.steps[0].targets[0], g6b = m06.route.steps[1].targets[0], zone6 = m06.route.steps[2].targets[0];
  const ok6 = walk(m06.route, [beforeOf(g6a), afterOf(g6a), beforeOf(g6b), afterOf(g6b), zone6.center]);
  assert.equal(ok6.state.completed, true, 'M06 正序应完成');
  assert.deepEqual(ok6.events.filter((e) => e.type === ROUTE_EVENT.STEP).map((e) => e.stepId), ['m06-approach', 'm06-climb', 'm06-summit']);
  const reverse6 = walk(m06.route, [zone6.center, afterOf(g6b), beforeOf(g6b), afterOf(g6a), beforeOf(g6a)]);
  assert.equal(reverse6.state.completed, false, 'M06 反向不应完成');
  assert.equal(reverse6.state.stepIndex, 0);
});

test('O01 旧路基与 O02 浅沟路线：两道旗口顺序推进，逆行不完成', () => {
  const walk = (route, points) => {
    let state = normalizeRouteState(route);
    let prev = points[0], events = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 1; k <= n; k++) {
        const curr = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n };
        const res = stepRouteProgress({ route, state, vehicleId: 'sandrail', prev, curr, dt: 0.02, grounded: true });
        if (res.changed) { state = res.state; events.push(...res.events); }
        prev = curr;
      }
    }
    return { state, events };
  };
  const mid = (t) => ({ x: (t.a.x + t.b.x) / 2, z: (t.a.z + t.b.z) / 2 });
  const beforeOf = (t) => ({ x: mid(t).x - t.normal.x * 14, z: mid(t).z - t.normal.z * 14 });
  const afterOf = (t) => ({ x: mid(t).x + t.normal.x * 14, z: mid(t).z + t.normal.z * 14 });

  for (const id of ['O01', 'O02']) {
    const m = MISSION_BY_ID[id];
    assert.ok(m.route, id + ' 应带路线判定');
    assert.deepEqual(validateRouteDefinition(m.route), []);
    assert.equal(m.positionCalibration, 'pending');
    assert.equal(m.route.calibration, 'pending');
    const g1 = m.route.steps[0].targets[0], g2 = m.route.steps[1].targets[0], zone = m.route.steps[2].targets[0];
    const good = walk(m.route, [beforeOf(g1), afterOf(g1), beforeOf(g2), afterOf(g2), zone.center]);
    assert.equal(good.state.completed, true, id + ' 正序应完成');
    assert.deepEqual(good.events.filter((e) => e.type === ROUTE_EVENT.STEP).map((e) => e.stepId),
      [m.route.steps[0].id, m.route.steps[1].id, m.route.steps[2].id]);
    const reverse = walk(m.route, [zone.center, afterOf(g2), beforeOf(g2), afterOf(g1), beforeOf(g1)]);
    assert.equal(reverse.state.completed, false, id + ' 逆行不应完成');
    assert.equal(reverse.state.stepIndex, 0);
  }
});
